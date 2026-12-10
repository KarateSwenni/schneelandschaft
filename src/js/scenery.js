import { makeFrostLayer } from './sprites.js';
import { clamp, lerp, mulberry32, smoothstep, TAU } from './utils.js';

// Ein kompletter Tag-/Nachtzyklus dauert zehn Minuten. Tag und Nacht sind
// jeweils exakt die Haelfte davon (fuenf Minuten). Der Zyklus startet
// mitten in der Nacht, damit die vorhandene Winterstimmung erhalten bleibt.
const CYCLE_SECONDS = 600;
const CYCLE_START_PHASE = 0.75;
const TWILIGHT = 0.16;
const CLOUD_SEED = 8127;

/**
 * Himmel und Atmosphaere: Tag-/Nachtzyklus mit Sonne, Mond und Sternen,
 * ziehende Wolken am oberen Bildrand, Bodendunst und Frost in den Ecken.
 * Alles bleibt bewusst dezent, damit die Fenster darunter lesbar bleiben.
 */
export class Scenery {
  constructor() {
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.frost = null;
    this.stars = [];
    this.moon = { x: 0, y: 0, r: 26 };
    this.sun = { x: 0, y: 0, r: 28 };
    this.clouds = [];
    this.intensity = 1;
    this.time = 0;
    this.cycleSeconds = CYCLE_SECONDS;
    this.enabled = {
      sun: true,
      moon: true,
      stars: true,
      clouds: true,
      frost: true,
      haze: true,
    };
  }

  resize(width, height, dpr) {
    this.width = width;
    this.height = height;
    this.dpr = dpr;

    const random = mulberry32(4711);
    this.stars = [];
    const starCount = Math.round((width * height) / 26000);
    for (let i = 0; i < starCount; i++) {
      this.stars.push({
        x: random() * width,
        y: random() * height * 0.52,
        r: 0.5 + random() * 1.2,
        alpha: 0.12 + random() * 0.32,
        phase: random() * TAU,
        speed: 0.4 + random() * 1.4,
      });
    }

    const moonRadius = Math.max(16, Math.min(34, height * 0.035));
    this.moon = { x: width * 0.845, y: height * 0.125, r: moonRadius };

    const sunRadius = Math.max(18, Math.min(38, height * 0.037));
    this.sun = { x: width * 0.5, y: height * 0.12, r: sunRadius };

    this.buildClouds();
    this.frost = makeFrostLayer(width, height, dpr);
  }

  /** Wolken in mehreren Tiefen, deterministisch verteilt. */
  buildClouds() {
    this.clouds = [];
    const random = mulberry32(CLOUD_SEED);
    const heightScale = clamp(this.height / 1080, 0.75, 1.3);
    const count = Math.max(5, Math.round(this.width / 300));

    for (let i = 0; i < count; i++) {
      const depth = random();
      const half = (85 + random() * 95) * heightScale * (0.9 + depth * 0.45);
      const x = -half + random() * (this.width + half * 2);
      const y =
        this.height * (-0.025 + random() * 0.15) +
        depth * this.height * 0.035;
      const speed = 3.2 + depth * 7.2 + random() * 1.4;
      const alpha = 0.42 + depth * 0.18;
      const puffs = [];
      const n = 5 + Math.floor(random() * 3);

      for (let j = 0; j < n; j++) {
        const t = n === 1 ? 0.5 : j / (n - 1);
        const px = (t - 0.5) * half * 1.55 + (random() - 0.5) * half * 0.14;
        const pr = half * (0.26 + random() * 0.24);
        const py = -half * 0.08 - random() * half * 0.17;
        puffs.push({
          x: px,
          y: py,
          rx: pr * (1 + random() * 0.35),
          ry: pr * (0.55 + random() * 0.22),
        });
      }

      // Breite Basis, damit die Wolke am oberen Rand flach auslaeuft.
      puffs.push({ x: 0, y: 0, rx: half * 1.02, ry: half * 0.31 });

      this.clouds.push({
        x,
        y,
        halfWidth: half,
        speed,
        alpha,
        puffs,
        phase: random() * TAU,
      });
    }
  }

