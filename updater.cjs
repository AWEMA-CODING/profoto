'use strict';
// Mises à jour de l'app desktop (Windows). Source : Profoto Online, GET /api/v1/app/latest?platform=win32
// → {version,url,sha256,bytes,notes,minVersion}. Le zip est vérifié (taille + SHA-256) avant toute installation.
// L'installation se fait dans un NOUVEAU dossier de version (…\Programs\Profoto\<version>) avec l'installateur
// fourni dans le zip : l'ancienne version reste intacte et sert de repli.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { VERSION } = require('./version.cjs');

const VERSION_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const DAY = 24 * 3600 * 1000;

function parse(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/.exec(String(v || ''));
  if (!m) throw Error('Version invalide : ' + v);
  return { n: [+m[1], +m[2], +m[3]], pre: m[4] || '' };
}
// < 0 si a < b. Une préversion (0.4.0-test) passe avant la version finale (0.4.0).
function compareVersions(a, b) {
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return x.n[i] - y.n[i];
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  return x.pre < y.pre ? -1 : 1;
}

function allowedBase(baseUrl) {
  const u = new URL(baseUrl);
  const local = u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !local) throw Error('Adresse de mise à jour non sécurisée.');
  return u;
}

// Valide la réponse du serveur : le fichier doit venir du même site, avec une empreinte et une taille plausibles.
function validateLatest(baseUrl, data) {
  const base = allowedBase(baseUrl);
  if (!data || typeof data !== 'object') throw Error('Réponse de mise à jour invalide.');
  const version = String(data.version || '');
  if (!VERSION_RE.test(version)) throw Error('Version annoncée invalide.');
  const url = new URL(String(data.url || ''), base);
  if (url.origin !== base.origin) throw Error('Le fichier de mise à jour doit venir de ' + base.origin + '.');
  const sha256 = String(data.sha256 || '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw Error('Empreinte de mise à jour manquante.');
  const bytes = Number(data.bytes);
  if (!Number.isSafeInteger(bytes) || bytes < 1024 || bytes > 4 * 1024 ** 3) throw Error('Taille de mise à jour invalide.');
  const minVersion = data.minVersion && VERSION_RE.test(String(data.minVersion)) ? String(data.minVersion) : '';
  return { version, url: url.href, sha256, bytes, notes: String(data.notes || '').slice(0, 2000), minVersion };
}

async function checkLatest({ baseUrl, current = VERSION, platform = process.platform, fetch = globalThis.fetch }) {
  const base = allowedBase(baseUrl);
  const res = await fetch(new URL('/api/v1/app/latest?platform=' + encodeURIComponent(platform), base), { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (res.status === 204 || res.status === 404) return { available: false, current };
  if (!res.ok) throw Error('Serveur de mise à jour indisponible (' + res.status + ').');
  const latest = validateLatest(base.href, await res.json());
  const available = compareVersions(latest.version, current) > 0;
  const required = available && !!latest.minVersion && compareVersions(current, latest.minVersion) < 0;
  return { available, required, current, ...latest };
}

// Télécharge dans dir/<version>.zip.part puis renomme seulement si taille et SHA-256 correspondent.
async function download(info, dir, { fetch = globalThis.fetch, onProgress = () => {} } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const final = path.join(dir, 'Profoto-' + info.version + '.zip');
  if (fs.existsSync(final) && (await sha256File(final)) === info.sha256) return final;
  const part = final + '.part';
  const res = await fetch(info.url);
  if (!res.ok || !res.body) throw Error('Téléchargement impossible (' + res.status + ').');
  const hash = crypto.createHash('sha256');
  const out = fs.createWriteStream(part);
  let done = 0;
  try {
    for await (const chunk of res.body) {
      const b = Buffer.from(chunk);
      done += b.length;
      if (done > info.bytes) throw Error('Fichier de mise à jour plus gros que prévu.');
      hash.update(b);
      if (!out.write(b)) await new Promise(r => out.once('drain', r));
      onProgress(done, info.bytes);
    }
    await new Promise((resolve, reject) => out.end(err => (err ? reject(err) : resolve())));
  } catch (e) {
    out.destroy();
    fs.rmSync(part, { force: true });
    throw e;
  }
  if (done !== info.bytes || hash.digest('hex') !== info.sha256) {
    fs.rmSync(part, { force: true });
    throw Error('Mise à jour corrompue : empreinte différente. Rien n\'a été installé.');
  }
  fs.renameSync(part, final);
  return final;
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', d => h.update(d)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}

// Dossier cible : à côté de la version installée (…\Profoto\0.3.0 → …\Profoto\0.4.0),
// sinon (copie portable) dans %LOCALAPPDATA%\Programs\Profoto\<version>.
function targetDir(root, version, localAppData = process.env.LOCALAPPDATA || '') {
  const parent = path.dirname(root);
  if (VERSION_RE.test(path.basename(root))) return path.join(parent, version);
  return path.join(localAppData, 'Programs', 'Profoto', version);
}

function psQuote(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }

// Script PowerShell lancé après fermeture de l'app : extrait, installe avec l'installateur du zip, relance.
// En cas d'échec : journal + relance de l'ancienne version.
function installScript({ zip, target, oldExe, pid, log }) {
  const work = target + '.extraction';
  return [
    "$ErrorActionPreference='Stop'",
    `$zip=${psQuote(zip)};$target=${psQuote(target)};$work=${psQuote(work)};$old=${psQuote(oldExe)};$log=${psQuote(log)}`,
    `try{Wait-Process -Id ${Number(pid)} -Timeout 60 -ErrorAction SilentlyContinue}catch{}`,
    'try{',
    ' if(-not(Test-Path -LiteralPath (Join-Path $target "application\\Profoto.exe"))){',
    '  if(Test-Path -LiteralPath $work){Remove-Item -LiteralPath $work -Recurse -Force}',
    '  New-Item -ItemType Directory -Path $work -Force|Out-Null',
    '  & "$env:SystemRoot\\System32\\tar.exe" -x -f $zip -C $work; if($LASTEXITCODE){throw "Extraction impossible ($LASTEXITCODE)"}',
    '  $installer=Get-ChildItem -LiteralPath $work -Recurse -Filter Installer-Profoto.ps1|Select-Object -First 1',
    '  if(-not $installer){throw "Installateur absent du paquet"}',
    '  & powershell -NoProfile -ExecutionPolicy Bypass -File $installer.FullName -Destination $target; if($LASTEXITCODE){throw "Installation échouée ($LASTEXITCODE)"}',
    '  Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue',
    ' }',
    ' Add-Content -LiteralPath $log -Value ("$(Get-Date -Format o) OK $target")',
    ' Start-Process -FilePath (Join-Path $target "application\\Profoto.exe") -ArgumentList "--ux-lab","--ux-guided" -WorkingDirectory $target',
    '}catch{',
    ' Add-Content -LiteralPath $log -Value ("$(Get-Date -Format o) ECHEC $($_.Exception.Message)")',
    ' Start-Process -FilePath $old -ArgumentList "--ux-lab","--ux-guided"',
    '}',
  ].join('\r\n');
}

class Updater {
  constructor({ root, dir, baseUrl, fetch = globalThis.fetch, platform = process.platform, now = Date.now }) {
    Object.assign(this, { root, dir, baseUrl, fetch, platform, now });
    this.state = { status: 'idle', current: VERSION, latest: null, done: 0, total: 0, error: '', checkedAt: 0 };
    this.zip = '';
  }
  status() { return { ...this.state, supported: this.platform === 'win32' }; }
  async action(name, p = {}) {
    if (name === 'status') return this.status();
    if (name === 'check') return this.check(!!p.force);
    if (name === 'download') return this.fetchUpdate();
    throw Error('Action de mise à jour inconnue.');
  }
  async check(force = false) {
    if (this.platform !== 'win32') return this.status();
    if (['downloading', 'ready'].includes(this.state.status)) return this.status();
    if (!force && this.now() - this.state.checkedAt < DAY) return this.status();
    this.state.status = 'checking';
    try {
      const r = await checkLatest({ baseUrl: this.baseUrl(), current: VERSION, platform: this.platform, fetch: this.fetch });
      Object.assign(this.state, { status: r.available ? 'available' : 'uptodate', latest: r.available ? r : null, error: '', checkedAt: this.now() });
    } catch (e) {
      Object.assign(this.state, { status: 'error', error: e.message, checkedAt: this.now() });
    }
    return this.status();
  }
  async fetchUpdate() {
    const info = this.state.latest;
    if (!info) throw Error('Aucune mise à jour à télécharger.');
    if (this.state.status === 'downloading') return this.status();
    Object.assign(this.state, { status: 'downloading', done: 0, total: info.bytes, error: '' });
    download(info, this.dir, { fetch: this.fetch, onProgress: (d, t) => Object.assign(this.state, { done: d, total: t }) })
      .then(zip => { this.zip = zip; this.state.status = 'ready'; })
      .catch(e => Object.assign(this.state, { status: 'error', error: e.message }));
    return this.status();
  }
  // Appelé par le processus principal juste avant app.quit().
  launchInstall() {
    if (this.state.status !== 'ready' || !this.zip) throw Error('La mise à jour n\'est pas prête.');
    const target = targetDir(this.root, this.state.latest.version);
    const script = path.join(this.dir, 'installer-mise-a-jour.ps1');
    fs.writeFileSync(script, '﻿' + installScript({ zip: this.zip, target, oldExe: process.execPath, pid: process.pid, log: path.join(this.dir, 'mises-a-jour.log') }));
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script], { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
    return target;
  }
}

module.exports = { Updater, compareVersions, validateLatest, checkLatest, download, targetDir, installScript, sha256File };
