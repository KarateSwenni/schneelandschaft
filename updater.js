'use strict';

/**
 * Update-Mechanik fuer die Schneelandschaft.
 *
 * Es gibt bewusst KEINE periodischen Update-Pruefungen. Aufgerufen wird die
 * Pruefung nur:
 *   1. einmal beim Programmstart (mit zufaelliger Verzoegerung), und
 *   2. wenn der Nutzer im Tray-Menue "Nach Updates suchen" anklickt.
 *
 * Das Release enthaelt neben der grossen portablen ZIP (mit Electron) ein
 * kleines App-Paket "Schneelandschaft-app.zip" und ein "manifest.json" mit
 * SHA-256-Pruefsummen fuer jede Datei. Beim Update werden nur Dateien
 * heruntergeladen/heruntergeschrieben, deren Pruefsumme sich wirklich
 * geaendert hat. Dateien, die im neuen Release fehlen, werden entfernt.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const REPO = 'KarateSwenni/schneelandschaft';
const RELEASES_URL = `https://github.com/${REPO}/releases/latest/download`;
const REQUEST_TIMEOUT_MS = 20000;
const DOWNLOAD_TIMEOUT_MS = 120000;
const STATE_FILE = 'update-state.json';

function defaultManifestUrl() {
  return `${RELEASES_URL}/manifest.json`;
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function hashFile(file) {
  try {
    return sha256(await fs.promises.readFile(file));
  } catch {
    return null;
  }
}

function versionParts(value) {
  return String(value)
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((part) => {
      const number = parseInt(part, 10);
      return Number.isFinite(number) ? number : 0;
    });
}

/** Vergleicht zwei Versionsnummern; > 0 heisst a ist neuer als b. */
function compareVersions(a, b) {
  const left = versionParts(a);
  const right = versionParts(b);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Prueft einen Pfad aus dem Manifest und liefert den sicheren absoluten Pfad
 * innerhalb von root. Verhindert "..", absolute Pfade und Laufwerksangaben.
 */
function resolveInside(root, relative) {
  if (typeof relative !== 'string' || !relative.trim()) {
    throw new Error('Ungueltiger Dateipfad im Update-Manifest.');
  }
  if (relative.includes('\0') || path.isAbsolute(relative) || /^[a-zA-Z]:/.test(relative)) {
    throw new Error(`Unsicherer Dateipfad im Update-Manifest: ${relative}`);
  }
  const normalized = path.normalize(relative);
  const base = path.resolve(root);
  const full = path.resolve(base, normalized);
  if (full !== base && !full.startsWith(base + path.sep)) {
    throw new Error(`Dateipfad verlässt den App-Ordner: ${relative}`);
  }
  if (full === base) {
    throw new Error(`Ungueltiger Dateipfad im Update-Manifest: ${relative}`);
  }
  return full;
}

function validateManifest(manifest) {
  if (!manifest || typeof manifest !== 'object') {
    throw new Error('Update-Manifest ist leer oder ungueltig.');
  }
  if (typeof manifest.version !== 'string' || !manifest.version.trim()) {
    throw new Error('Update-Manifest enthaelt keine Version.');
  }
  const archive = manifest.archive;
  if (
    !archive ||
    typeof archive.name !== 'string' ||
    path.basename(archive.name) !== archive.name ||
    !/^[0-9a-f]{64}$/i.test(String(archive.sha256 || ''))
  ) {
    throw new Error('Update-Manifest enthaelt kein gueltiges App-Paket.');
  }
  if (!manifest.files || typeof manifest.files !== 'object') {
    throw new Error('Update-Manifest enthaelt keine Dateiliste.');
  }
  const entries = Object.entries(manifest.files);
  if (!entries.length) {
    throw new Error('Update-Manifest enthaelt keine Dateien.');
  }
  for (const [relative, hash] of entries) {
    if (relative === STATE_FILE) {
      throw new Error('update-state.json darf nicht Teil des Updates sein.');
    }
    resolveInside(process.cwd(), relative);
    if (!/^[0-9a-f]{64}$/i.test(String(hash || ''))) {
      throw new Error(`Ungueltige Pruefsumme fuer ${relative}.`);
    }
  }
  return manifest;
}

async function fetchManifest({ manifestUrl, fetchImpl }) {
  const url = new URL(manifestUrl);
  url.searchParams.set('_', String(Date.now()));
  const response = await fetchImpl(url.toString(), {
    redirect: 'follow',
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache',
    },
  });
  if (!response.ok) {
    throw new Error(`Update-Manifest konnte nicht geladen werden (HTTP ${response.status}).`);
  }
  return validateManifest(await response.json());
}

