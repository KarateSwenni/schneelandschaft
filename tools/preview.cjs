'use strict';

/**
 * Startet die App kurz, simuliert Zeit und speichert Vorschaubilder.
 *
 *   node tools/preview.cjs
 *
 * Das Overlay ist dabei fuer einige Sekunden auf dem Desktop sichtbar.
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const ELECTRON = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const PORT = 9666;
const OUT_DIR = path.join(ROOT, 'tools', 'preview');

if (!fs.existsSync(ELECTRON)) {
  console.error('electron.exe fehlt. Bitte "npm install" ausfuehren.');
  process.exit(1);
}
fs.mkdirSync(OUT_DIR, { recursive: true });

const child = spawn(ELECTRON, [`--remote-debugging-port=${PORT}`, '.'], {
  cwd: ROOT,
  env: { ...process.env, ELECTRON_ENABLE_LOGGING: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let output = '';
child.stdout.on('data', (d) => (output += d));
child.stderr.on('data', (d) => (output += d));

function shutdown(code) {
  try {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } catch {
    /* egal */
  }
  process.exit(code);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function findPage() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && t.url.includes('index.html'));
      if (page) return page;
    } catch {
      /* noch nicht bereit */
    }
    await sleep(300);
  }
  throw new Error('Renderer nicht gefunden');
}

class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }

  open() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`${method}: Zeitueberschreitung`));
        }
      }, 60000);
    });
  }

  async eval(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.text + ' ' + (result.exceptionDetails.exception || {}).description);
    }
    return result.result.value;
  }
}

const COMPOSITE = `(() => {
  const src = document.getElementById('scene');
  const scene = window.__schneeScene;
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const x = c.getContext('2d');
  const day = scene && scene.scenery && typeof scene.scenery.dayAmountAt === 'function'
    ? scene.scenery.dayAmountAt(scene.time)
    : 0;
  const mix = (night, bright) => Math.round(night + (bright - night) * day);
  const g = x.createLinearGradient(0, 0, 0, c.height);
  g.addColorStop(0, 'rgb(' + mix(16, 74) + ',' + mix(42, 128) + ',' + mix(67, 170) + ')');
  g.addColorStop(0.55, 'rgb(' + mix(29, 120) + ',' + mix(66, 168) + ',' + mix(96, 204) + ')');
  g.addColorStop(1, 'rgb(' + mix(44, 168) + ',' + mix(88, 202) + ',' + mix(119, 226) + ')');
  x.fillStyle = g;
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(src, 0, 0);
  return c.toDataURL('image/png');
})()`;

async function capture(cdp, name) {
  const dataUrl = await cdp.eval(COMPOSITE);
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const file = path.join(OUT_DIR, name);
  fs.writeFileSync(file, Buffer.from(base64, 'base64'));
  console.log(`  gespeichert: tools/preview/${name}`);
}

async function captureCrop(cdp, name, rect, zoom = 3) {
  const [x, y, w, h] = rect;
  const dataUrl = await cdp.eval(`(() => {
    const src = document.getElementById('scene');
    const dpr = src.width / window.innerWidth;
    const [rawX, rawY, w, h] = ${JSON.stringify([x, y, w, h])};
    const x = Math.max(0, Math.min(window.innerWidth - w, rawX));
    const y = Math.max(0, Math.min(window.innerHeight - h, rawY));
    const zoom = ${zoom};
    const c = document.createElement('canvas');
    c.width = Math.round(w * zoom);
    c.height = Math.round(h * zoom);
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, c.height);
    g.addColorStop(0, '#102a43');
    g.addColorStop(1, '#2c5877');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(src, x * dpr, y * dpr, w * dpr, h * dpr, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  })()`);
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  fs.writeFileSync(path.join(OUT_DIR, name), Buffer.from(base64, 'base64'));
  console.log(`  gespeichert: tools/preview/${name}`);
}

