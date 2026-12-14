'use strict';
// Service « Profoto Online » du processus principal Electron : appelé par desktop.cjs via « online:<action> ».
// L'interface ne voit jamais le jeton : il reste dans le profil (online.json) et dans ce processus.
const fs = require('node:fs');
const path = require('node:path');
const { OnlineClient, OnlineError, importSelection, saveCredentials, loadCredentials, clearCredentials } = require('./desktop-bridge.cjs');

class OnlineService {
  constructor({ galleries, file, defaultUrl = '', fetch }) {
    this.galleries = galleries; this.file = file; this.fetch = fetch;
    this.defaultUrl = defaultUrl;
    this.creds = loadCredentials(file);
    this.job = null;
  }
  client() {
    if (!this.creds) throw new OnlineError(401, 'Connectez d’abord Profoto Online (menu « Profoto Online »).');
    return new OnlineClient({ baseUrl: this.creds.baseUrl, token: this.creds.token, fetch: this.fetch });
  }
  local(id) { const g = this.galleries.items.find(g => g.id === id); if (!g) throw Error('Séance introuvable.'); return g; }
  published(id) { const g = this.local(id); if (!g.online?.id) throw Error('Cette séance n’est pas encore publiée en ligne.'); return g; }
  status() { return { connected: !!this.creds, email: this.creds?.email || '', baseUrl: this.creds?.baseUrl || this.defaultUrl, job: this.job }; }
  // Liens en ligne connus : seuls ceux-ci peuvent être copiés, ouverts ou envoyés au client.
  links() { return this.galleries.items.flatMap(g => [g.online?.url, g.online?.deliveryUrl].filter(Boolean)); }
  // Le jeton est révoqué côté serveur : on oublie les identifiants pour forcer une reconnexion.
  async guard(fn) {
    try { return await fn(); }
    catch (e) { if (e.status === 401 && this.creds) { this.creds = null; clearCredentials(this.file); e.message = 'Session Profoto Online expirée : reconnectez ce PC.'; } throw e; }
  }
  async tracked(kind, id, fn) {
    if (this.job && !this.job.finished) throw Error('Un envoi Profoto Online est déjà en cours.');
    this.job = { kind, id, done: 0, total: 0, finished: false };
    const progress = (done, total) => { this.job.done = done; this.job.total = total; };
    try { return await this.guard(() => fn(progress)); } finally { this.job.finished = true; }
  }

  async action(method, p = {}) {
    if (method === 'status') return this.status();
    if (method === 'login') {
      const baseUrl = String(p.baseUrl || this.defaultUrl).trim().replace(/\/+$/, '');
      let u; try { u = new URL(baseUrl); } catch { throw Error('Adresse du serveur invalide.'); }
      const local = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
      if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) throw Error('L’adresse du serveur doit commencer par https://');
      const { client, account } = await OnlineClient.login(u.origin, String(p.email || ''), String(p.password || ''), 'Profoto — ' + (process.env.COMPUTERNAME || 'PC'), this.fetch);
      this.creds = { baseUrl: u.origin, token: client.token, email: account.email };
      saveCredentials(this.file, this.creds);
      return { ...this.status(), account };
    }
    if (method === 'logout') {
      if (this.creds) { try { await this.client().logout(); } catch { /* déjà révoqué ou hors ligne */ } }
      this.creds = null; clearCredentials(this.file);
      return this.status();
    }
    if (method === 'account') return this.guard(() => this.client().account());
    if (method === 'publish') {
      const g = this.local(p.id);
      if (g.online?.id) throw Error('Cette séance est déjà en ligne.');
      if (!g.photos.length) throw Error('Aucun aperçu à publier.');
      return this.tracked('publish', g.id, async progress => {
        const client = this.client();
        let r;
        try { r = await client.publishGallery(g, this.galleries.root, { onProgress: progress }); }
        catch (e) { if (e.remoteId) { try { await client.call('DELETE', '/galleries/' + e.remoteId); } catch { /* nettoyage au mieux */ } } throw e; }
        g.online = { id: r.remoteId, url: r.selectionUrl, server: this.creds.baseUrl, published: Date.now(), expires: r.expires, selected: 0, locked: false, codeSealed: this.galleries.seal?.(r.code) };
        this.galleries.save();
        return { url: r.selectionUrl, code: r.code, message: g.photos.length + ' aperçus publiés. Le lien permanent est prêt.' };
      });
    }
    if (method === 'code') {
      const g = this.published(p.id);
      const r = await this.guard(() => this.client().call('POST', '/galleries/' + g.online.id + '/code'));
      g.online.codeSealed = this.galleries.seal?.(r.code); this.galleries.save();
      return r;
    }
    if (method === 'offer') {
      const g = this.published(p.id);
      return this.guard(() => this.client().setOffer(g.online.id, { limit: g.limit, extras: g.pricing?.extras, retouch: g.pricing?.retouch, raw: g.pricing?.raw }));
    }
    if (method === 'sync') {
      const g = this.published(p.id);
      return this.guard(async () => {
        const sel = await this.client().selection(g.online.id);
        g.online.selected = sel.selected.length; g.online.locked = sel.locked; g.online.quote = sel.quote; g.online.checked = Date.now();
        this.galleries.save();
        if (!sel.locked) return { imported: false, selected: sel.selected.length, quote: sel.quote, message: sel.selected.length ? sel.selected.length + ' photo(s) choisie(s) en ligne, pas encore confirmées par le client.' : 'Le client n’a encore rien choisi.' };
        try {
          const done = await importSelection(this.galleries, g, sel);
          return { imported: true, selected: sel.selected.length, quote: sel.quote, folders: done.folders, message: 'Sélection récupérée : ' + done.message };
        } catch (e) { return { imported: true, selected: sel.selected.length, quote: sel.quote, message: 'Sélection récupérée, mais ' + e.message }; }
      });
    }
    if (method === 'deliver') {
      const g = this.published(p.id);
      if (!g.finals?.length || !g.finalDir) throw Error('Préparez d’abord la livraison sur ce PC (photos finales), puis envoyez-la en ligne.');
      return this.tracked('deliver', g.id, async progress => {
        const finals = g.finals.map(f => ({ id: f.id, path: f.source, preview: readIf(path.join(g.finalDir, f.asset)) }));
        const zip = path.join(g.finalDir, 'livraison.zip');
        const r = await this.client().publishDelivery(g.online.id, finals, { zip: fs.existsSync(zip) ? zip : undefined, onProgress: progress });
        g.online.deliveryUrl = r.deliveryUrl; g.online.delivered = Date.now(); g.online.expires = r.expires;
        this.galleries.save();
        return { url: r.deliveryUrl, message: finals.length + ' photos finales en ligne. Le lien de livraison est prêt.' };
      });
    }
    if (method === 'unpublish') {
      const g = this.published(p.id);
      await this.guard(async () => { try { await this.client().call('DELETE', '/galleries/' + g.online.id); } catch (e) { if (e.status !== 404) throw e; } });
      delete g.online; this.galleries.save();
      return { message: 'Galerie retirée de Profoto Online. L’espace est libéré.' };
    }
    throw Error('Action inconnue.');
  }
}
function readIf(file) { try { return fs.readFileSync(file); } catch { return undefined; } }

module.exports = { OnlineService };
