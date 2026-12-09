import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { overlayBounds } = require('../display.js');

let passed = 0;

function check(name, display, expected) {
  const actual = overlayBounds(display);
  assert.deepEqual(actual, expected, name);
  console.log(`  ok   ${name}`);
  passed++;
}

const full = { x: 0, y: 0, width: 1920, height: 1080 };

// Taskleiste unten sichtbar: Overlay endet 48 px ueber der Unterkante.
check(
  'Taskleiste unten: Overlay endet ueber der Taskleiste',
  { bounds: { ...full }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } },
  { x: 0, y: 0, width: 1920, height: 1032 }
);

// Automatisch ausgeblendete Taskleiste: Arbeitsbereich = voller Bildschirm.
check(
  'Taskleiste ausgeblendet: bis zur unteren Bildschirmkante',
  { bounds: { ...full }, workArea: { ...full } },
  { x: 0, y: 0, width: 1920, height: 1080 }
);

// Taskleiste oben oder links: volle Fenstergroesse, damit die
// Bildschirmkoordinaten der Fenster-Erkennung unveraendert bleiben.
check(
  'Taskleiste oben: volle Bildschirmgroesse',
  { bounds: { ...full }, workArea: { x: 0, y: 48, width: 1920, height: 1032 } },
  { x: 0, y: 0, width: 1920, height: 1080 }
);

check(
  'Taskleiste links: volle Bildschirmgroesse',
  { bounds: { ...full }, workArea: { x: 48, y: 0, width: 1872, height: 1080 } },
  { x: 0, y: 0, width: 1920, height: 1080 }
);

// Skalierte Displays liefern beliebige Werte - unveraendert uebernehmen.
check(
  'Skalierung 150 %: Werte werden uebernommen',
  {
    bounds: { x: 0, y: 0, width: 2560, height: 1440 },
    workArea: { x: 0, y: 0, width: 2560, height: 1376 },
  },
  { x: 0, y: 0, width: 2560, height: 1376 }
);

// Das Ergebnis darf den Bildschirm-Eintrag nicht veraendern.
const source = {
  bounds: { ...full },
  workArea: { x: 0, y: 0, width: 1920, height: 1032 },
};
const result = overlayBounds(source);
result.width = 1;
assert.equal(source.workArea.width, 1920, 'Quellobjekt bleibt unveraendert');
console.log('  ok   Quellobjekt bleibt unveraendert');
passed++;

console.log(`\nAlle ${passed} Anzeige-Tests bestanden.`);