  setIntensity(intensity) {
    this.intensity = clamp(Number(intensity) || 1, 0.4, 3);
  }

  /** Bewirkt die Wolkenbewegung; die Schnee-Intensitaet gibt das Tempo vor. */
  update(dt, time, intensity) {
    if (intensity != null) this.setIntensity(intensity);
    this.time = time;

    const speedScale = this.intensity;
    for (const cloud of this.clouds) {
      cloud.x += cloud.speed * speedScale * dt;
      const margin = cloud.halfWidth + 70;
      if (cloud.x - margin > this.width) cloud.x = -margin;
    }
  }

  /** Position im Zyklus: 0 = Sonnenaufgang, 0.25 = Mittag, 0.75 = Mitternacht. */
  phaseAt(time) {
    return (((time / this.cycleSeconds) + CYCLE_START_PHASE) % 1 + 1) % 1;
  }

  /** Sonnenhoehe: positiv am Tag, negativ in der Nacht. */
  sunHeightAt(time) {
    return Math.sin(this.phaseAt(time) * TAU);
  }

  /** 1 am hellen Tag, 0 in der Nacht, weicher Uebergang in der Daemmerung. */
  dayAmountAt(time) {
    return smoothstep(-TWILIGHT, TWILIGHT, this.sunHeightAt(time));
  }

  celestialAt(phase, halfStart, radius) {
    const u = clamp((phase - halfStart) / 0.5, 0, 1);
    return {
      x: this.width * lerp(0.1, 0.9, u),
      y: this.height * (0.24 - 0.13 * Math.sin(Math.PI * u)),
      r: radius,
      u,
    };
  }

  skyState(time) {
    const phase = this.phaseAt(time);
    const day = this.dayAmountAt(time);
    return {
      phase,
      day,
      night: 1 - day,
      sun: this.celestialAt(phase, 0, this.sun.r),
      moon: this.celestialAt(phase, 0.5, this.moon.r),
    };
  }

