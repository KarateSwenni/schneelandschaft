/**
 * Tests fuer die Update-Mechanik (updater.js).
 *
 * Simuliert ein Release mit lokalem HTTP-Server und prueft:
 *   - nur geaenderte Dateien werden geschrieben,
 *   - neue Dateien kommen an, entfernte Dateien verschwinden,
 *   - Pruefsummen und Pfade werden validiert,
 *   - eine bereits aktuelle Version loest keinen Download aus.
 */

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { checkForUpdate, validateManifest } = require('../updater.js');

let passed = 0;
function assert(condition, message) {
  if (condition) {
    console.log(`  ok   ${message}`);
    passed++;
  } else {
    console.error(`  FAIL ${message}`);
    process.exitCode = 1;
  }
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function walk(dir, base = dir, result = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, base, result);
    else if (entry.isFile()) result.push(path.relative(base, full).replace(/\\/g, '/'));
  }
  return result.sort();
}

function zipDirectory(sourceDir, zipPath) {
  try {
    execFileSync('tar.exe', ['-a', '-c', '-f', zipPath, '-C', sourceDir, '.'], {
      stdio: 'ignore',
    });
    if (fs.existsSync(zipPath)) return;
  } catch {
    /* Fallback unten */
  }
  const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;
  execFileSync(
    'powershell.exe',
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `Compress-Archive -Path ${quote(path.join(sourceDir, '*'))} -DestinationPath ${quote(zipPath)} -Force`,
    ],
    { stdio: 'ignore' }
  );
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'schnee-update-test-'));
const localApp = path.join(root, 'app');
const sourceApp = path.join(root, 'release');
const serverDir = path.join(root, 'server');
fs.mkdirSync(path.join(localApp, 'src'), { recursive: true });
fs.mkdirSync(path.join(sourceApp, 'src'), { recursive: true });
fs.mkdirSync(serverDir, { recursive: true });

// Lokale, alte Version.
fs.writeFileSync(path.join(localApp, 'main.js'), '// main alt\n');
fs.writeFileSync(path.join(localApp, 'unchanged.txt'), 'bleibt gleich\n');
fs.writeFileSync(path.join(localApp, 'src', 'old.js'), '// alt und weg\n');
fs.writeFileSync(
  path.join(localApp, 'package.json'),
  JSON.stringify({ name: 'schneelandschaft', version: '1.0.0' }, null, 2)
);
fs.writeFileSync(
  path.join(localApp, 'update-state.json'),
  JSON.stringify({ version: '1.0.0', files: ['main.js', 'unchanged.txt', 'src/old.js', 'package.json'] })
);
const versionFile = path.join(root, 'version.txt');
fs.writeFileSync(versionFile, '1.0.0\n');

// Neue Version im "Release".
fs.writeFileSync(path.join(sourceApp, 'main.js'), '// main neu\n');
fs.writeFileSync(path.join(sourceApp, 'unchanged.txt'), 'bleibt gleich\n');
fs.writeFileSync(path.join(sourceApp, 'src', 'new.js'), '// neu\n');
fs.writeFileSync(
  path.join(sourceApp, 'package.json'),
  JSON.stringify({ name: 'schneelandschaft', version: '2.0.0' }, null, 2)
);

const appZip = path.join(serverDir, 'Schneelandschaft-app.zip');
zipDirectory(sourceApp, appZip);
const zipBuffer = fs.readFileSync(appZip);

const files = {};
for (const relative of walk(sourceApp)) {
  files[relative] = sha256(fs.readFileSync(path.join(sourceApp, relative)));
}

function makeManifest(overrides = {}) {
  return {
    version: '2.0.0',
    releasedAt: new Date().toISOString(),
    archive: {
      name: 'Schneelandschaft-app.zip',
      sha256: sha256(zipBuffer),
      size: zipBuffer.length,
    },
    files,
    ...overrides,
  };
}

let manifest = makeManifest();
let requests = 0;

