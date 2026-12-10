'use strict';

const {
  app,
  BrowserWindow,
  dialog,
  Menu,
  Tray,
  globalShortcut,
  ipcMain,
  nativeImage,
  net,
  protocol,
  screen,
  shell,
} = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const { snowflakeIcon } = require('./icon');
const { overlayBounds } = require('./display');
const { WindowWatcher } = require('./windows-watcher');
const { checkForUpdate } = require('./updater');

// ---------------------------------------------------------------------------
// Portable-Betrieb
//
// Liegt neben der EXE eine Datei "portable.flag", bleiben Einstellungen und
// Log im Unterordner "Daten". Damit laesst sich der komplette Ordner auf einen
// USB-Stick kopieren und auf jedem Windows-Rechner ohne Installation starten.
// ---------------------------------------------------------------------------

const PORTABLE_FLAG = 'portable.flag';
const portableExeDir = path.dirname(process.execPath);
const portableMode =
  app.isPackaged && fs.existsSync(path.join(portableExeDir, PORTABLE_FLAG));
const portableDataDir = portableMode ? path.join(portableExeDir, 'Daten') : null;

if (portableMode) {
  try {
    fs.mkdirSync(portableDataDir, { recursive: true });
    app.setPath('userData', portableDataDir);
  } catch {
    // Schreibgeschuetzter Datentraeger (z. B. CD): Dann nutzt die App wie
    // gewohnt den Benutzerordner, bleibt aber ansonsten voll funktionsfaehig.
  }
}

// Eigene, "sichere" URL fuer den Renderer. Damit funktionieren ES-Module
// (bei file:// blockiert Chromium den Import).
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'schnee',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);

