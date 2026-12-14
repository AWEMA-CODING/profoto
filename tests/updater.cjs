'use strict';
// Mises à jour de l'app : versions, validation de la réponse serveur, téléchargement vérifié, script d'installation.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { Updater, compareVersions, validateLatest, checkLatest, download, targetDir, installScript } = require('../updater.cjs');
const { VERSION } = require('../version.cjs');

(async () => {
  assert.equal(VERSION, require('../package.json').version, 'version.cjs doit suivre package.json');

  assert.ok(compareVersions('0.4.0', '0.3.0') > 0);
  assert.ok(compareVersions('0.3.10', '0.3.9') > 0);
  assert.ok(compareVersions('1.0.0', '0.99.99') > 0);
  assert.equal(compareVersions('0.3.0', '0.3.0'), 0);
  assert.ok(compareVersions('0.4.0-test', '0.4.0') < 0);
  assert.ok(compareVersions('0.4.0-test', '0.3.0') > 0);

  const zipBody = crypto.randomBytes(4096);
  const sha = crypto.createHash('sha256').update(zipBody).digest('hex');
  let latest = { version: '9.0.0', url: '/telecharger/fichiers/Profoto-9.0.0.zip', sha256: sha, bytes: zipBody.length, notes: 'Essai' };
  const server = http.createServer((q, r) => {
    if (q.url.startsWith('/api/v1/app/latest')) {
      if (!q.url.includes('platform=win32')) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': 'application/json' }); return r.end(JSON.stringify(latest));
    }
    if (q.url === '/telecharger/fichiers/Profoto-9.0.0.zip') { r.writeHead(200); return r.end(zipBody); }
    r.writeHead(404); r.end();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'profoto-maj-'));
  try {
    // Réponse serveur : même site, empreinte, taille.
    assert.throws(() => validateLatest('http://exemple.ci', latest), /non sécurisée/);
    assert.throws(() => validateLatest(base, { ...latest, url: 'https://ailleurs.example/x.zip' }), /doit venir de/);
    assert.throws(() => validateLatest(base, { ...latest, sha256: 'abc' }), /Empreinte/);
    assert.throws(() => validateLatest(base, { ...latest, version: '9' }), /Version annoncée/);
    assert.throws(() => validateLatest(base, { ...latest, bytes: 10 }), /Taille/);

    const r = await checkLatest({ baseUrl: base, current: '0.3.0', platform: 'win32' });
    assert.equal(r.available, true); assert.equal(r.version, '9.0.0'); assert.equal(r.required, false);
    assert.equal((await checkLatest({ baseUrl: base, current: '9.0.0', platform: 'win32' })).available, false);
    assert.equal((await checkLatest({ baseUrl: base, current: '0.3.0', platform: 'darwin' })).available, false);
    latest.minVersion = '1.0.0';
    assert.equal((await checkLatest({ baseUrl: base, current: '0.3.0', platform: 'win32' })).required, true);
    delete latest.minVersion;

    // Téléchargement vérifié.
    const zip = await download(r, path.join(tmp, 'dl'));
    assert.ok(fs.readFileSync(zip).equals(zipBody));
    await assert.rejects(download({ ...r, version: '9.0.1', sha256: 'f'.repeat(64) }, path.join(tmp, 'dl')), /corrompue/);
    assert.ok(!fs.existsSync(path.join(tmp, 'dl', 'Profoto-9.0.1.zip')) && !fs.existsSync(path.join(tmp, 'dl', 'Profoto-9.0.1.zip.part')));

    // Classe : vérification au plus une fois par jour, téléchargement en tâche de fond.
    const u = new Updater({ root: tmp, dir: path.join(tmp, 'u'), baseUrl: () => base, platform: 'win32' });
    assert.equal((await u.check()).status, 'available');
    let calls = 0; u.fetch = (...a) => { calls++; return fetch(...a); };
    await u.check(); assert.equal(calls, 0, 'pas de nouvelle vérification dans les 24 h');
    await u.action('download');
    for (let i = 0; i < 50 && u.state.status === 'downloading'; i++) await new Promise(res => setTimeout(res, 50));
    assert.equal(u.state.status, 'ready');
    const off = new Updater({ root: tmp, dir: path.join(tmp, 'v'), baseUrl: () => 'http://127.0.0.1:1', platform: 'win32' });
    assert.equal((await off.check()).status, 'error', 'site injoignable : erreur silencieuse');

    // Dossier cible.
    assert.equal(targetDir('C:\\P\\Profoto\\0.3.0', '0.4.0'), path.join('C:\\P\\Profoto', '0.4.0'));
    assert.equal(targetDir('C:\\Users\\x\\Desktop\\Profoto', '0.4.0', 'C:\\L'), path.join('C:\\L', 'Programs', 'Profoto', '0.4.0'));

    // Script d'installation de bout en bout (Windows) avec un faux paquet.
    if (process.platform === 'win32') {
      const pkg = path.join(tmp, 'pkg', 'Profoto');
      fs.mkdirSync(pkg, { recursive: true });
      fs.writeFileSync(path.join(pkg, 'Installer-Profoto.ps1'),
        "param([string]$Destination)\r\nNew-Item -ItemType Directory -Path (Join-Path $Destination 'application') -Force|Out-Null\r\nCopy-Item \"$env:SystemRoot\\System32\\whoami.exe\" (Join-Path $Destination 'application\\Profoto.exe')\r\n");
      const zipFile = path.join(tmp, 'paquet.zip');
      execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-c', '-f', zipFile, 'Profoto'], { cwd: path.join(tmp, 'pkg') });
      const target = path.join(tmp, 'Programs', 'Profoto', '9.0.0');
      const log = path.join(tmp, 'maj.log');
      const script = path.join(tmp, 'maj.ps1');
      fs.writeFileSync(script, '\ufeff' + installScript({ zip: zipFile, target, oldExe: path.join(process.env.SystemRoot, 'System32', 'whoami.exe'), pid: 999999, log }));
      execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], { stdio: 'ignore' });
      assert.ok(fs.existsSync(path.join(target, 'application', 'Profoto.exe')), 'nouvelle version installée');
      assert.match(fs.readFileSync(log, 'utf8'), / OK /);
      assert.ok(!fs.existsSync(target + '.extraction'), 'dossier d\'extraction nettoyé');
      // Paquet sans installateur : échec journalisé, rien d'installé.
      fs.rmSync(path.join(pkg, 'Installer-Profoto.ps1'));
      fs.writeFileSync(path.join(pkg, 'LISEZ-MOI.txt'), 'x');
      fs.rmSync(zipFile);
      execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-c', '-f', zipFile, 'Profoto'], { cwd: path.join(tmp, 'pkg') });
      const t2 = path.join(tmp, 'Programs', 'Profoto', '9.0.1');
      fs.writeFileSync(script, '\ufeff' + installScript({ zip: zipFile, target: t2, oldExe: path.join(process.env.SystemRoot, 'System32', 'whoami.exe'), pid: 999999, log }));
      execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], { stdio: 'ignore' });
      assert.ok(!fs.existsSync(path.join(t2, 'application', 'Profoto.exe')));
      assert.match(fs.readFileSync(log, 'utf8'), /ECHEC Installateur absent/);
    }
    console.log('updater OK');
  } finally {
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exit(1); });