async function main() {
  const page = await findPage();
  console.log('Renderer:', page.url);

  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send('Runtime.enable');

  for (let i = 0; i < 40; i++) {
    const ready = await cdp.eval('!!(window.__schneeScene && document.readyState === "complete")');
    if (ready) break;
    await sleep(250);
  }

  await sleep(2500);
  const boot = await cdp.eval(`(() => {
    const s = window.__schneeScene;
    return {
      flakeCount: s.snow.count,
      groundHeight: s.ground.heightAt(s.W / 2),
      windowSurfaces: s.surfaces.windows.size,
      actors: s.actors.length,
      size: [s.W, s.H, s.dpr],
    };
  })()`);
  console.log('Zustand nach dem Start:', boot);
  await capture(cdp, '01-start.png');

  // Himmel bei Mittag: Sonne, Wolken und blaue Tagesstimmung pruefen.
  const noon = await cdp.eval(`(() => {
    const s = window.__schneeScene;
    const before = s.time;
    s.time = s.scenery.cycleSeconds * 0.5;
    s.scenery.time = s.time;
    s.draw();
    return { before, day: s.scenery.dayAmountAt(s.time) };
  })()`);
  console.log('Himmel am Mittag:', noon);
  await capture(cdp, '38-himmel-tag.png');
  await cdp.eval(`(() => {
    const s = window.__schneeScene;
    s.time = ${JSON.stringify(noon.before)};
    s.scenery.time = s.time;
    s.draw();
    return true;
  })()`);

  // 60 Sekunden simulieren: Schneedecke waechst, erste Auftritte kommen.
  await cdp.eval(`(() => {
    const s = window.__schneeScene;
    for (let i = 0; i < 60 * 60; i++) s.update(1 / 60);
    s.draw();
    return true;
  })()`);
  const mid = await cdp.eval(`(() => {
    const s = window.__schneeScene;
    return {
      groundHeight: s.ground.heightAt(s.W / 2),
      maxGround: Math.max(...s.ground.h),
      windowSurfaces: s.surfaces.windows.size,
      actors: s.actors.map((a) => a.constructor.name),
      footprints: s.surfaces.footprints.length,
    };
  })()`);
  console.log('Zustand nach 60 s:', mid);
  await capture(cdp, '02-60s.png');
  await captureCrop(cdp, '09-kante.png', [0, 0, 900, 140], 2);

  // Nahaufnahme der Tiere samt Spuren.
  const animals = await cdp.eval(`(() => {
    const s = window.__schneeScene;
    return s.actors
      .filter((a) => ['Fox', 'Rabbit'].includes(a.constructor.name))
      .map((a) => ({ x: a.x, kind: a.constructor.name }));
  })()`);
  if (animals.length) {
    const a = animals[0];
    console.log('Tier-Nahaufnahme:', a.kind, Math.round(a.x));
    await captureCrop(cdp, '04-tiere.png', [a.x - 260, 1080 - 230, 520, 230], 2);
  }

  // Weitere 60 Sekunden: Figuren und Schneepflug unterwegs.
  await cdp.eval(`(() => {
    const s = window.__schneeScene;
    for (let i = 0; i < 60 * 60; i++) s.update(1 / 60);
    s.draw();
    return true;
  })()`);
  const late = await cdp.eval(`(() => {
    const s = window.__schneeScene;
    return {
      groundHeight: s.ground.heightAt(s.W / 2),
      actors: s.actors.map((a) => a.constructor.name),
      footprints: s.surfaces.footprints.length,
      powder: s.powder.length,
    };
  })()`);
  console.log('Zustand nach 120 s:', late);
  await capture(cdp, '03-120s.png');

  // Gestellte Szene: Weihnachtsmann, Pflug und fertiger Schneemann zusammen.
  const showcase = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { Santa } = await import('schnee://app/js/actors/santa.js');
    const { Plow } = await import('schnee://app/js/actors/plow.js');
    const { SnowmanBuilder } = await import('schnee://app/js/actors/snowman.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.smoke.length = 0;

    const santa = new Santa(s);
    santa.x = s.W * 0.36;
    santa.baseY = 220;
    s.actors.push(santa);

    const plow = new Plow(s, 1);
    plow.x = s.W * 0.04;
    for (let i = 0; i < 60; i++) plow.update(1 / 60, i / 60);
    plow.x = s.W * 0.04;
    s.actors.push(plow);

    const builder = new SnowmanBuilder(s);
    builder.siteX = s.W * 0.66;
    for (let i = 0; i < 34 * 60; i++) builder.update(1 / 60, i / 60);
    s.actors.push(builder);

    for (let i = 0; i < 8; i++) s.update(1 / 60);
    s.draw();
    return {
      actors: s.actors.map((a) => a.constructor.name),
      santaDir: santa.dir,
      santaX: santa.x,
      santaY: santa.baseY,
      santaScale: santa.scale,
      plowDir: plow.dir,
      plowX: plow.x,
      snowmanX: builder.siteX,
      windowCount: s.surfaces.windows.size,
    };
  })()`);
  console.log('Gestellte Szene:', showcase);
  await capture(cdp, '05-showcase.png');
  await captureCrop(
    cdp,
    '06-schneemann.png',
    [showcase.snowmanX - 190, 1080 - 320, 380, 300],
    3
  );
  const rigLeft =
    showcase.santaDir > 0
      ? showcase.santaX - 100 * showcase.santaScale
      : showcase.santaX - 400 * showcase.santaScale;
  const rigRight =
    showcase.santaDir > 0
      ? showcase.santaX + 400 * showcase.santaScale
      : showcase.santaX + 100 * showcase.santaScale;
  await captureCrop(
    cdp,
    '07-weihnachtsmann.png',
    [
      rigLeft - 20,
      showcase.santaY - 120 * showcase.santaScale,
      rigRight - rigLeft + 40,
      180 * showcase.santaScale,
    ],
    1.6
  );
  await captureCrop(cdp, '08-pflug.png', [showcase.plowX - 180, 1080 - 220, 520, 220], 2);

  // Herden: eine laeuft unten ueber den Schnee, eine zieht oben durch die Luft.
  const herds = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { ReindeerHerd } = await import('schnee://app/js/actors/reindeer.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      plow: false,
      wind: false,
    };

    const ground = new ReindeerHerd(s, true, false);
    ground.dir = 1;
    ground.speed = 40;
    ground.x = s.W * 0.40;
    for (let i = 0; i < 3 * 60; i++) ground.update(1 / 60, i / 60);
    s.actors.push(ground);

    const flying = new ReindeerHerd(s, true, true);
    flying.dir = -1;
    flying.baseY = s.H * 0.30;
    flying.x = s.W * 0.60;
    for (let i = 0; i < 1.5 * 60; i++) flying.update(1 / 60, i / 60);
    s.actors.push(flying);

    for (let i = 0; i < 12; i++) s.update(1 / 60);
    s.draw();
    return {
      groundX: ground.x,
      groundCount: ground.count,
      flyingX: flying.x,
      flyingY: flying.baseY,
      flyingCount: flying.count,
      actors: s.actors.map((a) => a.constructor.name),
      hoofprints: s.surfaces.footprints.filter((f) => f.kind === 'hoof').length,
    };
  })()`);
  console.log('Herden:', herds);
  await capture(cdp, '10-herden.png');
  await captureCrop(
    cdp,
    '11-herde-boden.png',
    [herds.groundX - 330, 1080 - 250, 620, 250],
    2
  );
  await captureCrop(
    cdp,
    '12-herde-fliegen.png',
    [herds.flyingX - 210, herds.flyingY - 150, 720, 300],
    2
  );

  // Fensterkante: zu viel Schnee rutscht an den Enden ab und faellt.
  const shed = await cdp.eval(`(() => {
    const s = window.__schneeScene;
    s.actors.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      plow: false,
      wind: false,
    };

    const surf = [...s.surfaces.windows.values()][0];
    if (!surf) return { ok: false };

    // Natuerliches Profil: Grundschicht plus hoher Haufen am linken Ende.
    for (let i = 0; i < surf.n; i++) {
      const x = surf.x0 + (i + 0.5) * surf.cell;
      const dLeft = (x - surf.x0) / 70;
      const dMid = (x - (surf.x0 + surf.width * 0.55)) / 120;
      const bump = 0.6 + 0.4 * Math.sin(x * 0.01);
      surf.h[i] =
        10 +
        10 * Math.exp(-dLeft * dLeft) +
        5 * Math.exp(-dMid * dMid) * bump;
    }
    surf.h[0] = surf.maxHeight;
    surf.slipTimer = 0;
    const before = surf.heightAt(surf.x0 + 2);

    for (let i = 0; i < 2 * 60; i++) s.update(1 / 60);
    s.draw();

    return {
      ok: true,
      x0: surf.x0,
      x1: surf.x1,
      y: surf.y,
      before,
      after: surf.heightAt(surf.x0 + 2),
      snowCount: s.snow.count,
    };
  })()`);
  console.log('Fensterkante:', shed);
  if (shed && shed.ok) {
    await captureCrop(
      cdp,
      '13-kante-abrutschen.png',
      [shed.x0 - 130, shed.y - 70, 380, 400],
      2
    );
  }

  // Fensterseite: schon wenig Schnee rieselt langsam nach unten.
  const trickle = await cdp.eval(`(() => {
    const s = window.__schneeScene;
    const surf = [...s.surfaces.windows.values()][0];
    if (!surf) return { ok: false };
    for (let i = 0; i < surf.n; i++) surf.h[i] = surf.maxHeight * 0.42;
    surf.h[0] = surf.maxHeight * 0.62;
    surf.slipTimer = 0;
    for (let i = 0; i < 2.4 * 60; i++) s.update(1 / 60);
    s.draw();
    return { ok: true, x: surf.x0, y: surf.y, h: surf.heightAt(surf.x0 + 2) };
  })()`);
  console.log('Fensterseite rieselt:', trickle);
  if (trickle && trickle.ok) {
    await captureCrop(
      cdp,
      '18-fensterseite-rieselt.png',
      [trickle.x - 90, trickle.y - 55, 320, 300],
      2
    );
  }

  // Eiszapfen: an der Fensterunterkante wachsen lassen und dann abbrechen.
  const icicles = await cdp.eval(`(() => {
    const s = window.__schneeScene;
    s.actors.length = 0;
    s.ice.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      plow: false,
      wind: false,
    };

    let surf = null;
    for (const c of s.surfaces.windows.values()) {
      if (c.bottom != null && c.bottom > 160 && c.bottom < s.H - 10) {
        surf = c;
        break;
      }
    }
    if (!surf) surf = [...s.surfaces.windows.values()][0];
    if (!surf) return { ok: false, reason: 'kein Fenster' };

    // Falls die Unterkante in dieser Umgebung nicht sichtbar ist, eine
    // plausible Kante fuer das Vorschaubild setzen.
    if (surf.bottom == null || surf.bottom < 160 || surf.bottom > s.H - 10) {
      surf.bottom = Math.min(s.H - 120, surf.y + 420);
    }

    surf.icicles.length = 0;
    surf.iceTimer = 0;
    for (let i = 0; i < 90 * 60; i++) surf.updateIcicles(1 / 60, s.W, s.H);
    s.draw();

    return {
      ok: true,
      x: surf.x0 + surf.width / 2,
      x0: surf.x0,
      width: surf.width,
      bottom: surf.bottom,
      count: surf.icicles.length,
      maxLen: Math.max(...surf.icicles.map((ic) => ic.len), 0),
    };
  })()`);
  console.log('Eiszapfen:', icicles);
  if (icicles && icicles.ok) {
    await captureCrop(
      cdp,
      '14-eiszapfen.png',
      [icicles.x - 260, icicles.bottom - 45, 520, 230],
      2
    );

    const broken = await cdp.eval(`(() => {
      const s = window.__schneeScene;
      let surf = null;
      for (const c of s.surfaces.windows.values()) {
        if (c.bottom != null && Math.abs(c.bottom - ${icicles.bottom}) < 2) {
          surf = c;
          break;
        }
      }
      if (!surf) return { ok: false };
      const shards = surf.breakIcicles();
      for (const shard of shards) s.addIceShard(shard);
      for (let i = 0; i < 18; i++) s.update(1 / 60);
      s.draw();
      return { ok: true, shards: shards.length, inScene: s.ice.length };
    })()`);
    console.log('Eiszapfen abbrechen:', broken);
    if (broken && broken.ok) {
      await captureCrop(
        cdp,
        '15-eiszapfen-bruch.png',
        [icicles.x - 260, icicles.bottom - 45, 520, 230],
        2
      );
    }
  }

  // Weihnachtsmann verliert Geschenke, landet und sammelt sie zu Fuss ein.
  const giftsDrop = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { Santa } = await import('schnee://app/js/actors/santa.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      plow: false,
      wind: false,
    };

    const santa = new Santa(s);
    santa.dir = 1;
    santa.x = s.W * 0.45;
    santa.baseY = s.H * 0.18;
    santa.speed = 0;
    santa.t = 0;
    santa.willDrop = true;
    santa.dropAt = 0.6;
    s.actors.push(santa);

    for (let i = 0; i < 1.0 * 60; i++) s.update(1 / 60);
    s.draw();

    return {
      x: santa.x,
      y: santa.y,
      mode: santa.mode,
      count: santa.gifts.length,
      falling: santa.gifts.filter((g) => !g.landed).length,
    };
  })()`);
  console.log('Geschenke fallen:', giftsDrop);
  if (giftsDrop && giftsDrop.count > 0) {
    await captureCrop(
      cdp,
      '16-geschenke-fall.png',
      [giftsDrop.x - 430, giftsDrop.y - 150, 820, 380],
      1.6
    );

    const giftsWalk = await cdp.eval(`(() => {
      const s = window.__schneeScene;
      const santa = s.actors.find((a) => a.constructor.name === 'Santa');
      if (!santa) return { ok: false };

      for (let i = 0; i < 18 * 60; i++) {
        s.update(1 / 60);
        const allCollected =
          santa.gifts.length > 0 && santa.gifts.every((g) => g.collected);
        if (allCollected) break;
      }
      s.draw();

      return {
        ok: true,
        mode: santa.mode,
        x: santa.santaX,
        y: santa.santaY,
        sleighX: santa.x,
        sleighY: santa.y,
        carried: santa.carried,
        left: santa.gifts.filter((g) => !g.collected).length,
      };
    })()`);
    console.log('Geschenke einsammeln:', giftsWalk);
    if (giftsWalk && giftsWalk.ok) {
      const left = Math.min(giftsWalk.x, giftsWalk.sleighX) - 300;
      const right = Math.max(giftsWalk.x, giftsWalk.sleighX) + 340;
      const top = Math.min(giftsWalk.sleighY, giftsWalk.y) - 130;
      const bottom = Math.max(giftsWalk.sleighY, giftsWalk.y) + 40;
      await captureCrop(
        cdp,
        '17-geschenke-sammeln.png',
        [left, top, right - left, bottom - top],
        1.2
      );
    }
  }

  // Ueberlappende Fenster: Schnee des hinteren Fensters verschwindet hinter
  // dem Fenster davor.
  const overlap = await cdp.eval(`(() => {
    const s = window.__schneeScene;
    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      plow: false,
      wind: false,
    };

    const back = {
      id: 900,
      x: Math.round(s.W * 0.1),
      y: Math.round(s.H * 0.24),
      w: Math.round(s.W * 0.62),
      h: Math.round(s.H * 0.5),
    };
    const front = {
      id: 901,
      x: Math.round(s.W * 0.4),
      y: Math.round(s.H * 0.18),
      w: Math.round(s.W * 0.5),
      h: Math.round(s.H * 0.58),
    };

    // Vorderes Fenster zuerst: EnumWindows-Reihenfolge von vorne nach hinten.
    s.setWindows({ sw: s.W, sh: s.H, wins: [front, back] });
    for (const surf of s.surfaces.windows.values()) {
      surf.h.fill(14);
      surf.slipTimer = 999;
    }
    s.draw();

    const backSurf = s.surfaces.windows.get(900);
    const blockers = backSurf ? s.surfaces.blockersFor(backSurf) : [];

    return {
      ok: !!(backSurf && blockers.length),
      left: Math.min(front.x, back.x) - 70,
      top: Math.min(front.y, back.y) - 80,
      right: Math.max(front.x + front.w, back.x + back.w) + 70,
      bottom: Math.max(front.y, back.y) + 130,
      blockers: blockers.length,
    };
  })()`);
  console.log('Fenster-Ueberlappung:', overlap);
  if (overlap && overlap.ok) {
    await captureCrop(
      cdp,
      '19-fenster-ueberlappung.png',
      [overlap.left, overlap.top, overlap.right - overlap.left, overlap.bottom - overlap.top],
      1.1
    );
  }

  // Inaktives Fenster: Eisblumen, Eiszapfen und danach die Girlande.
  const frostPreview = await cdp.eval(`(() => {
    const s = window.__schneeScene;
    // Echte Scanner-Meldungen waehrend der Vorschau ignorieren.
    window.__previewLockWindows = true;
    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.surfaces.piles.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      plow: false,
      wind: false,
    };

    const active = {
      id: 500,
      x: Math.round(s.W * 0.05),
      y: Math.round(s.H * 0.16),
      w: Math.round(s.W * 0.34),
      h: Math.round(s.H * 0.48),
    };
    const frozen = {
      id: 501,
      x: Math.round(s.W * 0.48),
      y: Math.round(s.H * 0.18),
      w: Math.round(s.W * 0.44),
      h: Math.round(s.H * 0.56),
    };

    s.setWindows({ sw: s.W, sh: s.H, active: active.id, wins: [active, frozen] });
    const surf = s.surfaces.windows.get(frozen.id);
    if (!surf) return { ok: false };

    surf.frost = 0.72;
    surf.frostRate = 0;
    surf.icicles.length = 0;
    const count = 24;
    for (let i = 0; i < count; i++) {
      surf.icicles.push({
        off: 10 + (i * (surf.width - 20)) / (count - 1),
        len: 5 + (i % 5) * 1.6,
        max: 21.4,
        w: 2.2 + (i % 3) * 0.3,
        grow: 0.2,
        bend: (i % 2 ? 1 : -1) * 0.8,
        phase: i * 1.7,
      });
    }

    s.draw();
    return {
      ok: true,
      x: frozen.x,
      y: frozen.y,
      w: frozen.w,
      h: frozen.h,
      bottom: surf.bottom,
    };
  })()`);
  console.log('Eisblumen:', frostPreview);
  if (frostPreview && frostPreview.ok) {
    await captureCrop(
      cdp,
      '20-fenster-eisblumen.png',
      [
        frostPreview.x - 30,
        frostPreview.y - 40,
        frostPreview.w + 60,
        Math.min(1080, frostPreview.bottom) - frostPreview.y + 120,
      ],
      1
    );

    const garlandPreview = await cdp.eval(`(() => {
      const s = window.__schneeScene;
      const surf = [...s.surfaces.windows.values()].find((w) => w.id === 501);
      if (!surf) return { ok: false };
      surf.frost = 1;
      surf.frostRate = 0;
      surf.updateFrost(1 / 60);
      surf.garland = 4.4;
      s.draw();
      return { ok: true, x: surf.x0, y: surf.y, w: surf.width, bottom: surf.bottom };
    })()`);
    console.log('Girlande:', garlandPreview);
    if (garlandPreview && garlandPreview.ok) {
      await captureCrop(
        cdp,
        '21-fenster-girlande.png',
        [
          garlandPreview.x - 40,
          garlandPreview.y - 45,
          garlandPreview.w + 80,
          Math.min(1080, garlandPreview.bottom) - garlandPreview.y + 130,
        ],
        1
      );
    }
  }

  await cdp.eval('window.__previewLockWindows = false;');

  // Schneehaufen am Boden und das Kind beim Schneeengel.
  const stumblePreview = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { SnowmanBuilder } = await import('schnee://app/js/actors/snowman.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.surfaces.piles.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      plow: false,
      wind: false,
    };

    const builder = new SnowmanBuilder(s);
    builder.siteX = Math.round(s.W * 0.58);
    const kidX = builder.siteX - 260;
    s.surfaces.addPile(kidX, 20);
    s.surfaces.addPile(kidX + 44, 9);
    s.surfaces.addPile(kidX + 96, 6);
    s.actors.push(builder);

    for (let i = 0; i < 4.4 * 60; i++) s.update(1 / 60);
    s.draw();

    const kid = builder.kids[0];
    return {
      ok: !!(kid.fall && kid.fall.phase === 'cheer'),
      x: kid.x,
      y: s.groundTop(kid.x),
      phase: kid.fall ? kid.fall.phase : null,
      piles: s.surfaces.piles.length,
      angels: builder.angels.length,
    };
  })()`);
  console.log('Schneeengel:', stumblePreview);
  if (stumblePreview && stumblePreview.ok) {
    await captureCrop(
      cdp,
      '22-schneehaufen-schneeengel.png',
      [stumblePreview.x - 240, stumblePreview.y - 150, 480, 200],
      1.9
    );
  }

  // Zwei Kinder spazieren ueber den Schnee und stolpern ueber einen Haufen.
  const strollPreview = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { KidsStroll } = await import('schnee://app/js/actors/kids.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.surfaces.piles.length = 0;
    s.surfaces.windows.clear();
    s.surfaces.windowRects.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      plow: false,
      wind: false,
    };

    const stroll = new KidsStroll(s, 1);
    stroll.headX = Math.round(s.W * 0.5);
    stroll.speed = 34;
    s.surfaces.addPile(stroll.headX, 20);
    s.surfaces.addPile(stroll.headX - 46, 7);
    s.actors.push(stroll);

    for (let i = 0; i < 4.5 * 60; i++) s.update(1 / 60);
    s.draw();

    const kid = stroll.kids[0];
    return {
      ok: !!(kid.fall && kid.fall.phase === 'cheer'),
      x: kid.x,
      y: s.groundTop(kid.x),
      phase: kid.fall ? kid.fall.phase : null,
      angels: stroll.angels.length,
    };
  })()`);
  console.log('Kinder-Spaziergang:', strollPreview);
  if (strollPreview && strollPreview.ok) {
    await captureCrop(
      cdp,
      '25-kinder-spaziergang.png',
      [strollPreview.x - 250, strollPreview.y - 160, 500, 220],
      1.9
    );
  }

  // Rentiere in der Pause: Zigarre, Kaffee und Schnapsflasche.
  const reindeerPreview = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { Santa } = await import('schnee://app/js/actors/santa.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.surfaces.piles.length = 0;
    s.surfaces.windows.clear();
    s.surfaces.windowRects.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      plow: false,
      wind: false,
    };

    const santa = new Santa(s);
    santa.willDrop = false;
    santa.dir = 1;
    santa.scale = 1.1;
    santa.x = Math.round(s.W * 0.42);
    santa.baseY = Math.round(s.H * 0.24);
    santa.y = santa.baseY;
    santa.mode = 'walk';
    santa.santaX = santa.x - 120;
    santa.santaY = s.groundTop(santa.santaX);
    santa.gifts = [];
    s.actors.push(santa);
    s.__previewSanta = santa;

    s.draw();
    return {
      x: santa.x,
      y: santa.baseY,
      scale: santa.scale,
    };
  })()`);
  console.log('Rentier-Pause:', reindeerPreview);
  if (reindeerPreview) {
    const sc = reindeerPreview.scale;
    await captureCrop(
      cdp,
      '23-rentier-pause.png',
      [
        reindeerPreview.x - 120 * sc,
        reindeerPreview.y - 120 * sc,
        470 * sc,
        200 * sc,
      ],
      1.8
    );
  }

  // Zurueck im Schlitten: Zuegel schwingen, "HoHoHo!" und Grinsen.
  const hohoPreview = await cdp.eval(`(() => {
    const s = window.__schneeScene;
    const santa = s.__previewSanta;
    if (!santa) return null;

    santa.mode = 'celebrate';
    santa.gallopRate = 5.5;
    santa.celebrateT = 0.5;
    santa.grin = true;
    santa.slurLeft = 9;
    santa.slurPhase = 0.32;
    santa.gifts = [];
    s.draw();

    return { x: santa.x, y: santa.baseY, scale: santa.scale };
  })()`);
  console.log('HoHoHo:', hohoPreview);
  if (hohoPreview) {
    const sc = hohoPreview.scale;
    await captureCrop(
      cdp,
      '24-hohoho-grinsen.png',
      [
        hohoPreview.x - 120 * sc,
        hohoPreview.y - 175 * sc,
        470 * sc,
        240 * sc,
      ],
      1.8
    );
  }

  // Erwachsene bauen neben dem Schneemann eine Schneefrau ...
  const coupleBuild = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { SnowmanBuilder } = await import('schnee://app/js/actors/snowman.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.surfaces.piles.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      plow: false,
      wind: false,
    };

    const builder = new SnowmanBuilder(s);
    builder.siteX = Math.round(s.W * 0.48);
    builder.womanSide = builder.siteX < s.W / 2 ? 1 : -1;
    builder.womanX = builder.siteX + builder.womanSide * 118 * builder.scale;
    s.actors.push(builder);

    // Schneemann fertig, Erwachsene stehen bei der fertigen Schneefrau.
    for (let i = 0; i < 50 * 60; i++) s.update(1 / 60);
    s.draw();

    const left = Math.min(builder.siteX, builder.womanX) - 250;
    return {
      ok: true,
      x: left,
      y: s.groundTop(builder.siteX) - 280,
      w: Math.abs(builder.womanX - builder.siteX) + 500,
      h: 360,
      snowmanX: builder.siteX,
      womanX: builder.womanX,
      sequenceT: builder.sequenceT,
      adults: builder.adults.map((a) => Math.round(a.x)),
    };
  })()`);
  console.log('Schneefrau-Bau:', coupleBuild);
  if (coupleBuild && coupleBuild.ok) {
    await captureCrop(
      cdp,
      '26-schneefrau-bau.png',
      [coupleBuild.x, coupleBuild.y, coupleBuild.w, coupleBuild.h],
      1.6
    );

    // ... danach tanzen Schneemann und Schneefrau miteinander.
    const coupleDance = await cdp.eval(`(() => {
      const s = window.__schneeScene;
      const builder = s.actors.find(
        (a) => a.constructor.name === 'SnowmanBuilder'
      );
      if (!builder) return { ok: false };

      for (let i = 0; i < 14 * 60; i++) s.update(1 / 60);
      s.draw();

      const left = Math.min(builder.siteX, builder.womanX) - 230;
      return {
        ok: true,
        x: left,
        y: s.groundTop(builder.siteX) - 290,
        w: Math.abs(builder.womanX - builder.siteX) + 460,
        h: 370,
        sequenceT: builder.sequenceT,
        dancing: !!builder.dancePose(),
        adultsOffscreen: builder.adults.every(
          (a) => a.x < 0 || a.x > s.W
        ),
      };
    })()`);
    console.log('Schneemann-Tanz:', coupleDance);
    if (coupleDance && coupleDance.ok) {
      await captureCrop(
        cdp,
        '27-schneemann-tanz.png',
        [coupleDance.x, coupleDance.y, coupleDance.w, coupleDance.h],
        1.6
      );
    }
  }

  // Der Pflug raeumt in seinem freien Zeitfenster die ganze Schneedecke
  // und die Haufen vom Fensterschnee weg.
  const plowClear = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { Plow } = await import('schnee://app/js/actors/plow.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.surfaces.piles.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      plow: false,
      wind: false,
    };

    // Gleichmaessige Schneedecke und ein paar Fensterhaufen auf der Bahn.
    s.ground.h.fill(24);
    s.surfaces.addPile(Math.round(s.W * 0.36), 20);
    s.surfaces.addPile(Math.round(s.W * 0.47), 20);
    s.surfaces.addPile(Math.round(s.W * 0.58), 20);

    const plow = new Plow(s, 1);
    plow.x = Math.round(s.W * 0.30);
    for (let i = 0; i < 0.5 * 60; i++) plow.update(1 / 60, i / 60);
    s.actors.push(plow);
    s.draw();

    return {
      ok: true,
      x: plow.x - 250,
      y: s.H - 210,
      w: 680,
      h: 200,
      plowX: plow.x,
      pilesLeft: s.surfaces.piles.length,
      snowLeft: Math.max(...s.ground.h),
    };
  })()`);
  console.log('Pflug raeumt Haufen:', plowClear);
  if (plowClear && plowClear.ok) {
    await captureCrop(
      cdp,
      '28-pflug-raeumt-haufen.png',
      [plowClear.x, plowClear.y, plowClear.w, plowClear.h],
      1.9
    );
  }

  // Groessenvergleich: Kind und Erwachsener stehen nebeneinander.
  const sizeCompare = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { drawKid } = await import('schnee://app/js/actors/kid-figure.js');
    const { drawAdult } = await import('schnee://app/js/actors/snowman.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.surfaces.piles.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      plow: false,
      wind: false,
    };
    s.draw();

    const y = s.groundTop(s.W / 2);
    const kid = {
      dir: 1,
      phase: 0,
      color: '#2a7f8f',
      hat: '#17515c',
      scarf: '#f2f6fa',
      walk: false,
    };
    const adult = {
      dir: 1,
      phase: 0,
      color: '#34507b',
      hat: '#1d2b45',
      scarf: '#e0b64e',
      walk: false,
    };

    // Als kleine Akteure in die Szene haengen, damit die laufende
    // Zeichenschleife sie nicht sofort wieder uebermalt.
    s.actors.push(
      {
        layer: 'ground',
        dead: false,
        update() {},
        draw(ctx) {
          drawKid(
            ctx,
            s.W / 2 - 70,
            s.groundTop(s.W / 2 - 70),
            kid,
            { push: 0, cheer: 0 },
            1
          );
        },
      },
      {
        layer: 'ground',
        dead: false,
        update() {},
        draw(ctx) {
          drawAdult(
            ctx,
            s.W / 2 + 70,
            s.groundTop(s.W / 2 + 70),
            adult,
            { push: 0, cheer: 0 },
            1.25
          );
        },
      }
    );
    s.draw();

    return {
      ok: true,
      x: s.W / 2 - 200,
      y: y - 150,
      w: 400,
      h: 175,
    };
  })()`);
  console.log('Groessenvergleich:', sizeCompare);
  if (sizeCompare && sizeCompare.ok) {
    await captureCrop(
      cdp,
      '29-groesse-kind-erwachsener.png',
      [sizeCompare.x, sizeCompare.y, sizeCompare.w, sizeCompare.h],
      2.4
    );
  }

  // Tannenbaum: Kinder und Erwachsene schmuecken gemeinsam ...
  const treeDecorate = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { ChristmasTree } = await import('schnee://app/js/actors/tree.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.surfaces.piles.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      tree: false,
      plow: false,
      wind: false,
    };

    const tree = new ChristmasTree(s);
    s.actors.push(tree);

    // Kugeln, Baender und Lichterkette sind fast vollstaendig angebracht.
    for (let i = 0; i < 26.5 * 60; i++) s.update(1 / 60);
    s.draw();

    const baseY = s.groundTop(tree.treeX);
    return {
      ok: true,
      x: tree.treeX - 230,
      y: baseY - 250,
      w: 440,
      h: 310,
      treeX: tree.treeX,
      treeGrow: tree.treeGrow,
      ornaments: tree.ornamentsRevealed,
      star: tree.starOnTop,
      gifts: tree.giftsPlaced,
      kids: tree.kids.map((k) => Math.round(k.x)),
      adults: tree.adults.map((a) => Math.round(a.x)),
    };
  })()`);
  console.log('Tannenbaum schmuecken:', treeDecorate);
  if (treeDecorate && treeDecorate.ok) {
    await captureCrop(
      cdp,
      '30-tannenbaum-schmuecken.png',
      [
        treeDecorate.x,
        treeDecorate.y,
        treeDecorate.w,
        treeDecorate.h,
      ],
      1.9
    );

    // ... danach spielen die Kinder, die Erwachsenen legen Geschenke ab.
    const treeGifts = await cdp.eval(`(() => {
      const s = window.__schneeScene;
      const tree = s.actors.find(
        (a) => a.constructor.name === 'ChristmasTree'
      );
      if (!tree) return { ok: false };

      const remaining = Math.max(0, 45 - tree.t);
      for (let i = 0; i < remaining * 60; i++) s.update(1 / 60);
      s.draw();

      const baseY = s.groundTop(tree.treeX);
      return {
        ok: true,
        x: tree.treeX - 270,
        y: baseY - 260,
        w: 500,
        h: 320,
        ornaments: tree.ornamentsRevealed,
        star: tree.starOnTop,
        gifts: tree.giftsPlaced,
        playing: tree.kidsPlaying,
        adults: tree.adults.map((a) => Math.round(a.x)),
      };
    })()`);
    console.log('Tannenbaum mit Geschenken:', treeGifts);
    if (treeGifts && treeGifts.ok) {
      await captureCrop(
        cdp,
        '31-tannenbaum-geschenke.png',
        [treeGifts.x, treeGifts.y, treeGifts.w, treeGifts.h],
        1.8
      );
    }
  }

  // Yeti mit Lichterkette mitten in der Tier-Schleife.
  const yetiPreview = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { Yeti } = await import('schnee://app/js/actors/animals.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.surfaces.piles.length = 0;
    s.surfaces.footprints.length = 0;
    s.surfaces.windows.clear();
    s.surfaces.windowRects.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      tree: false,
      plow: false,
      wind: false,
    };

    const yeti = new Yeti(s, true);
    yeti.x = Math.round(s.W * 0.34);
    yeti.speed = 120;
    yeti.showed = true; // automatische Pause ueberspringen
    s.actors.push(yeti);

    // Ein Stueck laufen, damit grosse Fussspuren im Schnee liegen.
    for (let i = 0; i < 2 * 60; i++) s.update(1 / 60);

    // Dann stehen bleiben und die Lichterkette praesentieren.
    yeti.showTimer = 3;
    for (let i = 0; i < 0.7 * 60; i++) s.update(1 / 60);
    s.draw();

    return {
      ok: true,
      x: yeti.x - 300,
      y: s.groundTop(yeti.x) - 200,
      w: 480,
      h: 245,
      lights: yeti.lights.length,
      showing: yeti.showTimer > 0,
      footprints: s.surfaces.footprints.filter((f) => f.kind === 'yeti')
        .length,
    };
  })()`);
  console.log('Yeti mit Lichterkette:', yetiPreview);
  if (yetiPreview && yetiPreview.ok) {
    await captureCrop(
      cdp,
      '32-yeti-lichterkette.png',
      [yetiPreview.x, yetiPreview.y, yetiPreview.w, yetiPreview.h],
      2.1
    );
  }

  // Schneeeule sitzt auf einer offenen Fensterkante.
  const owlPerchPreview = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { SnowOwl } = await import('schnee://app/js/actors/owl.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.surfaces.piles.length = 0;
    s.surfaces.footprints.length = 0;
    s.surfaces.windows.clear();
    s.surfaces.windowRects.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      tree: false,
      plow: false,
      wind: false,
    };

    s.setWindows({
      sw: s.W,
      sh: s.H,
      active: 701,
      wins: [
        {
          id: 701,
          x: Math.round(s.W * 0.18),
          y: Math.round(s.H * 0.3),
          w: Math.round(s.W * 0.64),
          h: Math.round(s.H * 0.4),
        },
      ],
    });
    const surf = s.surfaces.windows.get(701);
    if (surf) surf.h.fill(7);

    const owl = new SnowOwl(s);
    s.actors.push(owl);
    for (let i = 0; i < 20 * 60 && owl.state !== 'perch'; i++) s.update(1 / 60);
    for (let i = 0; i < 1.2 * 60; i++) s.update(1 / 60);
    s.draw();

    return {
      ok: true,
      x: owl.x - 165,
      y: owl.y - 125,
      w: 330,
      h: 220,
      state: owl.state,
      perch: Math.round(owl.perchTimer * 10) / 10,
      surfaceY: surf ? Math.round(surf.y) : null,
    };
  })()`);
  console.log('Schneeeule auf Fensterkante:', owlPerchPreview);
  if (owlPerchPreview && owlPerchPreview.ok) {
    await captureCrop(
      cdp,
      '33-schneeeule-fenster.png',
      [
        owlPerchPreview.x,
        owlPerchPreview.y,
        owlPerchPreview.w,
        owlPerchPreview.h,
      ],
      2.2
    );
  }

  // Ohne Fenster dreht die Eule Schleifen ueber dem Desktop.
  const owlLoopPreview = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { SnowOwl } = await import('schnee://app/js/actors/owl.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.surfaces.piles.length = 0;
    s.surfaces.footprints.length = 0;
    s.surfaces.windows.clear();
    s.surfaces.windowRects.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      tree: false,
      plow: false,
      wind: false,
    };

    const owl = new SnowOwl(s);
    s.actors.push(owl);
    for (
      let i = 0;
      i < 30 * 60 &&
      !(owl.state === 'loops' && owl.loopTravel > Math.PI * 2 * 1.25);
      i++
    ) {
      s.update(1 / 60);
    }
    s.draw();

    return {
      ok: true,
      x: owl.x - 210,
      y: owl.y - 150,
      w: 420,
      h: 300,
      state: owl.state,
      target: owl.loopTarget,
      loops: Math.round((owl.loopTravel / (Math.PI * 2)) * 100) / 100,
    };
  })()`);
  console.log('Schneeeule in Schleifen:', owlLoopPreview);
  if (owlLoopPreview && owlLoopPreview.ok) {
    await captureCrop(
      cdp,
      '34-schneeeule-schleife.png',
      [
        owlLoopPreview.x,
        owlLoopPreview.y,
        owlLoopPreview.w,
        owlLoopPreview.h,
      ],
      1.9
    );
  }

  // Eisbaeren-Familie: Mutter mit zwei Jungen.
  const bearPreview = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { PolarBearFamily } = await import('schnee://app/js/actors/polarbears.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.surfaces.piles.length = 0;
    s.surfaces.footprints.length = 0;
    s.surfaces.windows.clear();
    s.surfaces.windowRects.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      tree: false,
      plow: false,
      wind: false,
    };

    const family = new PolarBearFamily(s, true);
    family.x = Math.round(s.W * 0.38);
    family.speed = 52;
    s.actors.push(family);
    for (let i = 0; i < 2.2 * 60; i++) s.update(1 / 60);

    // Ein Junge huepft fuer das Bild, die Familie steht fuer den Schnappschuss.
    family.speed = 0;
    family.cubs[1].lift = 6;
    s.draw();

    return {
      ok: true,
      x: family.x - 280,
      y: s.groundTop(family.x) - 160,
      w: 560,
      h: 205,
      cubs: family.cubs.map((c) => c.sex),
      footprints: s.surfaces.footprints.filter(
        (f) => f.kind === 'bear' || f.kind === 'bearcub'
      ).length,
    };
  })()`);
  console.log('Eisbaeren-Familie:', bearPreview);
  if (bearPreview && bearPreview.ok) {
    await captureCrop(
      cdp,
      '35-eisbaeren-familie.png',
      [bearPreview.x, bearPreview.y, bearPreview.w, bearPreview.h],
      2.1
    );
  }

  // Pinguine watscheln ueber die Kante eines inaktiven Fensters.
  const penguinPreview = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { PenguinWalk } = await import('schnee://app/js/actors/penguin.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.surfaces.piles.length = 0;
    s.surfaces.footprints.length = 0;
    s.surfaces.windows.clear();
    s.surfaces.windowRects.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      tree: false,
      plow: false,
      wind: false,
    };

    const win = {
      id: 801,
      x: Math.round(s.W * 0.14),
      y: Math.round(s.H * 0.28),
      w: Math.round(s.W * 0.68),
      h: Math.round(s.H * 0.3),
    };
    s.setWindows({ sw: s.W, sh: s.H, wins: [win] });
    const surf = s.surfaces.windows.get(801);
    const walk = new PenguinWalk(s, surf, 3);
    s.actors.push(walk);
    for (let i = 0; i < 4 * 60; i++) s.update(1 / 60);
    s.draw();

    const first = walk.penguins[0];
    return {
      ok: true,
      x: first.x - 170,
      y: surf.y - 95,
      w: 430,
      h: 260,
      state: first.state,
      count: walk.penguins.length,
      surfaceX: Math.round(surf.x0),
      surfaceY: Math.round(surf.y),
    };
  })()`);
  console.log('Pinguine auf dem Fenster:', penguinPreview);
  if (penguinPreview && penguinPreview.ok) {
    await captureCrop(
      cdp,
      '36-pinguine-fenster.png',
      [
        penguinPreview.x,
        penguinPreview.y,
        penguinPreview.w,
        penguinPreview.h,
      ],
      2.2
    );
  }

  // Wird das Fenster aktiviert, stieben die Pinguine auseinander.
  const penguinFleePreview = await cdp.eval(`(async () => {
    const s = window.__schneeScene;
    const { PenguinWalk } = await import('schnee://app/js/actors/penguin.js');

    s.actors.length = 0;
    s.powder.length = 0;
    s.ice.length = 0;
    s.surfaces.piles.length = 0;
    s.surfaces.footprints.length = 0;
    s.surfaces.windows.clear();
    s.surfaces.windowRects.length = 0;
    s.director.effects = {
      animals: false,
      santa: false,
      snowman: false,
      tree: false,
      plow: false,
      wind: false,
    };

    const win = {
      id: 802,
      x: Math.round(s.W * 0.16),
      y: Math.round(s.H * 0.26),
      w: Math.round(s.W * 0.62),
      h: Math.round(s.H * 0.3),
    };
    s.setWindows({ sw: s.W, sh: s.H, wins: [win] });
    const surf = s.surfaces.windows.get(802);
    const walk = new PenguinWalk(s, surf, 3);
    s.actors.push(walk);
    for (let i = 0; i < 4 * 60; i++) s.update(1 / 60);

    // Fenster aktivieren: die Gruppe flieht in alle Richtungen.
    s.setWindows({ sw: s.W, sh: s.H, active: 802, wins: [win] });
    for (let i = 0; i < 0.45 * 60; i++) s.update(1 / 60);
    s.draw();

    const cx = walk.penguins.reduce((sum, p) => sum + p.x, 0) / walk.penguins.length;
    return {
      ok: true,
      x: cx - 250,
      y: surf.y - 130,
      w: 520,
      h: 330,
      escaped: walk.escaped,
      states: walk.penguins.map((p) => p.state),
    };
  })()`);
  console.log('Pinguine fliehen:', penguinFleePreview);
  if (penguinFleePreview && penguinFleePreview.ok) {
    await captureCrop(
      cdp,
      '37-pinguine-flucht.png',
      [
        penguinFleePreview.x,
        penguinFleePreview.y,
        penguinFleePreview.w,
        penguinFleePreview.h,
      ],
      2.0
    );
  }

  // FehlerKonsole einsammeln
  const errors = cdp.events
    .filter((e) => e.method === 'Runtime.exceptionThrown' || e.method === 'Runtime.consoleAPICalled')
    .map((e) => JSON.stringify(e.params).slice(0, 300));
  if (errors.length) {
    console.log('Renderer-Meldungen:');
    for (const e of errors) console.log('  ' + e);
  } else {
    console.log('Keine Renderer-Ausnahmen.');
  }

  cdp.ws.close();
  console.log('Fertig.');
  shutdown(0);
}

main().catch((err) => {
  console.error('Vorschau fehlgeschlagen:', err.message);
  if (output.trim()) console.error(output.slice(-3000));
  shutdown(1);
});
