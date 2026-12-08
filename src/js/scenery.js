import { makeFrostLayer } from './sprites.js';
import { mulberry32, TAU } from './utils.js';

/**
 * Himmel und Atmosphaere: Mond, Sterne, Bodendunst und Frost in den Ecken.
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
    this.enabled = { moon: true, stars: true, frost: true, haze: true };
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

    const radius = Math.max(16, Math.min(34, height * 0.035));
    this.moon = { x: width * 0.845, y: height * 0.125, r: radius };

    this.frost = makeFrostLayer(width, height, dpr);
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

  drawSky(ctx, time) {
    if (this.enabled.stars) {
      for (const star of this.stars) {
        const twinkle = 0.6 + 0.4 * Math.sin(time * star.speed + star.phase);
        ctx.globalAlpha = star.alpha * twinkle;
        ctx.fillStyle = '#eaf4ff';
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.r, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    if (!this.enabled.moon) return;

    const { x, y, r } = this.moon;

    const glow = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 4.2);
    glow.addColorStop(0, 'rgba(214,233,255,0.16)');
    glow.addColorStop(0.45, 'rgba(206,228,255,0.06)');
    glow.addColorStop(1, 'rgba(200,224,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 4.2, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.globalAlpha = 0.62;
    ctx.fillStyle = '#eef7ff';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.arc(x + r * 0.44, y - r * 0.2, r * 0.92, 0, TAU, true);
    ctx.fill();
    ctx.restore();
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
