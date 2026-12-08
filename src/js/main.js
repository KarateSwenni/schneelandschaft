import { Scene } from './scene.js';
import { DEFAULT_SETTINGS } from './config.js';

const canvas = document.getElementById('scene');
const scene = new Scene(canvas);

// Fuer Diagnose und Tests (z. B. Screenshot-Werkzeug in tools/).
window.__schneeScene = scene;

function applySettings(next) {
  const settings = {
    ...DEFAULT_SETTINGS,
    ...(next || {}),
    effects: { ...DEFAULT_SETTINGS.effects, ...((next && next.effects) || {}) },
    sky: { ...DEFAULT_SETTINGS.sky, ...((next && next.sky) || {}) },
  };
  scene.applySettings(settings);
  syncLoop();
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  scene.resize(window.innerWidth, window.innerHeight, dpr);
}

window.addEventListener('resize', resize);
resize();

if (window.schnee) {
  window.schnee.onSettings(applySettings);
  window.schnee.onWindows((payload) => {
    // Vorschau-/Testwerkzeuge koennen die Fensterliste kurzzeitig festhalten,
    // damit echte Scanner-Meldungen die gestellte Szene nicht ueberschreiben.
    if (window.__previewLockWindows) return;
    scene.setWindows(payload);
  });
  window.schnee.getSettings().then(applySettings).catch(() => {});
  window.schnee.ready();
}

// ---------------------------------------------------------------------------
// Zeitgeber
//
// Im Vordergrund laeuft alles ueber requestAnimationFrame. Wird das Overlay
// aber fuer ein Vollbild-Programm ausgeblendet, liefert Chromium keine
// rAF-Callbacks mehr. Damit die Simulation trotzdem weiterlaeuft, treiben wir
// sie in diesem Fall mit einem Timer (in Kombination mit
// backgroundThrottling:false und den Background-Schaltern in main.js).
// ---------------------------------------------------------------------------

let last = performance.now();
let lastTick = performance.now();
let fallbackTimer = null;

function advance(now, draw) {
  // Real vergangene Zeit verwenden, aber grosse Spruenge (z. B. nach dem
  // Aufwachen) begrenzen, damit die Physik stabil bleibt.
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;

  scene.update(dt);
  if (draw) scene.draw();
}

function frame(now) {
  lastTick = now;
  // rAF laeuft wieder: ein eventuell aktiver Timer wird nicht mehr gebraucht.
  if (fallbackTimer !== null) {
    clearInterval(fallbackTimer);
    fallbackTimer = null;
  }
  advance(now, true);
  requestAnimationFrame(frame);
}

function startFallback() {
  if (fallbackTimer !== null) return;
  last = performance.now();
  fallbackTimer = setInterval(() => {
    lastTick = performance.now();
    // Nur simulieren, nicht zeichnen – das Fenster ist ja unsichtbar.
    advance(performance.now(), false);
  }, 16);
}

function stopFallback() {
  if (fallbackTimer === null) return;
  clearInterval(fallbackTimer);
  fallbackTimer = null;
}

function syncLoop() {
  if (scene.enabled === false) {
    stopFallback();
    return;
  }
  if (document.hidden) startFallback();
  else stopFallback();
}

document.addEventListener('visibilitychange', syncLoop);

// Wachhund: manche Vollbild-Programme verstecken das Overlay, ohne dass ein
// visibilitychange ankommt. Bleiben die rAF-Callbacks aus, uebernimmt der
// Timer und simuliert im Hintergrund weiter.
setInterval(() => {
  if (scene.enabled === false) return;
  if (fallbackTimer !== null) return;
  if (performance.now() - lastTick > 400) startFallback();
}, 500);

syncLoop();
requestAnimationFrame(frame);