  drawHaze(ctx) {
    if (!this.enabled.haze) return;
    const height = 170;
    const gradient = ctx.createLinearGradient(0, this.height - height, 0, this.height);
    gradient.addColorStop(0, 'rgba(214,234,255,0)');
    gradient.addColorStop(0.6, 'rgba(214,234,255,0.06)');
    gradient.addColorStop(1, 'rgba(224,240,255,0.14)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, this.height - height, this.width, height);
  }

  /** Weicher Farbschleier oben: nachts tiefblau, tagsueber hellblau. */
  drawSkyTint(ctx, time) {
    const day = this.dayAmountAt(time);
    const height = this.height * 0.32;
    const alpha = lerp(0.2, 0.07, day);
    const red = Math.round(lerp(6, 138, day));
    const green = Math.round(lerp(20, 182, day));
    const blue = Math.round(lerp(44, 222, day));

    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, `rgba(${red}, ${green}, ${blue}, ${alpha})`);
    gradient.addColorStop(0.55, `rgba(${red}, ${green}, ${blue}, ${alpha * 0.4})`);
    gradient.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, this.width, height);
  }

  drawSky(ctx, time) {
    const state = this.skyState(time);
    this.drawSkyTint(ctx, time);
    this.drawStars(ctx, time, state);
    this.drawMoon(ctx, state);
    this.drawSun(ctx, state);
  }

  drawStars(ctx, time, state) {
    if (!this.enabled.stars || state.night <= 0.01) return;

    const night = smoothstep(0.02, 0.22, state.night);
    for (const star of this.stars) {
      const twinkle = 0.6 + 0.4 * Math.sin(time * star.speed + star.phase);
      ctx.globalAlpha = star.alpha * twinkle * night;
      ctx.fillStyle = '#eaf4ff';
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawMoon(ctx, state) {
    if (!this.enabled.moon || state.night <= 0.01) return;

    const { x, y, r } = state.moon;
    const night = smoothstep(0.02, 0.22, state.night);

    const glow = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 4.2);
    glow.addColorStop(0, `rgba(214,233,255,${0.16 * night})`);
    glow.addColorStop(0.45, `rgba(206,228,255,${0.06 * night})`);
    glow.addColorStop(1, 'rgba(200,224,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 4.2, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.globalAlpha = 0.62 * night;
    ctx.fillStyle = '#eef7ff';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.arc(x + r * 0.44, y - r * 0.2, r * 0.92, 0, TAU, true);
    ctx.fill();
    ctx.restore();
  }

  drawSun(ctx, state) {
    if (!this.enabled.sun || state.day <= 0.01) return;

    const { x, y, r } = state.sun;
    const day = smoothstep(0.02, 0.22, state.day);
    // Morgens und abends steht die Sonne tiefer und wirkt waermer.
    const high = clamp(Math.sin(Math.PI * clamp(state.phase / 0.5, 0, 1)), 0, 1);

    const glow = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * 5.4);
    glow.addColorStop(0, `rgba(255,226,166,${0.24 * day})`);
    glow.addColorStop(0.35, `rgba(255,198,128,${0.1 * day})`);
    glow.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 5.4, 0, TAU);
    ctx.fill();

    // Zarte Strahlen, die bei hoeherem Stand etwas kuerzer werden.
    ctx.save();
    ctx.strokeStyle = `rgba(255,236,190,${0.16 * day})`;
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    const inner = r * (1.28 + high * 0.06);
    const outer = r * (1.9 - high * 0.24);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + this.time * 0.02;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
      ctx.lineTo(x + Math.cos(a) * outer, y + Math.sin(a) * outer);
      ctx.stroke();
    }
    ctx.restore();

    const core = ctx.createRadialGradient(
      x - r * 0.24,
      y - r * 0.24,
      r * 0.15,
      x,
      y,
      r
    );
    core.addColorStop(0, '#fffdf2');
    core.addColorStop(0.55, high > 0.6 ? '#ffe9a8' : '#ffcf86');
    core.addColorStop(1, high > 0.6 ? '#ffd477' : '#ffb15c');

    ctx.save();
    ctx.globalAlpha = 0.88 * day;
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  drawClouds(ctx, time) {
    if (!this.enabled.clouds || !this.clouds.length) return;

    const state = this.skyState(time);
    const day = state.day;

    for (const cloud of this.clouds) {
      const bob = Math.sin(time * 0.07 + cloud.phase) * 2.2;
      ctx.save();
      ctx.translate(cloud.x, cloud.y + bob);

      const gradient = ctx.createLinearGradient(
        0,
        -cloud.halfWidth * 0.5,
        0,
        cloud.halfWidth * 0.34
      );
      gradient.addColorStop(
        0,
        `rgb(${Math.round(lerp(178, 255, day))}, ${Math.round(
          lerp(198, 255, day)
        )}, ${Math.round(lerp(228, 255, day))})`
      );
      gradient.addColorStop(
        1,
        `rgb(${Math.round(lerp(92, 198, day))}, ${Math.round(
          lerp(116, 216, day)
        )}, ${Math.round(lerp(158, 238, day))})`
      );

      ctx.fillStyle = gradient;
      ctx.globalAlpha = cloud.alpha * (0.82 + 0.18 * day);
      ctx.beginPath();
      for (const puff of cloud.puffs) {
        ctx.ellipse(puff.x, puff.y, puff.rx, puff.ry, 0, 0, TAU);
      }
      ctx.fill();
      ctx.restore();
    }
  }

  drawFrost(ctx) {
    if (!this.enabled.frost || !this.frost) return;
    ctx.drawImage(this.frost, 0, 0, this.width, this.height);
  }

  applySettings(sky) {
    if (!sky) return;
    this.enabled = { ...this.enabled, ...sky };
  }
}