const server = http.createServer((request, response) => {
  requests++;
  const url = new URL(request.url, 'http://127.0.0.1');
  if (url.pathname === '/manifest.json') {
    response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(manifest));
    return;
  }
  if (url.pathname === '/Schneelandschaft-app.zip') {
    response.writeHead(200, { 'content-type': 'application/zip' });
    response.end(zipBuffer);
    return;
  }
  response.writeHead(404);
  response.end('nicht gefunden');
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const manifestUrl = `http://127.0.0.1:${port}/manifest.json`;

try {
  console.log('Pruefe Update-Mechanik ...');

  const result = await checkForUpdate({
    appDir: localApp,
    currentVersion: '1.0.0',
    manifestUrl,
    versionFile,
  });

  assert(result.status === 'updated', 'Neue Version wird installiert');
  assert(result.version === '2.0.0', 'Installierte Version ist 2.0.0');
  assert(
    fs.readFileSync(path.join(localApp, 'main.js'), 'utf8') === '// main neu\n',
    'Geaenderte Datei wurde ersetzt'
  );
  assert(
    fs.readFileSync(path.join(localApp, 'unchanged.txt'), 'utf8') === 'bleibt gleich\n',
    'Unveraenderte Datei bleibt erhalten'
  );
  assert(fs.existsSync(path.join(localApp, 'src', 'new.js')), 'Neue Datei wurde angelegt');
  assert(!fs.existsSync(path.join(localApp, 'src', 'old.js')), 'Entfernte Datei wurde geloescht');
  assert(
    JSON.parse(fs.readFileSync(path.join(localApp, 'package.json'), 'utf8')).version ===
      '2.0.0',
    'package.json traegt die neue Version'
  );
  assert(
    fs.readFileSync(versionFile, 'utf8').trim() === '2.0.0',
    'version.txt wurde aktualisiert'
  );

  const state = JSON.parse(
    fs.readFileSync(path.join(localApp, 'update-state.json'), 'utf8')
  );
  assert(state.version === '2.0.0', 'Update-Zustand kennt die neue Version');
  assert(!state.files.includes('src/old.js'), 'Alte Datei ist nicht mehr im Zustand');

  const afterFirst = requests;
  const second = await checkForUpdate({
    appDir: localApp,
    currentVersion: '2.0.0',
    manifestUrl,
    versionFile,
  });
  assert(second.status === 'current', 'Aktuelle Version meldet "aktuell"');
  assert(
    requests - afterFirst === 1,
    'Bei aktueller Version wird nur das Manifest geladen'
  );

  // Falsche Pruefsumme muss abgelehnt werden, ohne Dateien zu beschaedigen.
  manifest = makeManifest({
    version: '3.0.0',
    archive: {
      name: 'Schneelandschaft-app.zip',
      sha256: '0'.repeat(64),
      size: zipBuffer.length,
    },
    // Eine abweichende Datei erzwingt den Download, damit die falsche
    // Paket-Pruefsumme ueberhaupt geprueft wird.
    files: { ...files, 'main.js': 'f'.repeat(64) },
  });
  let rejected = false;
  try {
    await checkForUpdate({
      appDir: localApp,
      currentVersion: '2.0.0',
      manifestUrl,
      versionFile,
    });
  } catch {
    rejected = true;
  }
  assert(rejected, 'Falsche Paket-Pruefsumme wird abgelehnt');
  assert(
    JSON.parse(fs.readFileSync(path.join(localApp, 'package.json'), 'utf8')).version ===
      '2.0.0',
    'Nach abgelehntem Update bleibt die Version unveraendert'
  );

  // Pfad-Ausbruch im Manifest wird abgelehnt.
  let traversalRejected = false;
  try {
    validateManifest(
      makeManifest({
        files: { ...files, '../ausserhalb.js': 'a'.repeat(64) },
      })
    );
  } catch {
    traversalRejected = true;
  }
  assert(traversalRejected, 'Pfade ausserhalb des App-Ordners werden abgelehnt');

  console.log(
    process.exitCode ? '\nUpdate-Tests fehlgeschlagen.' : `\nAlle ${passed} Update-Tests bestanden.`
  );
} finally {
  server.close();
  fs.rmSync(root, { recursive: true, force: true });
}
