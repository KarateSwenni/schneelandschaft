import { clamp, easeOutCubic, lerp, mulberry32, rand, TAU } from './utils.js';
import { sparkle } from './draw.js';

const CELL = 4;

// Ab dieser Hoehe (entspricht gut 3 mm) rieselt es an den Fensterseiten.
const TRICKLE_HEIGHT = 3.2;

// 1 mm entspricht rund 1,07 px (3 mm = 3,2 px). Eiszapfen brechen bei 30 mm
// und sind damit rund 50 % groesser als die frueheren 20-mm-Zapfen.
const MM = 1.07;
const ICICLE_MAX_LEN = 30 * MM;

// So lange leuchtet die Girlande, wenn ein Fenster komplett vereist ist.
const GARLAND_TIME = 5;

/**
 * Eine "Kante", auf der Schnee liegen bleibt:
 * der untere Bildschirmrand (Taskleiste) oder die Oberkante eines Fensters.
 *
 * Die Schneehoehe wird als Hoehenfeld gespeichert. Einfache Regeln sorgen
 * fuer physikalisches Verhalten: Lawinenwinkel, Verdichten, Verwehen.
 */
export class SnowSurface {
  constructor({ id, x0, x1, y, bottom, maxHeight, kind }) {
    this.id = id;
    this.kind = kind;
    this.maxHeight = maxHeight;
    this.cell = CELL;
    this.alive = true;
    this.sparkleSeed = rand(0, 1000);
    this.slipTimer = rand(1.5, 4);
    this.bottom = bottom !== undefined ? bottom : null;
    this.icicles = [];
    this.iceTimer = rand(0.6, 2.4);

    // Inaktive Fenster vereisen: Eisblumen auf der Flaeche, Zapfen unten.
    this.inactive = true;
    this.frost = 0;
    this.frostRate = rand(1 / 115, 1 / 75);
    this.frostSeed = Math.floor(rand(0, 1e9));
    this.frostClusters = null;
    this.garland = 0;

    this.setBounds(x0, x1, y, false);
  }

  setBounds(x0, x1, y, keepSnow = true) {
    const old = keepSnow ? this.h : null;
    const oldX0 = this.x0;
    const oldCell = this.cell;

    this.x0 = x0;
    this.x1 = x1;
    this.y = y;
    this.n = Math.max(2, Math.ceil((x1 - x0) / this.cell));
    this.h = new Float32Array(this.n);

    if (old) {
      // Alten Schnee proportional auf die neue Breite uebertragen.
      for (let i = 0; i < this.n; i++) {
        const worldX = x0 + (i + 0.5) * this.cell;
        const oldIndex = Math.floor((worldX - oldX0) / oldCell);
        if (oldIndex >= 0 && oldIndex < old.length) this.h[i] = old[oldIndex];
      }
    }
  }

  get width() {
    return this.x1 - this.x0;
  }

  heightAt(x) {
    const f = (x - this.x0) / this.cell - 0.5;
    if (f <= 0) return this.h[0];
    if (f >= this.n - 1) return this.h[this.n - 1];
    const i = Math.floor(f);
    const t = f - i;
    return this.h[i] * (1 - t) + this.h[i + 1] * t;
  }

  topAt(x) {
    return this.y - this.heightAt(x);
  }

  /** Schnee ablagern. Die Menge nimmt ab, je voller die Kante ist. */
  deposit(x, amount) {
    if (amount <= 0) return;
    const f = (x - this.x0) / this.cell;
    const center = Math.floor(f);
    for (let k = -2; k <= 2; k++) {
      const i = center + k;
      if (i < 0 || i >= this.n) continue;
      const d = (i + 0.5 - f) / 1.4;
      const weight = Math.exp(-d * d);
      const room = 1 - this.h[i] / this.maxHeight;
      if (room > 0) this.h[i] += amount * weight * room;
    }
  }

  /** Kleine Mulde (Fussspur, Radspur). */
  dent(x, amount, radius = 6) {
    const f = (x - this.x0) / this.cell;
    const center = Math.floor(f);
    const cells = Math.max(1, Math.round(radius / this.cell));
    for (let k = -cells; k <= cells; k++) {
      const i = center + k;
      if (i < 0 || i >= this.n) continue;
      const d = Math.abs(i + 0.5 - f) / cells;
      if (d > 1) continue;
      this.h[i] = Math.max(0, this.h[i] - amount * (1 - d * d));
    }
  }

  /** Schnee wegschaufeln. Gibt die entfernte Menge zurueck. */
  carve(x, halfWidth, maxDepth = 500) {
    const i0 = clamp(Math.floor((x - halfWidth - this.x0) / this.cell), 0, this.n - 1);
    const i1 = clamp(Math.ceil((x + halfWidth - this.x0) / this.cell), 0, this.n - 1);
    let removed = 0;
    for (let i = i0; i <= i1; i++) {
      const cx = this.x0 + (i + 0.5) * this.cell;
      const t = 1 - Math.min(1, Math.abs(cx - x) / halfWidth);
      const amount = Math.min(this.h[i], maxDepth * t);
      this.h[i] -= amount;
      removed += amount;
    }
    return removed;
  }

  /** Gleichmaessiger Neuschnee von oben. */
  accumulate(dt, time, rate) {
    if (rate <= 0) return;
    for (let i = 0; i < this.n; i++) {
      const x = this.x0 + (i + 0.5) * this.cell;
      const pattern =
        0.55 +
        0.45 *
          Math.sin(x * 0.0037 + time * 0.05) *
          Math.sin(x * 0.0121 - time * 0.031 + 1.3);
      const room = 1 - this.h[i] / this.maxHeight;
      if (room > 0) this.h[i] += rate * pattern * room * dt;
    }
  }

  /** Setzen, Verwehen und Lawinenwinkel. */
  relax(dt, wind) {
    const settle = this.kind === 'ground' ? 0.004 : 0.02;
    const decay = 1 - settle * dt;
    for (let i = 0; i < this.n; i++) this.h[i] *= decay;

    // Wind schiebt die oberste Schicht zur Seite -> Verwehungen.
    if (Math.abs(wind) > 35) {
      const direction = wind > 0 ? 1 : -1;
      const strength = Math.min(1, (Math.abs(wind) - 35) / 150);
      const k = strength * dt * 0.9;
      if (direction > 0) {
        for (let i = this.n - 2; i >= 0; i--) {
          const m = this.h[i] * k;
          this.h[i] -= m;
          this.h[i + 1] += m;
        }
      } else {
        for (let i = 1; i < this.n; i++) {
          const m = this.h[i] * k;
          this.h[i] -= m;
          this.h[i - 1] += m;
        }
      }
    }

    // Steilere Haufen rutschen ab.
    const slope = 6;
    const flow = Math.min(1, dt * 22) * 0.28;
    for (let i = 0; i < this.n - 1; i++) {
      const diff = this.h[i] - this.h[i + 1];
      if (diff > slope) {
        const m = (diff - slope) * flow;
        this.h[i] -= m;
        this.h[i + 1] += m;
      } else if (diff < -slope) {
        const m = (-diff - slope) * flow;
        this.h[i + 1] -= m;
        this.h[i] += m;
      }
    }
  }

  maxHeightValue() {
    let max = 0;
    for (let i = 0; i < this.n; i++) if (this.h[i] > max) max = this.h[i];
    return max;
  }