async function downloadArchive({ url, expectedHash, expectedSize, fetchImpl }) {
  const response = await fetchImpl(url, {
    redirect: 'follow',
    cache: 'no-store',
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    headers: {
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache',
    },
  });
  if (!response.ok) {
    throw new Error(`Update-Paket konnte nicht geladen werden (HTTP ${response.status}).`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (expectedSize && buffer.length !== expectedSize) {
    throw new Error(
      `Update-Paket ist unvollstaendig (${buffer.length} statt ${expectedSize} Bytes).`
    );
  }
  if (sha256(buffer).toLowerCase() !== String(expectedHash).toLowerCase()) {
    throw new Error('Pruefsumme des Update-Pakets stimmt nicht.');
  }
  return buffer;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

/**
 * Liest ein ZIP aus dem Speicher. Das App-Paket ist klein (unter 1 MB), daher
 * brauchen wir weder temporaere Dateien noch externe Entpacker. Unterstuetzt
 * werden die Methoden "stored" und "deflate", wie sie Compress-Archive und
 * tar erzeugen.
 */
function readZip(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new Error('Update-Paket ist keine gueltige ZIP-Datei.');
  }

  let eocd = -1;
  const minimum = Math.max(0, buffer.length - 65557);
  for (let index = buffer.length - 22; index >= minimum; index--) {
    if (buffer.readUInt32LE(index) === EOCD_SIGNATURE) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) {
    throw new Error('Update-Paket ist keine gueltige ZIP-Datei.');
  }

  const count = buffer.readUInt16LE(eocd + 10);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (count === 0xffff || centralOffset === 0xffffffff) {
    throw new Error('ZIP64-Update-Pakete werden nicht unterstuetzt.');
  }

  const files = new Map();
  let offset = centralOffset;
  for (let index = 0; index < count; index++) {
    if (
      offset + 46 > buffer.length ||
      buffer.readUInt32LE(offset) !== CENTRAL_SIGNATURE
    ) {
      throw new Error('Update-Paket ist beschaedigt (Zentralverzeichnis).');
    }

    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);

    if (offset + 46 + nameLength > buffer.length) {
      throw new Error('Update-Paket ist beschaedigt (Dateiname).');
    }
    const rawName = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;

    const name = rawName.replace(/\\/g, '/').replace(/^\.\/+/, '');
    if (!name || name.endsWith('/')) continue;

    if (flags & 0x1) {
      throw new Error(`Verschluesselter Eintrag im Update-Paket: ${name}`);
    }
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
      throw new Error('ZIP64-Update-Pakete werden nicht unterstuetzt.');
    }
    if (
      localOffset + 30 > buffer.length ||
      buffer.readUInt32LE(localOffset) !== LOCAL_SIGNATURE
    ) {
      throw new Error(`Update-Paket ist beschaedigt (${name}).`);
    }

    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    if (dataStart + compressedSize > buffer.length) {
      throw new Error(`Update-Paket ist beschaedigt (${name}).`);
    }

    const raw = buffer.subarray(dataStart, dataStart + compressedSize);
    let data;
    if (method === 0) {
      data = Buffer.from(raw);
    } else if (method === 8) {
      data = zlib.inflateRawSync(raw);
    } else {
      throw new Error(`Nicht unterstuetzte ZIP-Kompression (${method}) fuer ${name}.`);
    }
    if (uncompressedSize && data.length !== uncompressedSize) {
      throw new Error(`Entpackte Groesse passt nicht fuer ${name}.`);
    }

    files.set(name, data);
  }

  if (!files.size) {
    throw new Error('Update-Paket enthaelt keine Dateien.');
  }
  return files;
}

function readState(appDir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(appDir, STATE_FILE), 'utf8'));
  } catch {
    return null;
  }
}

