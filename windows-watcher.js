'use strict';

const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');

/**
 * Startet einen dauerhaften PowerShell-Prozess, der regelmaessig die
 * Positionen aller sichtbaren Fenster liefert. Damit kann der Schnee
 * auf Fensteroberkanten liegen bleiben.
 */
class WindowWatcher extends EventEmitter {
  constructor({ intervalMs = 1200 } = {}) {
    super();
    this.intervalMs = intervalMs;
    this.child = null;
    this.buffer = '';
    this.stopped = true;
    this.restartTimer = null;
    this.scriptPath = path.join(__dirname, 'scripts', 'windows.ps1');
  }

  start() {
    this.stopped = false;
    this.spawnWatcher();
  }

  stop() {
    this.stopped = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.child) {
      try {
        this.child.kill();
      } catch {
        /* egal */
      }
      this.child = null;
    }
  }

  spawnWatcher() {
    if (this.stopped) return;

    let script;
    try {
      script = fs.readFileSync(this.scriptPath, 'utf8');
    } catch (err) {
      this.emit('error', err);
      return;
    }

    script = script
      .replace(/__EXCLUDE_PID__/g, String(process.pid))
      .replace(/__INTERVAL_MS__/g, String(this.intervalMs));

    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    const powershell = path.join(
      process.env.SystemRoot || 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe'
    );

    let child;
    try {
      child = spawn(
        powershell,
        [
          '-NoLogo',
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-EncodedCommand',
          encoded,
        ],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
      );
    } catch (err) {
      this.emit('error', err);
      this.scheduleRestart();
      return;
    }

    this.child = child;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');

    child.stdout.on('data', (chunk) => this.consume(chunk));
    child.stderr.on('data', (text) => {
      const message = String(text).trim();
      // PowerShell verpackt Fortschritts-/Hinweisausgaben unter Windows in
      // CLIXML. Das ist kein Fehler und wuerde das Log nur fluten.
      if (!message || message.includes('#< CLIXML') || message.startsWith('<Objs')) return;
      this.emit('error', new Error(message.slice(0, 400)));
    });

    child.on('error', (err) => this.emit('error', err));
    child.on('exit', (code) => {
      this.child = null;
      if (!this.stopped) {
        this.emit('error', new Error(`Fenster-Erkennung beendet (Code ${code}). Neustart ...`));
        this.scheduleRestart();
      }
    });
  }

  scheduleRestart() {
    if (this.stopped || this.restartTimer) return;
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      this.spawnWatcher();
    }, 5000);
  }

  consume(chunk) {
    this.buffer += chunk;
    let index;
    while ((index = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, index).trim();
      this.buffer = this.buffer.slice(index + 1);
      if (!line.startsWith('{')) continue;
      try {
        const payload = JSON.parse(line);
        if (payload && Array.isArray(payload.wins) && payload.sw > 0) {
          this.emit('rects', payload);
        }
      } catch {
        /* unvollstaendige Zeile ignorieren */
      }
    }
    if (this.buffer.length > 2_000_000) this.buffer = '';
  }
}

module.exports = { WindowWatcher };