  /**
   * Zu viel Schnee an den sichtbaren Enden einer Fensterkante rutscht ab.
   * Die Flocken werden nach aussen versetzt erzeugt, damit sie wirklich
   * am Fenster vorbeifallen und nicht auf derselben Kante landen.
   * Gibt die abgerutschten Flocken zurueck (oder null).
   */
  shedEdges(dt, viewWidth) {
    if (this.kind !== 'window' || this.n < 4) return null;

    this.slipTimer -= dt;
    if (this.slipTimer > 0) return null;

    const level = this.maxHeight * 0.7;
    const saturated = this.maxHeightValue() > this.maxHeight * 0.84;

    // Bei fast vollem Rand bricht gelegentlich ein Stueck an beliebiger
    // Stelle ab. Die Flocken starten knapp unter der Kante, damit sie
    // wirklich vor dem Fenster herunterfallen.
    if (saturated && Math.random() < 0.5) {
      let peak = 0;
      for (let i = 1; i < this.n; i++) if (this.h[i] > this.h[peak]) peak = i;
      if (this.h[peak] > level) {
        const drop = rand(1.2, 3.0);
        for (let k = -1; k <= 1; k++) {
          const j = clamp(peak + k, 0, this.n - 1);
          this.h[j] = Math.max(0, this.h[j] - drop * (k === 0 ? 1 : 0.6));
        }
        const bx = this.x0 + (peak + 0.5) * this.cell;
        const flakes = [];
        const count = 2 + Math.floor(rand(0, 3));
        for (let k = 0; k < count; k++) {
          flakes.push({
            x: bx + rand(-4, 4),
            y: this.y - 2 + rand(0, 2),
            r: rand(1.4, 3.0),
          });
        }
        this.slipTimer = rand(3, 7);
        return flakes;
      }
    }

    const atScreenLeft = this.x0 <= 1;
    const atScreenRight = viewWidth !== undefined && this.x1 >= viewWidth - 1;

    const leftH = Math.max(this.h[0], this.h[1]);
    const rightH = Math.max(this.h[this.n - 1], this.h[this.n - 2]);

    let side = -1;
    if (!atScreenLeft && !atScreenRight) side = leftH >= rightH ? 0 : 1;
    else if (!atScreenLeft) side = 0;
    else if (!atScreenRight) side = 1;

    if (side < 0) {
      this.slipTimer = 2;
      return null;
    }

    const edgeH = side === 0 ? leftH : rightH;
    if (edgeH <= TRICKLE_HEIGHT) {
      this.slipTimer = 1.2;
      return null;
    }

    // Schon bei wenig Schnee rieselt es kraeftig an der Fensterseite herunter.
    // Erst wenn der Rand fast voll ist, bricht zusaetzlich ein groesseres
    // Stueck ab.
    const heavy = edgeH > level;
    const drop = heavy ? Math.min(edgeH - level + 2.2, 8) : rand(0.25, 0.6);
    for (let k = 0; k < 10; k++) {
      const i = side === 0 ? k : this.n - 1 - k;
      const falloff = heavy ? Math.max(0.12, 1 - k * 0.1) : Math.max(0.2, 1 - k * 0.085);
      this.h[i] = Math.max(0, this.h[i] - drop * falloff);
    }

    const dir = side === 0 ? -1 : 1;
    const edgeX = side === 0 ? this.x0 : this.x1;
    const flakes = [];
    const count = heavy ? 8 + Math.floor(rand(0, 5)) : 4 + Math.floor(rand(0, 3));
    for (let k = 0; k < count; k++) {
      flakes.push({
        x: edgeX + dir * rand(1, heavy ? 12 : 9),
        y: this.y - rand(0.5, Math.max(3, edgeH * (heavy ? 1 : 0.95))),
        r: rand(1.3, heavy ? 3.6 : 3.0),
      });
    }

    // Kurzer Takt: so entsteht ein dichter, sichtbarer Schneeschleier.
    this.slipTimer = heavy ? rand(0.18, 0.4) : rand(0.12, 0.3);
    return flakes;
  }

  /** Lose Flocken, wenn die Kante verschwindet oder sich bewegt. */
  release() {
    const flakes = [];
    const step = Math.max(1, Math.floor(this.n / 26));
    for (let i = 0; i < this.n; i += step) {
      const h = this.h[i];
      if (h < 1.2) continue;
      flakes.push({
        x: this.x0 + (i + 0.5) * this.cell,
        y: this.y - h,
        r: Math.min(3.4, 1.1 + h * 0.05),
      });
    }
    this.h.fill(0);
    return flakes;
  }

  /**
   * Eisblumen auf der Fensterflaeche wachsen langsam, solange das Fenster
   * inaktiv ist. Ist die Flaeche komplett vereist, leuchtet fuer ein paar
   * Sekunden eine Girlande; danach beginnt das Einfrieren von vorn.
   * Wird das Fenster aktiv, schmilzt das Eis augenblicklich.
   */
  updateFrost(dt) {
    if (this.kind !== 'window') return;

    if (!this.inactive) {
      this.frost = 0;
      this.garland = 0;
      return;
    }

    if (this.garland > 0) {
      this.garland -= dt;
      if (this.garland <= 0) {
        this.garland = 0;
        this.frost = 0;
      }
      return;
    }

    this.frost = Math.min(1, this.frost + this.frostRate * dt);
    if (this.frost >= 1) {
      this.frost = 1;
      this.garland = GARLAND_TIME;
    }
  }

  /**
   * Eiszapfen an der Fensterunterkante wachsen langsam.
   * Nur inaktive Fenster, deren Unterkante auf dem Bildschirm liegt,
   * bekommen Zapfen. Bei 30 mm Laenge brechen sie ab und wachsen neu.
   * Gibt die Bruchstuecke zurueck, die dabei herunterfallen.
   */
  updateIcicles(dt, viewWidth, viewHeight) {
    const shards = [];
    if (this.kind !== 'window' || this.n < 4) return shards;
    if (!this.inactive) return shards;
    if (this.bottom == null || this.bottom < 4 || this.bottom > viewHeight - 6) return shards;

    const maxCount = Math.min(90, Math.max(24, Math.floor(this.width / 11)));

    for (let i = this.icicles.length - 1; i >= 0; i--) {
      const ic = this.icicles[i];
      if (ic.len < ic.max) ic.len = Math.min(ic.max, ic.len + ic.grow * dt);

      // 30 mm erreicht: der Zapfen bricht ab, ein neuer kann wachsen.
      if (ic.len >= ICICLE_MAX_LEN) {
        shards.push(...this.icicleShards(ic));
        this.icicles.splice(i, 1);
      }
    }

    this.iceTimer -= dt;
    if (this.icicles.length >= maxCount) {
      this.iceTimer = Math.max(this.iceTimer, 1.2);
      return shards;
    }
    if (this.iceTimer > 0) return shards;

    // Naechste freie Stelle: die groesste Luecke zwischen den Zapfen fuellen,
    // damit sie dicht und gleichmaessig am unteren Rahmen sitzen.
    let off = -1;
    const offsets = this.icicles.map((ic) => ic.off).sort((a, b) => a - b);
    let prev = 0;
    let gapStart = 0;
    let gapSize = 0;
    for (const existing of offsets) {
      const gap = existing - prev;
      if (gap > gapSize) {
        gapSize = gap;
        gapStart = prev;
      }
      prev = existing;
    }
    const tailGap = this.width - prev;
    if (tailGap > gapSize) {
      gapSize = tailGap;
      gapStart = prev;
    }

    if (gapSize < 4.2) {
      this.iceTimer = rand(0.5, 1.2);
      return shards;
    }

    off = clamp(gapStart + gapSize * rand(0.35, 0.65), 5, this.width - 5);

    const max = ICICLE_MAX_LEN;
    this.icicles.push({
      off,
      len: rand(0.2, 0.6),
      max,
      // 50 % breitere Zapfen: wirken groesser und sitzen dichter beieinander.
      w: (rand(1.5, 2.2) + max * 0.07) * 1.5,
      // Ein Zapfen braucht 45 bis 100 Sekunden bis 30 mm.
      grow: max / rand(45, 100),
      bend: rand(-2.2, 2.2),
      phase: rand(0, TAU),
    });

    this.iceTimer = rand(0.35, 1.1);
    return shards;
  }