function writeState(appDir, manifest) {
  const state = {
    version: manifest.version,
    files: Object.keys(manifest.files).sort(),
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(
    path.join(appDir, STATE_FILE),
    `${JSON.stringify(state, null, 2)}\n`,
    'utf8'
  );
}

/**
 * Prueft auf ein Update und installiert es bei Bedarf.
 *
 * Optionen:
 *   appDir           Zielordner der App (resources/app bzw. Projektordner)
 *   currentVersion   lokale Version, z. B. app.getVersion()
 *   manifestUrl      alternative Manifest-URL (Tests / Firmenspiegel)
 *   fetchImpl        alternative fetch-Implementierung (Tests)
 *   versionFile      optionale version.txt neben der EXE
 *   log              Logfunktion
 */
async function checkForUpdate(options) {
  const {
    appDir,
    currentVersion,
    manifestUrl = defaultManifestUrl(),
    fetchImpl = globalThis.fetch,
    versionFile = null,
    log = () => {},
    staggerMs = 0,
  } = options || {};

  if (!appDir) throw new Error('Zielordner fuer das Update fehlt.');
  if (typeof fetchImpl !== 'function') throw new Error('fetch ist nicht verfuegbar.');

  if (staggerMs > 0) {
    const delay = Math.floor(Math.random() * staggerMs);
    log(`Update-Pruefung startet in ${Math.round(delay / 1000)} s (entzerrt).`);
    await new Promise((resolve) => setTimeout(resolve, delay));
  }

  log(`Update-Pruefung: ${manifestUrl}`);
  const manifest = await fetchManifest({ manifestUrl, fetchImpl });
  const comparison = compareVersions(manifest.version, currentVersion);
  if (comparison <= 0) {
    log(`Update-Pruefung: Version ${currentVersion} ist aktuell (online ${manifest.version}).`);
    return { status: 'current', version: manifest.version, currentVersion };
  }

  // Nur Dateien anfassen, deren Pruefsumme abweicht.
  const changed = [];
  for (const [relative, expectedHash] of Object.entries(manifest.files)) {
    const target = resolveInside(appDir, relative);
    const localHash = await hashFile(target);
    if (localHash !== expectedHash) changed.push(relative);
  }

  // Dateien aus dem vorherigen Release, die es nicht mehr gibt, entfernen.
  const previous = readState(appDir);
  const removed = [];
  if (previous && Array.isArray(previous.files)) {
    for (const relative of previous.files) {
      if (Object.prototype.hasOwnProperty.call(manifest.files, relative)) continue;
      try {
        const target = resolveInside(appDir, relative);
        if (fs.existsSync(target)) removed.push({ relative, target });
      } catch {
        /* Unsichere Altpfade ignorieren. */
      }
    }
  }

  log(
    `Update ${manifest.version}: ${changed.length} Datei(en) geaendert, ` +
      `${removed.length} entfernt.`
  );

  if (changed.length === 0) {
    // Kein Download noetig - es wurde nur etwas entfernt.
    for (const entry of removed) fs.rmSync(entry.target, { force: true });
    writeState(appDir, manifest);
    if (versionFile) {
      try {
        fs.writeFileSync(versionFile, `${manifest.version}\n`, 'utf8');
      } catch {
        /* version.txt ist nur informativ. */
      }
    }
    return {
      status: 'updated',
      version: manifest.version,
      changed,
      removed: removed.map((entry) => entry.relative),
      downloaded: 0,
    };
  }

  const archiveUrl = new URL(manifest.archive.name, manifestUrl);
  archiveUrl.searchParams.set('_', String(Date.now()));
  const zipBuffer = await downloadArchive({
    url: archiveUrl.toString(),
    expectedHash: manifest.archive.sha256,
    expectedSize: manifest.archive.size,
    fetchImpl,
  });
  const downloaded = zipBuffer.length;
  const entries = readZip(zipBuffer);

  // package.json zuletzt schreiben: Erst wenn alle anderen Dateien sicher
  // angekommen sind, darf die Versionsnummer steigen. Sonst wuerde ein
  // abgebrochenes Update beim naechsten Start als "aktuell" gelten.
  changed.sort((a, b) => {
    if (a === 'package.json') return 1;
    if (b === 'package.json') return -1;
    return 0;
  });

  for (const relative of changed) {
    const data = entries.get(relative);
    if (!data) {
      throw new Error(`Datei ${relative} fehlt im Update-Paket.`);
    }
    if (sha256(data) !== manifest.files[relative]) {
      throw new Error(`Pruefsumme fuer ${relative} stimmt nicht.`);
    }
    const destination = resolveInside(appDir, relative);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    const temporary = `${destination}.neu-${process.pid}`;
    fs.writeFileSync(temporary, data);
    try {
      fs.renameSync(temporary, destination);
    } catch {
      fs.writeFileSync(destination, data);
      fs.rmSync(temporary, { force: true });
    }
  }

  for (const entry of removed) {
    fs.rmSync(entry.target, { force: true });
  }

  writeState(appDir, manifest);
  if (versionFile) {
    try {
      fs.writeFileSync(versionFile, `${manifest.version}\n`, 'utf8');
    } catch {
      /* version.txt ist nur informativ. */
    }
  }

  log(
    `Update auf ${manifest.version} installiert ` +
      `(${changed.length} Dateien, ${downloaded} Bytes).`
  );
  return {
    status: 'updated',
    version: manifest.version,
    changed,
    removed: removed.map((entry) => entry.relative),
    downloaded,
  };
}

module.exports = {
  REPO,
  RELEASES_URL,
  STATE_FILE,
  checkForUpdate,
  compareVersions,
  defaultManifestUrl,
  hashFile,
  resolveInside,
  validateManifest,
};
