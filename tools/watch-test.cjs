'use strict';

/**
 * Integrationstest fuer die Fenster-Erkennung: startet den PowerShell-Scanner,
 * wartet auf die ersten Daten und beendet ihn wieder.
 *
 *   node tools/watch-test.cjs
 */
const { WindowWatcher } = require('../windows-watcher');

const watcher = new WindowWatcher({ intervalMs: 1000 });
let got = 0;
const timer = setTimeout(() => {
  console.error('Keine Fensterdaten innerhalb von 15 Sekunden erhalten.');
  watcher.stop();
  process.exit(1);
}, 15000);

watcher.on('rects', (payload) => {
  got++;
  console.log(`Empfang #${got}: ${payload.sw}x${payload.sh}, ${payload.wins.length} Fenster`);
  for (const w of payload.wins.slice(0, 6)) {
    console.log(`  id=${w.id} x=${w.x} y=${w.y} w=${w.w} h=${w.h}`);
  }
  if (got >= 2) {
    clearTimeout(timer);
    watcher.stop();
    console.log('Fenster-Erkennung OK');
    process.exit(0);
  }
});

watcher.on('error', (err) => {
  console.error('Fehler:', err.message);
});

watcher.start();