  /** Bruchstuecke fuer einen einzelnen Eiszapfen. */
  icicleShards(ic) {
    if (this.bottom == null) return [];
    const shards = [];
    const x = this.x0 + ic.off;
    const pieces = Math.max(1, Math.round(ic.len / 16));
    for (let k = 0; k < pieces; k++) {
      const t = (k + 0.5) / pieces;
      shards.push({
        x: x + rand(-1, 1),
        y: this.bottom + ic.len * t,
        len: Math.max(4, (ic.len / pieces) * rand(0.72, 1.12)),
        w: Math.max(1, ic.w * rand(0.5, 0.9)),
        vx: rand(-16, 16),
        vy: rand(-10, 22),
        rot: rand(-0.5, 0.5),
        spin: rand(-5, 5),
        life: 0,
        maxLife: rand(2.2, 4.2),
      });
    }
    return shards;
  }

  /**
   * Eiszapfen abbrechen, wenn das Fenster bewegt oder aktiviert wird.
   * Gibt die Bruchstuecke zurueck, damit sie herunterfallen koennen.
   */
  breakIcicles() {
    if (!this.icicles.length || this.bottom == null) return [];
    const shards = [];
    for (const ic of this.icicles) shards.push(...this.icicleShards(ic));
    this.icicles.length = 0;
    this.iceTimer = rand(3, 9);
    return shards;
  }

  drawIcicles(ctx, time, viewHeight) {
    if (this.kind !== 'window' || !this.icicles.length) return;
    if (this.bottom == null || this.bottom > viewHeight - 2) return;

    const baseY = this.bottom;
    for (const ic of this.icicles) {
      if (ic.len < 0.7) continue;

      const x = this.x0 + ic.off;
      const halfW = ic.w * Math.min(1, 0.45 + ic.len / 8);
      const sway = Math.sin(time * 0.5 + ic.phase) * 0.35;
      const tipX = x + ic.bend + sway;
      const tipY = baseY + ic.len;

      // Kleiner Ansatz am Fensterrahmen.
      ctx.fillStyle = 'rgba(222,241,253,0.9)';
      ctx.beginPath();
      ctx.ellipse(x, baseY + 0.6, halfW * 1.15, 1.4, 0, 0, TAU);
      ctx.fill();

      // Tropfenfoermiger Koerper: oben breit, unten spitz zulaufend.
      ctx.beginPath();
      ctx.moveTo(x - halfW, baseY + 1.2);
      ctx.quadraticCurveTo(
        x - halfW * 0.72,
        baseY + ic.len * 0.55,
        tipX - 0.55,
        tipY - 1.2
      );
      ctx.quadraticCurveTo(tipX, tipY + 0.6, tipX + 0.55, tipY - 1.2);
      ctx.quadraticCurveTo(
        x + halfW * 0.72,
        baseY + ic.len * 0.55,
        x + halfW,
        baseY + 1.2
      );
      ctx.closePath();

      const grad = ctx.createLinearGradient(x, baseY, x, tipY);
      grad.addColorStop(0, 'rgba(225,244,255,0.92)');
      grad.addColorStop(0.35, 'rgba(184,221,244,0.72)');
      grad.addColorStop(0.78, 'rgba(214,239,253,0.42)');
      grad.addColorStop(1, 'rgba(255,255,255,0.18)');
      ctx.fillStyle = grad;
      ctx.fill();

      // Schmaler Glanzstreifen auf der linken Seite.
      ctx.beginPath();
      ctx.moveTo(x - halfW * 0.32, baseY + 2);
      ctx.quadraticCurveTo(
        x - halfW * 0.2,
        baseY + ic.len * 0.52,
        tipX - 0.25,
        tipY - 2
      );
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = Math.max(0.5, halfW * 0.26);
      ctx.stroke();
    }
  }

  /** Eisfarne einmalig aus dem Fenster-Seed erzeugen. */
  ensureFrostClusters() {
    if (this.frostClusters) return;

    const w = Math.max(40, this.width);
    const h = Math.max(40, (this.bottom ?? this.y + 320) - this.y);
    const diag = Math.hypot(w, h);
    // Nochmals halbe Dichte gegenueber der vorherigen Stufe: nur noch wenige,
    // grosse Farnwedel, die locker aus der linken unteren Ecke nach oben und
    // in die Breite wachsen.
    const count = Math.round(clamp((w + h) / 128, 7, 20));
    const rnd = mulberry32(this.frostSeed);
    const list = [];

    for (let i = 0; i < count; i++) {
      // Ursprung: kleine Flaeche direkt in der linken unteren Ecke.
      const u = rnd() * 0.16;
      const v = 1 - rnd() * 0.14;

      // Richtung: Faecher von senkrecht nach oben bis waagerecht nach rechts,
      // mit etwas Spiel nach unten/links.
      const angle = -Math.PI / 2 + (rnd() * 1.06 - 0.03) * (Math.PI / 2);
      const ix = Math.cos(angle);
      const iy = Math.sin(angle);

      list.push({
        u,
        v,
        ix,
        iy,
        // Bis etwa zur Diagonale, damit die Wedel die ganze Scheibe erreichen.
        maxReach: diag * (0.34 + rnd() * 0.78),
        // Staerkere Kruemmung laesst die Ranke organisch statt gerade wachsen.
        curve: (rnd() - 0.5) * 1.4,
        wobble: 0.4 + rnd() * 0.9,
        size: 10 + rnd() * 20,
        // Fast alle beginnen sofort und wachsen dann mit der Vereisung.
        threshold: 0.01 + rnd() * 0.14,
        // Die meisten Ranken gabeln sich unterwegs und wachsen in die Breite.
        branches: rnd() < 0.75 ? 1 + Math.floor(rnd() * 2) : 0,
        seed: Math.floor(rnd() * 1e6),
      });
    }

    list.sort((a, b) => a.threshold - b.threshold);
    this.frostClusters = list;
  }

  /** Eisblumen auf der gesamten Fensterflaeche zeichnen. */
  drawFrost(ctx, time, viewWidth, viewHeight) {
    if (this.kind !== 'window' || this.frost <= 0.002) return;
    if (this.bottom == null) return;

    const x0 = Math.max(0, this.x0 + 1);
    const x1 = Math.min(viewWidth, this.x1 - 1);
    const y0 = Math.max(0, this.y + 1);
    const y1 = Math.min(viewHeight, this.bottom - 1);
    const w = x1 - x0;
    const h = y1 - y0;
    if (w < 4 || h < 4) return;

    this.ensureFrostClusters();

    // Eis bleibt immer innerhalb der Fensterscheibe.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, w, h);
    ctx.clip();

    // Milchig blauer Grundschleier, der mit der Vereisung zunimmt.
    const wash = this.frost * 0.3;
    if (wash > 0.005) {
      const grad = ctx.createLinearGradient(x0, y0, x0, y1);
      grad.addColorStop(0, `rgba(214,238,255,${wash})`);
      grad.addColorStop(0.45, `rgba(226,242,255,${wash * 0.85})`);
      grad.addColorStop(1, `rgba(204,230,250,${wash * 1.05})`);
      ctx.fillStyle = grad;
      ctx.fillRect(x0, y0, w, h);
    }

    // Reif kriecht zuerst als weicher Saum von den Fensterraendern herein.
    const band = Math.min(Math.min(w, h) * 0.5, 8 + 120 * this.frost);
    this.drawFrostBands(ctx, x0, y0, w, h, band);

    // Eisfarne wachsen direkt vom Rahmen ueber die Scheibe.
    for (const c of this.frostClusters) {
      if (this.frost <= c.threshold) continue;
      const grow = clamp(
        (this.frost - c.threshold) / (0.94 - c.threshold),
        0,
        1
      );
      this.drawFrostRay(ctx, x0, y0, w, h, c, grow, time);
    }

    // Feiner Reifrand, der mit der Zeit dicker wird.
    const rim = Math.min(1, this.frost * 1.3);
    ctx.strokeStyle = `rgba(225,244,255,${0.25 + rim * 0.45})`;
    ctx.lineWidth = 1 + rim * 3;
    ctx.strokeRect(x0 + 1.5, y0 + 1.5, w - 3, h - 3);

    ctx.restore();
  }

