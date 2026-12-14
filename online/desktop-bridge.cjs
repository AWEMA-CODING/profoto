'use strict';
// Côté app desktop : connexion au compte, publication d'une galerie locale, récupération de la sélection,
// publication de la livraison. Prévu pour être appelé depuis desktop.cjs (processus principal Electron).
// Le jeton est rangé dans le profil utilisateur (ex. %APPDATA%\Profoto\online.json), jamais dans le dépôt.
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');

class OnlineError extends Error { constructor(status, message) { super(message); this.status = status; } }

class OnlineClient {
  constructor({ baseUrl, token = '', fetch = globalThis.fetch }) { this.baseUrl = String(baseUrl).replace(/\/$/, ''); this.token = token; this.fetch = fetch; }

  async call(method, route, { json, file, buffer, query } = {}) {
    const url = new URL(this.baseUrl + '/api/v1' + route);
    for (const [k, v] of Object.entries(query || {})) url.searchParams.set(k, v);
    const headers = {};
    if (this.token) headers.Authorization = 'Bearer ' + this.token;
    let body;
    if (json) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
    else if (buffer) { headers['Content-Type'] = 'application/octet-stream'; body = buffer; }
    else if (file) { headers['Content-Type'] = 'application/octet-stream'; headers['Content-Length'] = String(fs.statSync(file).size); body = Readable.toWeb(fs.createReadStream(file)); }
    let r;
    try { r = await this.fetch(url, { method, headers, body, duplex: file ? 'half' : undefined }); }
    catch { throw new OnlineError(0, 'Profoto Online est injoignable. Vérifiez la connexion Internet.'); }
    let data = {};
    try { data = await r.json(); } catch { /* corps vide */ }
    if (!r.ok) throw new OnlineError(r.status, data.error || 'Erreur Profoto Online (' + r.status + ').');
    return data;
  }

  static async login(baseUrl, email, password, device = 'Application Profoto', fetchImpl) {
    const client = new OnlineClient({ baseUrl, fetch: fetchImpl });
    const { token, account } = await client.call('POST', '/login', { json: { email, password, device } });
    client.token = token;
    return { client, account };
  }
  logout() { return this.call('DELETE', '/token'); }
  account() { return this.call('GET', '/account'); }
  list() { return this.call('GET', '/galleries'); }

  // `local` = une galerie de galleries.cjs ; les aperçus filigranés sont dans <root>/<id>/previews/<asset>.
  // Les identifiants des photos sont conservés : la sélection en ligne pointe vers les mêmes photos locales.
  async publishGallery(local, root, { code, onProgress = () => {} } = {}) {
    const created = await this.call('POST', '/galleries', { json: { title: local.title, client: local.client, package: local.package, limit: local.limit, days: local.days, pricing: local.pricing, code } });
    try {
      for (const [i, p] of local.photos.entries()) {
        try { await this.call('PUT', '/galleries/' + created.id + '/photos/' + p.id, { file: path.join(root, local.id, 'previews', p.asset), query: { name: p.name } }); }
        catch (e) { if (e.status) e.message = p.name + ' : ' + e.message; throw e; }
        onProgress(i + 1, local.photos.length);
      }
    } catch (e) { e.remoteId = created.id; throw e; }
    if (local.limit > local.photos.length) await this.call('PATCH', '/galleries/' + created.id + '/offer', { json: { limit: local.photos.length } });
    return { remoteId: created.id, selectionUrl: created.selectionUrl, code: created.code, expires: created.expires };
  }
  selection(remoteId) { return this.call('GET', '/galleries/' + remoteId + '/selection'); }
  setOffer(remoteId, offer) { return this.call('PATCH', '/galleries/' + remoteId + '/offer', { json: offer }); }

  // `finals` = [{ id (32 hex), path, preview?: Buffer JPEG réduit }] ; `zip` = chemin d'un ZIP déjà préparé.
  async publishDelivery(remoteId, finals, { zip, onProgress = () => {} } = {}) {
    for (const [i, f] of finals.entries()) {
      await this.call('PUT', '/galleries/' + remoteId + '/finals/' + f.id, { file: f.path, query: { name: path.basename(f.path) } });
      if (f.preview) await this.call('PUT', '/galleries/' + remoteId + '/finals/' + f.id + '/preview', { buffer: f.preview });
      onProgress(i + 1, finals.length);
    }
    if (zip) await this.call('PUT', '/galleries/' + remoteId + '/zip', { file: zip, query: { name: path.basename(zip) } });
    return this.call('POST', '/galleries/' + remoteId + '/deliver');
  }
}

// Applique la sélection en ligne à la galerie locale puis copie les originaux choisis
// (sous-dossier de sélection, brutes dans « Brutes ») avec materializeSelection de galleries.cjs.
async function importSelection(galleries, local, selection) {
  if (!selection.locked) throw new OnlineError(409, 'Le client n’a pas encore confirmé sa sélection.');
  const known = new Set(local.photos.map(p => p.id));
  const picked = selection.selected.filter(s => known.has(s.id));
  if (picked.length !== selection.selected.length) throw new OnlineError(409, 'La sélection en ligne ne correspond pas à cette galerie locale.');
  local.online = local.online || {};
  if (local.online.importedRevision === selection.revision && local.selectionCopyReady) return { folder: local.selectionFolders?.[0], folders: local.selectionFolders, message: 'Sélection déjà récupérée.' };
  local.selected = picked.map(s => s.id);
  local.modes = Object.fromEntries(picked.filter(s => s.mode === 'raw').map(s => [s.id, 'raw']));
  local.locked = true; local.confirmed = selection.confirmed; local.confirmedQuote = selection.quote;
  // Nouvelle version du dossier de sélection (Selection_<client>_…_vN), comme une confirmation locale.
  local.selectionRevision = (local.selectionRevision || 0) + 1; local.selectionCopyReady = false; local.selectionFolders = undefined;
  local.online.importedRevision = selection.revision;
  galleries.save();
  return galleries.materializeSelection(local);
}

// Jeton stocké dans le profil (fichier lisible seulement par l'utilisateur Windows courant).
function saveCredentials(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ baseUrl: data.baseUrl, token: data.token, email: data.email, saved: Date.now() }), { mode: 0o600 });
}
function loadCredentials(file) { try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); return d.token ? d : null; } catch { return null; } }
function clearCredentials(file) { fs.rmSync(file, { force: true }); }

module.exports = { OnlineClient, OnlineError, importSelection, saveCredentials, loadCredentials, clearCredentials };
