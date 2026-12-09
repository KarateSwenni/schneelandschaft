'use strict';

/**
 * Baut eine portable Windows-Version:
 *
 *   node tools/build-portable.cjs
 *
 * Ergebnis:
 *   dist/Schneelandschaft-portable/      (Ordner zum Kopieren)
 *   dist/Schneelandschaft-portable.zip   (zum Weitergeben)
 *
 * Die Portable-Version enthaelt die komplette Electron-Laufzeit. Auf dem
 * Zielrechner muessen weder Node.js noch npm oder Electron installiert sein.
 * Einstellungen und Log landen im Unterordner "Daten" neben der EXE.
 *
 * Mit --no-zip laesst sich das (langsame) Packen des ZIPs ueberspringen.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(DIST, 'Schneelandschaft-portable');
const ZIP = path.join(DIST, 'Schneelandschaft-portable.zip');
const APP_ZIP = path.join(DIST, 'Schneelandschaft-app.zip');
const MANIFEST = path.join(DIST, 'manifest.json');
const ELECTRON_DIST = path.join(ROOT, 'node_modules', 'electron', 'dist');

const APP_FILES = ['main.js', 'preload.js', 'updater.js', 'icon.js', 'display.js', 'windows-watcher.js'];
const ICO = path.join(ROOT, 'assets', 'schneeflocke.ico');
const APP_DIRS = ['src', 'scripts'];

function fail(message) {
  console.error(`\nFehler: ${message}\n`);
  process.exit(1);
}

function formatMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

function dirSize(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirSize(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
  }
  return total;
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function listRelativeFiles(dir, base = dir, result = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      listRelativeFiles(full, base, result);
    } else if (entry.isFile()) {
      result.push(path.relative(base, full).replace(/\\/g, '/'));
    }
  }
  return result.sort();
}

function compressFolder(sourceDir, zipPath) {
  fs.rmSync(zipPath, { force: true });
  const result = spawnSync(
    'powershell.exe',
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `Compress-Archive -Path ${psQuote(path.join(sourceDir, '*'))} -DestinationPath ${psQuote(zipPath)} -CompressionLevel Optimal -Force`,
    ],
    { stdio: 'inherit' }
  );
  if (result.status !== 0 || !fs.existsSync(zipPath)) {
    fail('App-Update-Paket konnte nicht erstellt werden.');
  }
}

function psQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

if (!fs.existsSync(path.join(ELECTRON_DIST, 'electron.exe'))) {
  fail('node_modules/electron/dist/electron.exe fehlt. Bitte "npm install" ausfuehren.');
}

if (!OUT.startsWith(DIST + path.sep)) {
  fail('Unerwarteter Zielpfad.');
}

console.log('Baue portable Version ...');

// Alten Build komplett entfernen, damit keine veralteten Dateien uebrig bleiben.
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

console.log('  kopiere Electron-Laufzeit ...');
fs.cpSync(ELECTRON_DIST, OUT, { recursive: true });

// Die EXE umbenennen; Electron laedt die App trotzdem aus resources/app.
const oldExe = path.join(OUT, 'electron.exe');
const newExe = path.join(OUT, 'Schneelandschaft.exe');
fs.renameSync(oldExe, newExe);

console.log('  kopiere App-Dateien ...');
const appDir = path.join(OUT, 'resources', 'app');
fs.mkdirSync(appDir, { recursive: true });

const sourcePkg = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')
);
const appPkg = {
  name: sourcePkg.name,
  productName: sourcePkg.productName,
  version: sourcePkg.version,
  description: sourcePkg.description,
  main: sourcePkg.main,
  private: true,
  license: sourcePkg.license,
};
fs.writeFileSync(
  path.join(appDir, 'package.json'),
  `${JSON.stringify(appPkg, null, 2)}\n`,
  'utf8'
);

for (const file of APP_FILES) {
  const from = path.join(ROOT, file);
  if (!fs.existsSync(from)) fail(`${file} fehlt.`);
  fs.copyFileSync(from, path.join(appDir, file));
}
for (const dir of APP_DIRS) {
  const from = path.join(ROOT, dir);
  if (!fs.existsSync(from)) fail(`${dir}/ fehlt.`);
  fs.cpSync(from, path.join(appDir, dir), { recursive: true });
}

// Das Schneeflocken-Symbol gehoert auch ins App-Paket, damit ein Update es
// auf bereits installierten Rechnern nachliefert.
if (!fs.existsSync(ICO)) {
  fail('assets/schneeflocke.ico fehlt. Bitte "node tools/make-icon.cjs" ausfuehren.');
}
fs.copyFileSync(ICO, path.join(appDir, 'schneeflocke.ico'));

// Marker: main.js erkennt daran den Portable-Betrieb und legt "Daten" an.
fs.writeFileSync(
  path.join(OUT, 'portable.flag'),
  'Schneelandschaft Portable\n',
  'utf8'
);

// Schneeflocken-Symbol fuer die Desktop-Verknuepfung. Es liegt neben der EXE,
// damit der Launcher es ohne Umweg findet.
if (!fs.existsSync(ICO)) {
  fail('assets/schneeflocke.ico fehlt. Bitte "node tools/make-icon.cjs" ausfuehren.');
}
fs.copyFileSync(ICO, path.join(OUT, 'schneeflocke.ico'));

// Versionsstempel: Der GitHub-Launcher vergleicht diese Datei mit der
// neuesten Release-Version und entscheidet, ob ein Update noetig ist.
fs.writeFileSync(
  path.join(OUT, 'version.txt'),
  `${sourcePkg.version}\n`,
  'utf8'
);
fs.writeFileSync(
  path.join(DIST, 'version.txt'),
  `${sourcePkg.version}\n`,
  'utf8'
);

// ---------------------------------------------------------------------------
// Kleines App-Update-Paket + Manifest mit SHA-256-Pruefsummen.
// Die grosse ZIP (mit Electron) wird nur fuer die Erstinstallation gebraucht.
// Spaetere Updates laden nur dieses kleine Paket und schreiben ausschliesslich
// Dateien, deren Pruefsumme sich geaendert hat.
// ---------------------------------------------------------------------------
console.log('  erstelle App-Update-Paket ...');
compressFolder(appDir, APP_ZIP);

const manifest = {
  version: sourcePkg.version,
  releasedAt: new Date().toISOString(),
  archive: {
    name: path.basename(APP_ZIP),
    sha256: sha256File(APP_ZIP),
    size: fs.statSync(APP_ZIP).size,
  },
  files: {},
};
for (const relative of listRelativeFiles(appDir)) {
  manifest.files[relative] = sha256File(path.join(appDir, relative));
}
fs.writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

// Startzustand: Damit kann ein spaeteres Update Dateien erkennen, die im
// neuen Release nicht mehr vorkommen. Die Datei selbst ist nicht Teil des
// Manifests und wird bei Updates nicht angetastet.
const initialState = {
  version: sourcePkg.version,
  files: Object.keys(manifest.files).sort(),
  updatedAt: new Date().toISOString(),
};
fs.writeFileSync(
  path.join(appDir, 'update-state.json'),
  `${JSON.stringify(initialState, null, 2)}\n`,
  'utf8'
);
console.log(
  `  App-Paket: ${(manifest.archive.size / 1024).toFixed(0)} KB ` +
    `(${Object.keys(manifest.files).length} Dateien)`
);

fs.writeFileSync(
  path.join(OUT, 'LIESMICH.txt'),
  `\ufeffSchneelandschaft - portable Version
=======================================

Start: Doppelklick auf "Schneelandschaft.exe".

Es wird nichts installiert. Der komplette Ordner kann auf einen USB-Stick
kopiert oder als ZIP weitergegeben werden. Benoetigt Windows 10/11 (64 Bit).

Einstellungen und Logfile liegen im Unterordner "Daten" neben der EXE.
Zum Entfernen genuegt es, den kompletten Ordner zu loeschen.

Hinweis: Die EXE ist nicht digital signiert. Windows SmartScreen kann beim
ersten Start warnen: "Weitere Informationen" -> "Trotzdem ausfuehren".

Autostart ist im Portable-Modus deaktiviert, weil der Pfad sonst auf den
jeweiligen Datentraeger zeigen wuerde. Die App startet nach dem Einstecken
einfach per Doppelklick.

Automatische Updates: Dafuer auf der GitHub-Release-Seite die Datei
"Schneelandschaft.cmd" herunterladen und starten. Sie installiert die App
nach %LOCALAPPDATA%\Schneelandschaft, prueft bei jedem Start auf eine neue
Version und behaelt den Ordner "Daten" bei Updates bei.

Tastenkuerzel:
  Strg+Alt+S  Schneefall ein/aus
  Strg+Alt+Q  Beenden

Das Overlay ist durchklickbar; das Tray-Symbol (Schneeflocke) oeffnet das Menue.
`,
  'utf8'
);

const folderSize = dirSize(OUT);
console.log(`  Ordner: ${OUT}`);
console.log(`  Groesse: ${formatMb(folderSize)}`);

const skipZip = process.argv.includes('--no-zip');
if (!skipZip) {
  console.log('  packe ZIP (kann etwas dauern) ...');
  fs.rmSync(ZIP, { force: true });
  const result = spawnSync(
    'powershell.exe',
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `Compress-Archive -LiteralPath ${psQuote(OUT)} -DestinationPath ${psQuote(ZIP)} -CompressionLevel Optimal -Force`,
    ],
    { stdio: 'inherit' }
  );

  if (result.status === 0 && fs.existsSync(ZIP)) {
    console.log(`  ZIP: ${ZIP}`);
    console.log(`  ZIP-Groesse: ${formatMb(fs.statSync(ZIP).size)}`);
  } else {
    console.warn(
      '  Warnung: ZIP konnte nicht erstellt werden. Der portable Ordner ist trotzdem fertig.'
    );
  }
}

console.log('\nFertig. Zum Starten "Schneelandschaft.exe" doppelklicken.\n');