  /** Weicher Reif entlang der vier Fensterraender. */
  drawFrostBands(ctx, x0, y0, w, h, band) {
    if (band < 1) return;
    const a = this.frost;

    const make = (x1, y1, x2, y2) => {
      const g = ctx.createLinearGradient(x1, y1, x2, y2);
      g.addColorStop(0, `rgba(236,248,255,${0.4 * a})`);
      g.addColorStop(0.55, `rgba(226,243,255,${0.16 * a})`);
      g.addColorStop(1, 'rgba(226,243,255,0)');
      return g;
    };

    const bw = Math.min(band, h * 0.5);
    const bh = Math.min(band, w * 0.5);

    ctx.fillStyle = make(0, y0, 0, y0 + bw);
    ctx.fillRect(x0, y0, w, bw);

    ctx.fillStyle = make(0, y0 + h, 0, y0 + h - bw);
    ctx.fillRect(x0, y0 + h - bw, w, bw);

    ctx.fillStyle = make(x0, 0, x0 + band, 0);
    ctx.fillRect(x0, y0, bh, h);

    ctx.fillStyle = make(x0 + w, 0, x0 + w - band, 0);
    ctx.fillRect(x0 + w - bh, y0, bh, h);
  }

  /**
   * Eisfarn vom Fensterrand nach innen zeichnen – breite, federartige Plume
   * mit geschwungener Mittelranke und dichten, feinen Widerhaken (wie echte
   * Fensterblumen).
   */
  drawFrostRay(ctx, x0, y0, w, h, ray, grow, time) {
    if (grow <= 0.015) return;

    // Der Wedel entspringt direkt am Fensterrand (hier: linke untere Ecke).
    const ax = x0 + ray.u * w;
    const ay = y0 + ray.v * h;
    const reach = ray.maxReach * Math.pow(grow, 1.26);
    if (reach < 6) return;

    const g = clamp(grow, 0, 1);
    const maxReach = Math.max(1, ray.maxReach);
    const wobble = ray.wobble ?? 0.6;
    const baseAngle = Math.atan2(ray.iy, ray.ix);
    const curv = (ray.curve ?? 0) * 0.0042; // Kruemmung in rad pro Pixel
    const stepPx = 9;

    // Ortsfester Pseudo-Zufall pro Index: die Wedel bleiben beim Wachsen ruhig.
    const hash = (n) => {
      const v = Math.sin(ray.seed * 0.017 + n * 12.9898) * 43758.5453;
      return v - Math.floor(v);
    };

    // Ranke als gefuehrte Kurve: Startpunkt, Richtung, Laenge, Kruemmung.
    // Die Form haengt nur von der zurueckgelegten Strecke ab, sodass beim
    // Wachsen bereits gezeichnete Abschnitte stabil bleiben.
    const buildSpine = (sx, sy, angle, length, curveK, seedOff) => {
      const n = Math.max(3, Math.round(length / stepPx));
      const pts = [];
      let x = sx;
      let y = sy;
      let a = angle;
      for (let i = 0; i <= n; i++) {
        pts.push([x, y]);
        const d = i * stepPx;
        const k = curveK + Math.sin(d * 0.03 + seedOff) * wobble * 0.0011;
        a += k * stepPx;
        x += Math.cos(a) * stepPx;
        y += Math.sin(a) * stepPx;
      }
      return pts;
    };

    // Ranke samt feinen, federartigen Widerhaken an den Pfad anhaengen.
    const addRachis = (pts, seedOff, widthScale) => {
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);

      for (let i = 1; i < pts.length - 1; i++) {
        const t = i / (pts.length - 1);
        const [px, py] = pts[i];
        const [qx, qy] = pts[i - 1];
        const rxp = pts[i + 1][0];
        const ryp = pts[i + 1][1];

        let ux = rxp - qx;
        let uy = ryp - qy;
        const dl = Math.hypot(ux, uy) || 1;
        ux /= dl;
        uy /= dl;
        const perpx = -uy;
        const perpy = ux;

        // Breite steigt zur Mitte an und laeuft zur Spitze hin aus.
        const profile = Math.sin(Math.min(1, t) * Math.PI * 0.92) * 0.6 + 0.4;
        const baseLen = ray.size * 1.5 * profile * g * widthScale;

        for (const side of [-1, 1]) {
          const hs = hash(i * 5 + seedOff + (side > 0 ? 1 : 0));
          const len = baseLen * (0.6 + hs * 0.66);
          if (len < 1.2) continue;

          const lean = 0.24 + hash(i * 13 + seedOff + side) * 0.5;
          let vx = perpx * side + ux * lean;
          let vy = perpy * side + uy * lean;
          const vl = Math.hypot(vx, vy) || 1;
          vx /= vl;
          vy /= vl;

          const bow = (hash(i * 17 + seedOff + side) - 0.5) * 0.35;
          const ex = px + vx * len;
          const ey = py + vy * len;

          ctx.moveTo(px, py);
          ctx.quadraticCurveTo(
            px + vx * len * 0.55 + perpx * side * len * bow + ux * len * 0.06,
            py + vy * len * 0.55 + perpy * side * len * bow + uy * len * 0.06,
            ex,
            ey
          );

          // Feine Verzweigungen machen den Flaum dicht und federartig.
          if (len > 9) {
            const subN = len > 22 ? 2 : 1;
            for (let k = 1; k <= subN; k++) {
              const st = 0.4 + (k / (subN + 1)) * 0.5;
              const bx = px + (ex - px) * st;
              const by = py + (ey - py) * st;
              const sl =
                len *
                (0.32 - k * 0.06) *
                (0.8 + hash(i * 11 + k + seedOff + side) * 0.4);
              ctx.moveTo(bx, by);
              ctx.lineTo(
                bx + vx * sl * 0.7 + perpx * side * sl * 0.6,
                by + vy * sl * 0.7 + perpy * side * sl * 0.6
              );
            }
          }
        }
      }
    };

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const mainPts = buildSpine(ax, ay, baseAngle, reach, curv, ray.seed * 0.002);

    // Ein einziger Pfad aus Hauptranke, Abzweigungen und Widerhaken. Er wird
    // mehrfach gestrichen: Schatten, Reifglanz und helle Eiskante.
    ctx.beginPath();
    addRachis(mainPts, 0, 1);