// Die Simulation soll auch dann weiterlaufen, wenn das Overlay fuer ein
// Vollbild-Programm ausgeblendet ist. Ohne diese Schalter friert Chromium
// Timer und Animationen in versteckten oder verdeckten Fenstern ein.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function registerAppProtocol() {
  const srcDir = path.resolve(__dirname, 'src');
  protocol.handle('schnee', (request) => {
    try {
      const url = new URL(request.url);
      const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      const filePath = path.resolve(srcDir, relative);
      if (filePath !== srcDir && !filePath.startsWith(srcDir + path.sep)) {
        return new Response('Forbidden', { status: 403 });
      }
      const data = fs.readFileSync(filePath);
      const type = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
      return new Response(data, { headers: { 'content-type': type } });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

const DEFAULT_SETTINGS = {
  enabled: true,
  intensity: 1,
  effects: {
    animals: true,
    santa: true,
    snowman: true,
    tree: true,
    plow: true,
    wind: true,
  },
  sky: {
    sun: true,
    moon: true,
    stars: true,
    clouds: true,
    frost: true,
    haze: true,
  },
  startWithWindows: false,
};

let win = null;
let tray = null;
let watcher = null;
let settings = { ...DEFAULT_SETTINGS };
let lastRects = null;
let fullscreenActive = false;
let quitting = false;
let updateBusy = false;
let updateRestartPending = false;
let startupUpdateTimer = null;
let boundsTimer = null;

// ---------------------------------------------------------------------------
// Einstellungen
// ---------------------------------------------------------------------------

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function logPath() {
  return path.join(app.getPath('userData'), 'schnee.log');
}

function log(message) {
  try {
    const line = `[${new Date().toISOString()}] ${message}\n`;
    fs.appendFileSync(logPath(), line);
  } catch {
    /* Log ist optional */
  }
}

function mergeSettings(base, patch) {
  const merged = { ...base, ...(patch || {}) };
  merged.effects = { ...base.effects, ...((patch && patch.effects) || {}) };
  merged.sky = { ...base.sky, ...((patch && patch.sky) || {}) };
  merged.intensity = Number(merged.intensity) || 1;
  merged.enabled = merged.enabled !== false;
  merged.startWithWindows = portableMode ? false : !!merged.startWithWindows;
  return merged;
}

function loadSettings() {
  try {
    const raw = fs.readFileSync(settingsPath(), 'utf8');
    return mergeSettings(DEFAULT_SETTINGS, JSON.parse(raw));
  } catch {
    return mergeSettings(DEFAULT_SETTINGS, {});
  }
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2), 'utf8');
  } catch (err) {
    log(`Einstellungen konnten nicht gespeichert werden: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// Overlay-Fenster
// ---------------------------------------------------------------------------

function displayBounds() {
  return overlayBounds(screen.getPrimaryDisplay());
}

function createOverlay() {
  const bounds = displayBounds();

  win = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    roundedCorners: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    show: false,
    alwaysOnTop: true,
    acceptFirstMouse: true,
    title: 'Schneelandschaft',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });

  // Das Fenster endet an der Taskleiste. Bei automatisch ausgeblendeter
  // Taskleiste ist der Arbeitsbereich der volle Bildschirm, sodass die
  // Landschaft bis zur unteren Bildschirmkante reicht.
  win.setBounds(bounds, false);

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true);

  win.once('ready-to-show', () => {
    if (settings.enabled && !fullscreenActive) win.showInactive();
    sendSettings();
    if (lastRects) sendRects(lastRects);
  });

  win.webContents.on('did-finish-load', () => {
    sendSettings();
    if (lastRects) sendRects(lastRects);
  });

  // Warnungen und Fehler aus dem Renderer landen im Log (neue Event-API).
  win.webContents.on('console-message', (details) => {
    const severity = details && details.level;
    const text = details && details.message;
    if (severity === 'error' || severity === 'warning') {
      log(`Renderer ${severity}: ${text}`);
    }
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    log(`Renderer beendet: ${details.reason}`);
  });

  win.on('closed', () => {
    win = null;
  });

  win.loadURL('schnee://app/index.html');
}

function sendSettings() {
  if (win && !win.isDestroyed()) {
    win.webContents.send('settings:changed', settings);
  }
}

function sendRects(payload) {
  if (win && !win.isDestroyed()) {
    win.webContents.send('windows:rects', payload);
  }
}

function applyVisibility() {
  if (!win || win.isDestroyed()) return;
  if (settings.enabled && !fullscreenActive) {
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver');
  } else {
    win.hide();
  }
}

/**
 * Ein Vollbild-Programm im Vordergrund bekommt den ganzen Bildschirm:
 * Das Overlay wird ausgeblendet, die Simulation laeuft aber weiter
 * (backgroundThrottling ist deaktiviert).
 */
function applyFullscreen() {
  if (!win || win.isDestroyed()) return;
  if (fullscreenActive) {
    win.hide();
    log('Vollbild erkannt - Overlay ausgeblendet.');
    return;
  }

  log('Vollbild beendet - Overlay wieder sichtbar.');
  if (settings.enabled) {
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver');
  }
}

function applyLoginItem() {
  // Portable Instanzen werden nicht in den Windows-Autostart eingetragen:
  // Der Pfad zeigt sonst auf den USB-Stick oder einen anderen Rechner.
  if (portableMode) return;
  try {
    if (app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: !!settings.startWithWindows });
    } else {
      app.setLoginItemSettings({
        openAtLogin: !!settings.startWithWindows,
        path: process.execPath,
        args: [path.resolve(__dirname)],
      });
    }
  } catch (err) {
    log(`Autostart konnte nicht gesetzt werden: ${err.message}`);
  }
}

function updateSettings(patch) {
  settings = mergeSettings(settings, patch);
  saveSettings();
  sendSettings();
  applyVisibility();
  applyLoginItem();
  buildTrayMenu();
}

// ---------------------------------------------------------------------------
// Tray
// ---------------------------------------------------------------------------

function effectItem(key, label) {
  return {
    label,
    type: 'checkbox',
    checked: !!settings.effects[key],
    click: (item) => updateSettings({ effects: { [key]: item.checked } }),
  };
}

function skyItem(key, label) {
  return {
    label,
    type: 'checkbox',
    checked: !!settings.sky[key],
    click: (item) => updateSettings({ sky: { [key]: item.checked } }),
  };
}

// Legt eine Desktop-Verknuepfung mit Schneeflocken-Symbol an. Der Launcher
// macht das bei der Installation; hier laesst sie sich fuer die portable
// Version oder nach dem Verschieben des Ordners erneut anlegen.
async function createDesktopShortcut() {
  if (!app.isPackaged) {
    await dialog.showMessageBox({
      type: 'info',
      title: 'Schneelandschaft',
      message: 'Im Entwicklungsbetrieb nicht verfügbar.',
      detail: 'Die Verknüpfung wird von der installierten oder portablen App angelegt.',
      buttons: ['OK'],
    });
    return;
  }

  try {
    const iconPath = path.join(__dirname, 'schneeflocke.ico');
    const shortcut = path.join(app.getPath('desktop'), 'Schneelandschaft.lnk');
    const target = process.execPath;

    const ok = shell.writeShortcutLink(shortcut, 'create', {
      target,
      cwd: path.dirname(target),
      description: 'Schneelandschaft',
      icon: fs.existsSync(iconPath) ? iconPath : target,
      iconIndex: 0,
    });
    if (!ok) throw new Error('Windows hat die Verknüpfung nicht angelegt.');

    log(`Desktop-Verknuepfung angelegt: ${shortcut}`);
    await dialog.showMessageBox({
      type: 'info',
      title: 'Schneelandschaft',
      message: 'Desktop-Verknüpfung angelegt.',
      detail: shortcut,
      buttons: ['OK'],
    });
  } catch (err) {
    log(`Desktop-Verknuepfung fehlgeschlagen: ${err.message}`);
    await dialog.showMessageBox({
      type: 'error',
      title: 'Schneelandschaft',
      message: 'Die Desktop-Verknüpfung konnte nicht angelegt werden.',
      detail: err.message,
      buttons: ['OK'],
    });
  }
}

function buildTrayMenu() {
  if (!tray) return;
  const intensityItem = (value, label) => ({
    label,
    type: 'radio',
    checked: Math.abs(settings.intensity - value) < 0.01,
    click: () => updateSettings({ intensity: value }),
  });

  const template = [
    {
      label: 'Schneefall',
      type: 'checkbox',
      checked: !!settings.enabled,
      click: (item) => updateSettings({ enabled: item.checked }),
    },
    { type: 'separator' },
    {
      label: 'Intensität',
      submenu: [
        intensityItem(0.6, 'Leicht'),
        intensityItem(1, 'Normal'),
        intensityItem(1.7, 'Stark'),
        intensityItem(2.6, 'Schneesturm'),
      ],
    },
    {
      label: 'Effekte',
      submenu: [
        effectItem('animals', 'Tiere mit Fußspuren'),
        effectItem('santa', 'Weihnachtsmann mit Schlitten'),
        effectItem('snowman', 'Kinder bauen Schneemann'),
        effectItem('tree', 'Tannenbaum mit Geschenken'),
        effectItem('plow', 'Schneepflug'),
        effectItem('wind', 'Windböen'),
      ],
    },
    {
      label: 'Himmel & Frost',
      submenu: [
        skyItem('sun', 'Sonne'),
        skyItem('moon', 'Mond'),
        skyItem('stars', 'Sterne'),
        skyItem('clouds', 'Wolken am oberen Rand'),
        skyItem('frost', 'Frost in den Ecken'),
        skyItem('haze', 'Dunst am Boden'),
      ],
    },
  ];

  template.push(
    { type: 'separator' },
    {
      label: updateBusy ? 'Suche nach Updates ...' : 'Nach Updates suchen',
      enabled: !updateBusy,
      click: () => {
        runUpdateCheck({ interactive: true });
      },
    }
  );

  if (updateRestartPending) {
    template.push({
      label: 'Jetzt neu starten (Update)',
      click: () => restartApp(),
    });
  }

  template.push({
    label: 'Desktop-Verknüpfung anlegen',
    click: () => {
      createDesktopShortcut();
    },
  });

  if (portableMode) {
    template.push(
      { type: 'separator' },
      {
        label: 'Portable: Daten liegen im Ordner "Daten"',
        enabled: false,
      }
    );
  } else {
    template.push(
      { type: 'separator' },
      {
        label: 'Mit Windows starten',
        type: 'checkbox',
        checked: !!settings.startWithWindows,
        click: (item) => updateSettings({ startWithWindows: item.checked }),
      }
    );
  }

  template.push(
    { type: 'separator' },
    {
      label: 'Beenden',
      click: () => {
        quitting = true;
        app.quit();
      },
    }
  );

  tray.setContextMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------------------
// Updates
//
// Es gibt bewusst keine periodischen Pruefungen. Ein Update wird nur beim
// Programmstart (einmal, zeitlich entzerrt) und auf ausdruecklichen Klick im
// Tray-Menue gesucht. Das Manifest enthaelt SHA-256-Pruefsummen; herunter-
// geladen wird nur das kleine App-Paket, geschrieben werden nur geaenderte
// Dateien.
// ---------------------------------------------------------------------------

function updateManifestUrl() {
  const base = process.env.SCHNEE_UPDATE_BASE;
  if (base) return `${base.replace(/\/+$/, '')}/manifest.json`;
  return undefined;
}

function restartApp() {
  log('Neustart fuer Update ...');
  quitting = true;
  if (startupUpdateTimer) {
    clearTimeout(startupUpdateTimer);
    startupUpdateTimer = null;
  }
  try {
    if (watcher) watcher.stop();
  } catch {
    /* Beim Beenden nicht weiter stoeren. */
  }
  try {
    globalShortcut.unregisterAll();
  } catch {
    /* Beim Beenden nicht weiter stoeren. */
  }
  try {
    const args = process.argv
      .slice(1)
      .filter((arg) => arg !== '--skip-update');
    app.relaunch({ args: args.concat('--skip-update') });
  } catch (err) {
    log(`Neustart fehlgeschlagen: ${err.message}`);
  }
  app.exit(0);
}

async function runUpdateCheck({ interactive }) {
  if (updateBusy) return;

  if (!app.isPackaged) {
    if (interactive) {
      await dialog.showMessageBox({
        type: 'info',
        title: 'Updates',
        message:
          'Updates sind nur in der installierten oder portablen Version verfuegbar.',
        detail: 'Die Entwicklungsversion wird direkt aus dem Projektordner gestartet.',
        buttons: ['OK'],
      });
    }
    return;
  }

  updateBusy = true;
  buildTrayMenu();

  try {
    const result = await checkForUpdate({
      appDir: __dirname,
      currentVersion: app.getVersion(),
      manifestUrl: updateManifestUrl(),
      versionFile: path.join(path.dirname(process.execPath), 'version.txt'),
      // net.fetch nutzt den System-Proxy und die Windows-Zertifikate.
      fetchImpl: (url, init) => net.fetch(url, init),
      log,
    });

    if (result.status === 'current') {
      if (interactive) {
        await dialog.showMessageBox({
          type: 'info',
          title: 'Schneelandschaft',
          message: `Version ${result.currentVersion} ist aktuell.`,
          detail: 'Es ist keine neuere Version verfuegbar.',
          buttons: ['OK'],
        });
      }
      return;
    }

    updateRestartPending = true;
    buildTrayMenu();
    log(
      `Update ${result.version} installiert ` +
        `(${result.changed.length} geaendert, ${result.removed.length} entfernt).`
    );

    if (interactive) {
      const answer = await dialog.showMessageBox({
        type: 'info',
        title: 'Update installiert',
        message: `Version ${result.version} wurde installiert.`,
        detail:
          `${result.changed.length} Datei(en) aktualisiert, ` +
          `${result.removed.length} entfernt. Fuer das Update muss die App ` +
          'neu starten.',
        buttons: ['Jetzt neu starten', 'Spaeter'],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
      });
      if (answer.response === 0) {
        restartApp();
        return;
      }
    } else {
      restartApp();
    }
  } catch (err) {
    log(`Update fehlgeschlagen: ${err.message}`);
    if (interactive) {
      await dialog.showMessageBox({
        type: 'error',
        title: 'Update fehlgeschlagen',
        message: 'Das Update konnte nicht installiert werden.',
        detail: err.message,
        buttons: ['OK'],
      });
    }
  } finally {
    updateBusy = false;
    buildTrayMenu();
  }
}

function scheduleStartupUpdateCheck() {
  if (!app.isPackaged) return;
  if (process.argv.slice(1).includes('--skip-update')) {
    log('Start-Update-Pruefung nach Neustart uebersprungen.');
    return;
  }

  // In einem Rechnerverbund sollen nicht alle Instanzen gleichzeitig auf
  // GitHub zugreifen. Das Overlay laeuft waehrend der Wartezeit normal.
  const delay = 5000 + Math.floor(Math.random() * 20000);
  log(`Start-Update-Pruefung in ${Math.round(delay / 1000)} s.`);
  startupUpdateTimer = setTimeout(() => {
    startupUpdateTimer = null;
    if (!quitting) runUpdateCheck({ interactive: false });
  }, delay);
}

function createTray() {
  const image = nativeImage.createFromBuffer(snowflakeIcon(32));
  tray = new Tray(image);
  tray.setToolTip(
    portableMode ? 'Schneelandschaft (portable)' : 'Schneelandschaft'
  );
  tray.on('double-click', () => updateSettings({ enabled: !settings.enabled }));
  buildTrayMenu();
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

ipcMain.handle('settings:get', () => settings);
ipcMain.on('renderer:ready', () => {
  sendSettings();
  if (lastRects) sendRects(lastRects);
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win && !win.isDestroyed() && settings.enabled && !fullscreenActive) {
      win.showInactive();
      win.setAlwaysOnTop(true, 'screen-saver');
    }
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('de.schneelandschaft.overlay');
    settings = loadSettings();
    if (!fs.existsSync(settingsPath())) saveSettings();

    registerAppProtocol();
    createOverlay();
    createTray();
    scheduleStartupUpdateCheck();

    watcher = new WindowWatcher({ intervalMs: 1200 });
    watcher.on('rects', (payload) => {
      lastRects = payload;

      const nowFullscreen = !!payload.fullscreen;
      if (nowFullscreen !== fullscreenActive) {
        fullscreenActive = nowFullscreen;
        applyFullscreen();
      }

      // Im Vollbild nichts an den versteckten Renderer schicken; beim
      // Verlassen wird der aktuelle Stand nachgeliefert.
      if (!fullscreenActive) sendRects(payload);
    });
    watcher.on('error', (err) => log(`Fenster-Erkennung: ${err.message}`));
    watcher.start();

    try {
      globalShortcut.register('Control+Alt+S', () => {
        updateSettings({ enabled: !settings.enabled });
      });
      globalShortcut.register('Control+Alt+Q', () => {
        quitting = true;
        app.quit();
      });
    } catch (err) {
      log(`Tastenkürzel: ${err.message}`);
    }

    const applyOverlayBounds = () => {
      if (!win || win.isDestroyed()) return;
      const next = displayBounds();
      const current = win.getBounds();
      if (
        current.x === next.x &&
        current.y === next.y &&
        current.width === next.width &&
        current.height === next.height
      ) {
        return;
      }
      win.setBounds(next);
      if (lastRects) sendRects(lastRects);
    };

    // Kurzzeitig eingeblendete Auto-Hide-Taskleisten sollen die Szene nicht
    // neu aufbauen: erst uebernehmen, wenn die Groesse stabil bleibt.
    const replaceOverlay = () => {
      if (boundsTimer) clearTimeout(boundsTimer);
      boundsTimer = setTimeout(() => {
        boundsTimer = null;
        applyOverlayBounds();
      }, 800);
    };
    screen.on('display-metrics-changed', replaceOverlay);
    screen.on('display-added', replaceOverlay);
    screen.on('display-removed', replaceOverlay);

    log(
      portableMode
        ? 'Schneelandschaft gestartet (portable).'
        : 'Schneelandschaft gestartet.'
    );
  });

  app.on('before-quit', () => {
    quitting = true;
    if (startupUpdateTimer) {
      clearTimeout(startupUpdateTimer);
      startupUpdateTimer = null;
    }
    if (boundsTimer) {
      clearTimeout(boundsTimer);
      boundsTimer = null;
    }
    if (watcher) watcher.stop();
    globalShortcut.unregisterAll();
  });

  app.on('window-all-closed', () => {
    if (!quitting) app.quit();
  });
}