    // Abzweigungen: die Ranke gabelt sich und waechst in die Breite weiter.
    const branchCount = Math.min(ray.branches ?? 1, 2);
    for (let b = 0; b < branchCount; b++) {
      const frac = 0.26 + b * 0.32 + hash(b * 7 + 3) * 0.12;
      const dist = Math.max(stepPx * 2, frac * maxReach);
      if (reach < dist + stepPx * 2) continue;

      const idx = Math.min(mainPts.length - 1, Math.round(dist / stepPx));
      const [bx, by] = mainPts[idx];
      const [bx0, by0] = mainPts[Math.max(0, idx - 2)];
      const mainAngle =
        Math.hypot(bx - bx0, by - by0) > 0.01
          ? Math.atan2(by - by0, bx - bx0)
          : baseAngle;

      const side = hash(b * 13 + 5) > 0.5 ? 1 : -1;
      const spread = 0.38 + hash(b * 17 + 9) * 0.55;
      const branchAngle = mainAngle + side * spread;
      const branchLen = Math.max(
        stepPx * 3,
        (reach - dist) * (0.55 + hash(b * 19 + 2) * 0.55)
      );

      const bPts = buildSpine(
        bx,
        by,
        branchAngle,
        branchLen,
        curv * (0.55 + hash(b * 23 + 1) * 0.9) + side * 0.0012,
        ray.seed * 0.002 + b * 3.1
      );
      addRachis(bPts, 40 + b * 31, 0.82);
    }

    const shimmer = 0.9 + 0.1 * Math.sin(time * 1.3 + ray.seed * 0.001);
    const alpha = (0.12 + 0.5 * g) * shimmer;

    // Blaeulicher Schatten gibt dem Eis Relief.
    if (g > 0.35) {
      ctx.save();
      ctx.translate(0.8, 1.1);
      ctx.strokeStyle = `rgba(120,152,182,${alpha * 0.3})`;
      ctx.lineWidth = 1.5 + 1.3 * g;
      ctx.stroke();
      ctx.restore();
    }

    // Weicher Reifglanz.
    ctx.strokeStyle = `rgba(214,238,255,${alpha * 0.5})`;
    ctx.lineWidth = 1.8 + 1.8 * g;
    ctx.stroke();

    // Helle, feine Eiskante.
    ctx.strokeStyle = `rgba(248,252,255,${alpha})`;
    ctx.lineWidth = 0.7 + 0.6 * g;
    ctx.stroke();

    // Am Ende der Hauptranke sitzt eine kleine Eisblume.
    const tip = mainPts[mainPts.length - 1];
    if (reach > 6) {
      drawFrostFlower(
        ctx,
        tip[0],
        tip[1],
        ray.size * (0.3 + 0.7 * g),
        baseAngle + (ray.curve ?? 0) * 0.5,
        ray.seed,
        alpha * 0.9,
        time
      );
    }
  }

  /** Weihnachtsgirlande um ein komplett vereistes Fenster. */
  drawGarland(ctx, time, viewWidth, viewHeight) {
    if (this.kind !== 'window' || this.garland <= 0) return;

    const x0 = Math.max(0, this.x0);
    const x1 = Math.min(viewWidth, this.x1);
    const y0 = Math.max(0, this.y + 1);
    const y1 = Math.min(viewHeight, (this.bottom ?? this.y + 260) - 1);
    if (x1 - x0 < 10 || y1 - y0 < 10) return;

    // Weich ein- und ausblenden.
    const fade =
      Math.min(1, (GARLAND_TIME - this.garland) / 0.35 + 0.15) *
      Math.min(1, this.garland / 0.5 + 0.15);
    const colors = ['#ff4d4d', '#ffd34d', '#4dff88', '#54b8ff', '#ff7ad9'];
    const t = time * 5.6;

    const side = (ax, ay, bx, by, offset) => {
      const len = Math.hypot(bx - ax, by - ay);
      const n = Math.max(2, Math.round(len / 42));

      // Kabel
      ctx.strokeStyle = `rgba(42,62,52,${0.55 * fade})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      for (let i = 1; i <= n; i++) {
        const p = i / n;
        ctx.lineTo(lerp(ax, bx, p), lerp(ay, by, p));
      }
      ctx.stroke();

      // Grosse Gluehbirnen, die deutlich im Wechsel blinken.
      for (let i = 0; i <= n; i++) {
        const p = i / n;
        const x = lerp(ax, bx, p);
        const y = lerp(ay, by, p);
        const col = colors[(i + offset) % colors.length];
        const pulse = 0.5 + 0.5 * Math.sin(t + i * 1.45 + offset * 2.3);
        const blink = clamp((pulse - 0.38) / 0.42, 0, 1);

        ctx.globalAlpha = fade * (0.16 + blink * 0.7);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(x, y, 12, 0, TAU);
        ctx.fill();

        ctx.globalAlpha = fade * (0.35 + blink * 0.65);
        ctx.beginPath();
        ctx.arc(x, y, 4.4, 0, TAU);
        ctx.fill();

        // Kleiner weisser Glanzpunkt.
        if (blink > 0.3) {
          ctx.globalAlpha = fade * blink * 0.8;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(x - 1.4, y - 1.5, 1.4, 0, TAU);
          ctx.fill();
        }
      }
    };

    side(x0 + 5, y0 + 4, x1 - 5, y0 + 4, 0);
    side(x1 - 4, y0 + 10, x1 - 4, y1 - 10, 2);
    side(x1 - 5, y1 - 5, x0 + 5, y1 - 5, 4);
    side(x0 + 4, y1 - 10, x0 + 4, y0 + 10, 1);

    ctx.globalAlpha = 1;
  }

  draw(ctx, time) {
    const n = this.n;
    if (n < 2) return;
    const maxH = this.maxHeightValue();
    if (maxH < 0.3) return;

    const baseY = this.y;
    const x0 = this.x0;
    const x1 = this.x1;
    const cell = this.cell;

    // Auf Fensterkanten laufen die Enden als runde Halbkreise nach unten
    // aus, wie eine Schneewehe, die seitlich ueber die Kante haengt.
    const roundedEnds = this.kind === 'window' && n >= 8;
    const last = n - 1;

    ctx.beginPath();
    if (roundedEnds) {
      const iL = 1;
      const iR = n - 2;
      const xL = x0 + (iL + 0.5) * cell;
      const xR = x0 + (iR + 0.5) * cell;
      const ryL = (this.h[iL] + 5) / 2;
      const ryR = (this.h[iR] + 5) / 2;
      const rxL = Math.min(8, Math.max(3, ryL * 0.9));
      const rxR = Math.min(8, Math.max(3, ryR * 0.9));

      // Linkes Ende: vom unteren Rand den Bogen hoch zur Schneeoberflaeche.
      ctx.moveTo(xL, baseY + 5);
      ctx.ellipse(xL, baseY + 5 - ryL, rxL, ryL, 0, Math.PI / 2, -Math.PI / 2, false);

      for (let i = iL + 1; i < iR; i++) {
        const px = x0 + (i + 0.5) * cell;
        const py = baseY - this.h[i];
        const mx = px + cell * 0.5;
        const my = baseY - (this.h[i] + this.h[i + 1]) * 0.5;
        ctx.quadraticCurveTo(px, py, mx, my);
      }
      ctx.lineTo(xR, baseY - this.h[iR]);

      // Rechtes Ende: vom oberen Rand den Bogen hinunter zum unteren Rand.
      ctx.ellipse(xR, baseY + 5 - ryR, rxR, ryR, 0, -Math.PI / 2, Math.PI / 2, false);
    } else {
      ctx.moveTo(x0, baseY + 5);
      ctx.lineTo(x0 + cell * 0.5, baseY - this.h[0]);

      for (let i = 1; i < n - 1; i++) {
        const px = x0 + (i + 0.5) * cell;
        const py = baseY - this.h[i];
        const mx = px + cell * 0.5;
        const my = baseY - (this.h[i] + this.h[i + 1]) * 0.5;
        ctx.quadraticCurveTo(px, py, mx, my);
      }
      ctx.lineTo(x0 + (n - 0.5) * cell, baseY - this.h[last]);
      ctx.lineTo(x1, baseY + 5);
    }
    ctx.closePath();

    const gradient = ctx.createLinearGradient(0, baseY - maxH, 0, baseY);
    gradient.addColorStop(0, 'rgba(255,255,255,0.97)');
    gradient.addColorStop(0.55, 'rgba(248,252,255,0.95)');
    gradient.addColorStop(1, 'rgba(221,236,249,0.93)');
    ctx.fillStyle = gradient;
    ctx.fill();

    // Weicher Schatten auf dem Untergrund unter der Schneekante.
    ctx.beginPath();
    ctx.moveTo(x0, baseY + 3);
    ctx.lineTo(x1, baseY + 3);
    ctx.strokeStyle = 'rgba(132,164,198,0.28)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Glanzkante oben (bei runden Enden erst hinter dem Bogen beginnen).
    const shineStart = roundedEnds ? 1 : 0;
    const shineStop = roundedEnds ? n - 3 : n - 2;
    ctx.beginPath();
    ctx.moveTo(x0 + (shineStart + 0.5) * cell, baseY - this.h[shineStart]);
    for (let i = shineStart + 1; i < shineStop; i++) {
      const px = x0 + (i + 0.5) * cell;
      const py = baseY - this.h[i];
      const mx = px + cell * 0.5;
      const my = baseY - (this.h[i] + this.h[i + 1]) * 0.5;
      ctx.quadraticCurveTo(px, py, mx, my);
    }
    ctx.lineTo(x0 + (shineStop + 0.5) * cell, baseY - this.h[shineStop]);
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Funkeln auf der Schneedecke.
    const count = Math.min(7, Math.floor(this.width / 220));
    for (let k = 0; k < count; k++) {
      const seed = this.sparkleSeed + k * 37.1;
      const x = x0 + ((Math.sin(seed) * 0.5 + 0.5) * this.width);
      const h = this.heightAt(x);
      if (h < 5) continue;
      const twinkle = 0.5 + 0.5 * Math.sin(time * 1.6 + seed);
      sparkle(ctx, x, baseY - h + 2.5, 1.6 + twinkle * 2.2, 0.25 + twinkle * 0.5);
    }
  }
}

/**
 * Verwaltet Boden- und Fensterkanten, Fensterbewegungen und Fussspuren.
 */
export class SurfaceManager {
  constructor(scene) {
    this.scene = scene;
    this.width = 0;
    this.height = 0;
    this.ground = null;
    this.windows = new Map();
    this.windowRects = [];
    this.footprints = [];
    this.piles = [];
    this.activeWindowId = 0;
    this.lastWindowUpdate = 0;
  }

  reset(width, height) {
    this.width = width;
    this.height = height;
    this.windows.clear();
    this.windowRects.length = 0;
    this.footprints.length = 0;
    this.piles.length = 0;
    this.ground = new SnowSurface({
      id: 'ground',
      x0: 0,
      x1: width,
      y: height + 1,
      maxHeight: 56,
      kind: 'ground',
    });
  }

  setWindows(payload, viewWidth) {
    if (!this.ground || !payload || !payload.sw) return;
    const scale = viewWidth / payload.sw;
    const candidates = [];

    // Das Fenster im Vordergrund ist aktiv. Alle anderen sind inaktiv und
    // vereisen langsam. Fehlt die Angabe, gilt kein Fenster als aktiv.
    this.activeWindowId = payload.active != null ? Number(payload.active) : 0;

    // EnumWindows liefert die Fenster von vorne nach hinten. Der Index ist
    // damit die Z-Reihenfolge: kleiner = weiter vorne.
    this.windowRects = [];
    for (let z = 0; z < payload.wins.length; z++) {
      const w = payload.wins[z];
      const x0 = w.x * scale;
      const x1 = (w.x + w.w) * scale;
      const y = w.y * scale;
      const bottom = (w.y + w.h) * scale;

      // Volle Fensterflaeche fuer die Verdeckung durch Fenster davor merken.
      if (x1 > 0 && x0 < viewWidth && bottom > 0 && y < this.height) {
        this.windowRects.push({ z, x0, x1, y0: y, y1: bottom });
      }

      if (y < 1 || y > this.height - 70) continue;
      if (x1 < 0 || x0 > viewWidth) continue;

      const cx0 = Math.max(0, x0);
      const cx1 = Math.min(viewWidth, x1);
      if (cx1 - cx0 < 150) continue;

      candidates.push({
        id: w.id,
        x0: cx0,
        x1: cx1,
        y,
        bottom,
        z,
      });
    }

    // Doppelte Kanten (z. B. Fenster exakt uebereinander) zusammenfassen.
    candidates.sort((a, b) => a.y - b.y);
    const accepted = [];
    for (const c of candidates) {
      let duplicate = false;
      for (const a of accepted) {
        if (Math.abs(a.y - c.y) > 4) continue;
        const overlap = Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0);
        const minWidth = Math.min(a.x1 - a.x0, c.x1 - c.x0);
        if (overlap > minWidth * 0.6) {
          duplicate = true;
          break;
        }
      }
      if (!duplicate) accepted.push(c);
    }

    const alive = new Set();

    for (const c of accepted) {
      alive.add(c.id);
      const isActive = Number(c.id) === this.activeWindowId;
      let surface = this.windows.get(c.id);

      if (!surface) {
        surface = new SnowSurface({
          id: c.id,
          x0: c.x0,
          x1: c.x1,
          y: c.y,
          bottom: c.bottom,
          maxHeight: 20,
          kind: 'window',
        });
        surface.z = c.z;
        surface.inactive = !isActive;
        this.windows.set(c.id, surface);
        continue;
      }

      const moved =
        Math.abs(surface.y - c.y) > 1.5 ||
        Math.abs(surface.x0 - c.x0) > 2 ||
        Math.abs(surface.x1 - c.x1) > 2 ||
        (surface.bottom != null && Math.abs(surface.bottom - c.bottom) > 1.5);

      if (moved) {
        // Eiszapfen brechen ab, sobald das Fenster bewegt oder veraendert wird.
        this.dropIcicles(surface);
        this.dropSnow(surface);
        surface.setBounds(c.x0, c.x1, c.y, false);
      }
      surface.bottom = c.bottom;
      surface.z = c.z;

      // Wird ein inaktives Fenster wieder aktiv, schmilzt das Eis sofort
      // und die Eiszapfen brechen ab.
      const wasInactive = surface.inactive;
      surface.inactive = !isActive;
      if (wasInactive && isActive) {
        surface.frost = 0;
        surface.garland = 0;
        this.dropIcicles(surface);
      }
    }

    for (const [id, surface] of this.windows) {
      if (alive.has(id)) continue;
      this.dropIcicles(surface);
      this.dropSnow(surface);
      surface.alive = false;
      this.windows.delete(id);
      for (let i = this.footprints.length - 1; i >= 0; i--) {
        if (this.footprints[i].surface === surface) this.footprints.splice(i, 1);
      }
    }
  }

  dropSnow(surface) {
    const flakes = surface.release();
    for (const f of flakes) {
      this.scene.snow.spawnAt(f.x, f.y, f.r);
    }
  }

  dropIcicles(surface) {
    const shards = surface.breakIcicles();
    for (const shard of shards) this.scene.addIceShard(shard);
  }

  /**
   * Schnee, der von einem Fenster faellt, bildet am Boden kleine Haufen.
   * Haufen in der Naehe werden zusammengefasst und wachsen langsam.
   */
  addPile(x, amount, radius = 2) {
    if (!this.ground || amount <= 0) return;
    if (x < 0 || x > this.width) return;

    let pile = null;
    let bestDist = Infinity;
    for (const p of this.piles) {
      const d = Math.abs(p.x - x);
      if (d < 18 && d < bestDist) {
        bestDist = d;
        pile = p;
      }
    }

    if (!pile) {
      if (this.piles.length >= 70) return;
      pile = {
        x,
        h: 0,
        r: 7,
        seed: rand(0, 1000),
        grow: rand(0.85, 1.15),
      };
      this.piles.push(pile);
    }

    pile.h = Math.min(17, pile.h + amount * pile.grow);
    pile.r = Math.min(30, 7 + pile.h * 1.35);
  }

  /** Hoehe des Haufens an dieser Stelle (0 ausserhalb aller Haufen). */
  pileHeightAt(x) {
    let best = 0;
    for (const p of this.piles) {
      const dx = Math.abs(x - p.x);
      if (dx > p.r) continue;
      const t = dx / p.r;
      const h = p.h * (1 - t * t);
      if (h > best) best = h;
    }
    return best;
  }

  /**
   * Der Pflug schiebt auch die Haufen vom Fensterschnee weg. Sobald das
   * Raeumschild einen Haufen beruehrt, wird er von der Mitte nach aussen
   * abgetragen und verschwindet schliesslich ganz.
   * Gibt die vollstaendig entfernten Haufen zurueck (fuer Schneegischt).
   */
  plowPiles(x, halfWidth) {
    const removed = [];
    for (let i = this.piles.length - 1; i >= 0; i--) {
      const p = this.piles[i];
      const reach = halfWidth + p.r;
      const dist = Math.abs(p.x - x);
      if (dist > reach) continue;

      // Je naeher das Schild der Haufenmitte kommt, desto mehr Schnee
      // traegt es ab. Bei direktem Kontakt ist der Haufen komplett weg.
      const t = 1 - dist / reach;
      p.h -= (p.h + 2) * (0.18 + t * 0.82);
      if (p.h <= 0.35) {
        removed.push(p);
        this.piles.splice(i, 1);
      }
    }
    return removed;
  }

  /** Haufen zeichnen, nachdem die Grundschneedecke gezeichnet wurde. */
  drawPiles(ctx, time) {
    if (!this.piles.length || !this.ground) return;

    const ground = this.ground;
    for (const p of this.piles) {
      if (p.h < 0.35) continue;
      const baseY = ground.y - ground.heightAt(p.x) + 1.5;
      const h = p.h;
      const r = p.r;

      const grad = ctx.createLinearGradient(0, baseY - h, 0, baseY + 2);
      grad.addColorStop(0, 'rgba(255,255,255,0.98)');
      grad.addColorStop(0.6, 'rgba(247,252,255,0.97)');
      grad.addColorStop(1, 'rgba(220,236,250,0.95)');

      ctx.beginPath();
      ctx.moveTo(p.x - r, baseY + 2);
      ctx.quadraticCurveTo(p.x - r * 0.5, baseY - h * 1.06, p.x, baseY - h);
      ctx.quadraticCurveTo(p.x + r * 0.5, baseY - h * 1.06, p.x + r, baseY + 2);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // Weiche Kante zum Untergrund.
      ctx.strokeStyle = 'rgba(150,182,212,0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Kleiner Glanz auf dem Haufen.
      if (p.h > 4) {
        const tw = 0.5 + 0.5 * Math.sin(time * 1.7 + p.seed);
        sparkle(ctx, p.x - r * 0.25, baseY - h * 0.72, 1.4 + tw * 1.6, 0.2 + tw * 0.4);
      }
    }
  }

  allSurfaces() {
    const list = [this.ground];
    for (const surface of this.windows.values()) list.push(surface);
    return list;
  }

  /** Hoechste Kante, die unterhalb von fromY beginnt. */
  surfaceAt(x, fromY) {
    let best = null;
    let bestTop = Infinity;

    const check = (surface) => {
      if (x < surface.x0 || x > surface.x1) return;
      const top = surface.y - surface.heightAt(x);
      if (top >= fromY - 1 && top < bestTop) {
        bestTop = top;
        best = surface;
      }
    };

    check(this.ground);
    for (const surface of this.windows.values()) check(surface);
    return best;
  }

  update(dt, time, wind) {
    const rate = this.scene.snow ? this.scene.snow.rate : 1;
    this.ground.accumulate(dt, time, rate);
    for (const surface of this.windows.values()) surface.accumulate(dt, time, rate * 0.8);

    this.ground.relax(dt, wind);
    for (const surface of this.windows.values()) {
      surface.relax(dt, wind);
      surface.updateFrost(dt);

      // Bei 20 mm brechen die Zapfen ab und fallen als Splitter herunter.
      const icicleShards = surface.updateIcicles(dt, this.width, this.height);
      for (const shard of icicleShards) this.scene.addIceShard(shard);

      // Zu viel Schnee an den Fensterenden abrutschen und fallen lassen.
      const shed = surface.shedEdges(dt, this.width);
      if (shed) {
        for (const f of shed) this.scene.snow.spawnAt(f.x, f.y, f.r, { pile: true });

        // Kleiner Schneestaub, damit das Abrutschen sichtbar wird.
        const p = shed[0];
        this.scene.addPowder(
          p.x,
          p.y + 2,
          rand(-8, 8),
          rand(8, 30),
          rand(0.9, 1.9),
          rand(0.4, 0.8)
        );
      }
    }

    for (let i = this.footprints.length - 1; i >= 0; i--) {
      const f = this.footprints[i];
      f.age += dt;
      if (f.age > f.ttl || !f.surface.alive) this.footprints.splice(i, 1);
    }
  }

  addFootprint(surface, x, angle, size, kind) {
    if (!surface || !surface.alive) return;
    surface.dent(x, kind === 'tread' ? 1.0 : 1.2, size * 3.5);
    this.footprints.push({
      surface,
      x,
      angle: angle + rand(-0.16, 0.16),
      dy: rand(-0.7, 0.9),
      size,
      kind,
      h0: surface.heightAt(x),
      age: 0,
      ttl: kind === 'tread' ? 70 : 45,
    });
    if (this.footprints.length > 650) this.footprints.splice(0, 120);
  }

  /** Fenster, die dieses Fenster verdecken (alle, die weiter vorne liegen). */
  blockersFor(surface) {
    const z = surface.z == null ? Infinity : surface.z;
    const top = surface.y - surface.maxHeight - 10;
    const bottom = (surface.bottom ?? surface.y + 120) + 40;
    const left = surface.x0 - 10;
    const right = surface.x1 + 10;

    const list = [];
    for (const r of this.windowRects) {
      if (r.z >= z) continue; // nur Fenster in der Z-Reihenfolge davor
      if (r.x1 <= left || r.x0 >= right) continue;
      if (r.y1 <= top || r.y0 >= bottom) continue;
      list.push(r);
    }
    return mergeRects(list);
  }

  /** Bereich der Fenster davor aussparen (evenodd-Loecher). */
  clipRectOut(ctx, x0, x1, y0, y1, blockers) {
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    for (const b of blockers) {
      const bx0 = Math.max(x0, b.x0);
      const bx1 = Math.min(x1, b.x1);
      const by0 = Math.max(y0, b.y0);
      const by1 = Math.min(y1, b.y1);
      if (bx1 - bx0 < 0.5 || by1 - by0 < 0.5) continue;
      ctx.rect(bx0, by0, bx1 - bx0, by1 - by0);
    }
    // evenodd schneidet die Fensterflaechen als Loecher aus.
    ctx.clip('evenodd');
  }

  drawWindow(ctx, surface, time) {
    surface.drawFrost(ctx, time, this.width, this.height);
    surface.draw(ctx, time);
    surface.drawIcicles(ctx, time, this.height);
    surface.drawGarland(ctx, time, this.width, this.height);
  }

  draw(ctx, time) {
    this.ground.draw(ctx, time);
    this.drawPiles(ctx, time);

    // Von hinten nach vorne zeichnen; Eis und Schnee hinterer Fenster werden
    // von den Fenstern davor verdeckt.
    const surfaces = [...this.windows.values()].sort(
      (a, b) => (b.z ?? 0) - (a.z ?? 0)
    );
    for (const surface of surfaces) {
      if (!surface.alive) continue;
      const blockers = this.blockersFor(surface);
      if (!blockers.length) {
        this.drawWindow(ctx, surface, time);
        continue;
      }

      const x0 = Math.max(0, surface.x0 - 12);
      const x1 = Math.min(this.width, surface.x1 + 12);
      const y0 = Math.max(0, surface.y - surface.maxHeight - 12);
      const y1 = Math.min(
        this.height,
        (surface.bottom ?? surface.y + 120) + 80
      );

      ctx.save();
      this.clipRectOut(ctx, x0, x1, y0, y1, blockers);
      this.drawWindow(ctx, surface, time);
      ctx.restore();
    }
  }

  drawFootprints(ctx) {
    for (const f of this.footprints) {
      const surface = f.surface;
      if (!surface.alive) continue;

      const height = surface.heightAt(f.x);
      if (height - f.h0 > 4.5) continue; // von neuem Schnee begraben

      const fadeIn = Math.min(1, f.age / 0.35);
      const fadeOut = Math.min(1, (f.ttl - f.age) / 10);
      const alpha = 0.45 * fadeIn * Math.max(0, fadeOut);
      if (alpha <= 0.01) continue;

      const s = f.size;
      const y =
        surface.y - height + (f.kind === 'tread' ? 2 : s * 6) + (f.dy || 0);

      ctx.save();
      ctx.translate(f.x, y);
      ctx.rotate(f.angle);

      if (f.kind === 'paw') {
        ctx.fillStyle = `rgba(100,134,172,${alpha})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.4 * s, 2.5 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        for (let i = 0; i < 3; i++) {
          const a = -Math.PI / 2 + (i - 1) * 0.55;
          ctx.beginPath();
          ctx.ellipse(
            Math.cos(a) * 4.2 * s,
            Math.sin(a) * 4.2 * s,
            1.25 * s,
            1.25 * s,
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      } else if (f.kind === 'rabbit') {
        ctx.fillStyle = `rgba(100,134,172,${alpha})`;
        ctx.beginPath();
        ctx.ellipse(-3.2 * s, 0, 1.7 * s, 5.4 * s, -0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(3.2 * s, 0.6 * s, 1.7 * s, 5.4 * s, 0.18, 0, Math.PI * 2);
        ctx.fill();
      } else if (f.kind === 'hoof') {
        // Gespaltene Rentierhufe: zwei schmale, leicht gespreizte Abdruecke.
        ctx.fillStyle = `rgba(100,134,172,${alpha})`;
        ctx.beginPath();
        ctx.ellipse(-1.7 * s, 0, 1.5 * s, 3.3 * s, 0.08, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(1.7 * s, 0, 1.5 * s, 3.3 * s, -0.08, 0, Math.PI * 2);
        ctx.fill();
      } else if (f.kind === 'yeti') {
        // Grosse, breite Yeti-Fussspur mit drei Zehen.
        ctx.fillStyle = `rgba(96,130,168,${alpha})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, 6.2 * s, 4.1 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.ellipse(
            (i - 1) * 4.2 * s,
            -4.2 * s,
            1.8 * s,
            1.6 * s,
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      } else if (f.kind === 'bear' || f.kind === 'bearcub') {
        // Runde Eisbaeren-Pfote mit vier Zehen.
        const big = f.kind === 'bear';
        const padX = (big ? 4.6 : 4.2) * s;
        const padY = (big ? 3.6 : 3.3) * s;
        const toe = (big ? 1.7 : 1.5) * s;
        const toeDist = (big ? 2.9 : 2.6) * s;
        ctx.fillStyle = `rgba(96,130,168,${alpha})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, padX, padY, 0, 0, Math.PI * 2);
        ctx.fill();
        for (let i = 0; i < 4; i++) {
          const a = -Math.PI * 0.78 + i * 0.52;
          ctx.beginPath();
          ctx.ellipse(
            Math.cos(a) * toeDist,
            Math.sin(a) * toeDist,
            toe,
            toe * 0.85,
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      } else if (f.kind === 'boot') {
        ctx.fillStyle = `rgba(100,134,172,${alpha})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.1 * s, 5.2 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(0, -5.6 * s, 2.5 * s, 2.1 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Radspur
        ctx.fillStyle = `rgba(110,142,178,${alpha * 0.8})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, 5.5 * s, 1.5 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }
}

/**
 * Fasst ueberlappende Rechtecke zu disjunkten Flaechen zusammen, damit sie
 * sich beim Ausstanzen (evenodd) nicht gegenseitig wieder auffuellen.
 */
function mergeRects(rects) {
  const out = [];
  for (const r of rects) {
    let cur = { ...r };
    let merged = true;
    while (merged) {
      merged = false;
      for (let i = out.length - 1; i >= 0; i--) {
        const o = out[i];
        if (cur.x0 <= o.x1 && cur.x1 >= o.x0 && cur.y0 <= o.y1 && cur.y1 >= o.y0) {
          cur = {
            z: Math.min(cur.z, o.z),
            x0: Math.min(cur.x0, o.x0),
            x1: Math.max(cur.x1, o.x1),
            y0: Math.min(cur.y0, o.y0),
            y1: Math.max(cur.y1, o.y1),
          };
          out.splice(i, 1);
          merged = true;
        }
      }
    }
    out.push(cur);
  }
  return out;
}

/** Eine einzelne federartige Eisblume. */
function drawFrostFlower(ctx, cx, cy, size, angle, seed, alpha, time) {
  if (alpha <= 0.01 || size < 0.8) return;

  const rnd = mulberry32(seed);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const shimmer = 0.84 + 0.16 * Math.sin(time * 1.1 + seed * 0.001);
  const a = Math.max(0, Math.min(1, alpha * shimmer));
  ctx.strokeStyle = `rgba(208,236,255,${a})`;
  ctx.lineWidth = Math.max(0.55, size * 0.045);

  // Hauptblatt
  ctx.beginPath();
  ctx.moveTo(-size * 0.12, 0);
  ctx.quadraticCurveTo(size * 0.42, -size * 0.07, size, 0);
  ctx.stroke();

  // Seitentriebe mit kleinen Eiskristallen.
  const pairs = 4 + Math.floor(rnd() * 2);
  for (let i = 1; i <= pairs; i++) {
    const t = i / (pairs + 1);
    const bx = size * (t * 1.02 - 0.06);
    const len = size * (0.32 + rnd() * 0.16) * (1 - t * 0.5);

    for (const side of [-1, 1]) {
      const tx = bx + len * 0.52;
      const ty = side * len;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.quadraticCurveTo(bx + len * 0.28, side * len * 0.34, tx, ty);
      ctx.stroke();

      if (i < pairs) {
        ctx.beginPath();
        ctx.moveTo(bx + len * 0.24, side * len * 0.3);
        ctx.lineTo(bx + len * 0.08, side * len * 0.62);
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}
