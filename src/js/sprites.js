import { mulberry32, TAU } from './utils.js';

/**
 * Weicher Schneeflocken-Sprite. Der Kern ist weiss, aussen ein zarter
 * blauer Saum - so bleibt der Schnee auch auf weissen Fenstern sichtbar.
 */
export function makeFlakeSprite(size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;

  const gradient = ctx.createRadialGradient(c, c, 0, c, c, c);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.3, 'rgba(255,255,255,0.98)');
  gradient.addColorStop(0.52, 'rgba(236,246,255,0.72)');
  gradient.addColorStop(0.72, 'rgba(198,220,242,0.32)');
  gradient.addColorStop(0.88, 'rgba(172,201,231,0.12)');
  gradient.addColorStop(1, 'rgba(170,200,232,0)');

  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(c, c, c, 0, TAU);
  ctx.fill();
  return canvas;
}

function fern(ctx, x, y, angle, length, width, depth, random) {
  const x2 = x + Math.cos(angle) * length;
  const y2 = y + Math.sin(angle) * length;

  ctx.strokeStyle = `rgba(238,248,255,${0.10 + depth * 0.035})`;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  if (depth <= 0) return;

  const branches = 2 + (random() < 0.45 ? 1 : 0);
  for (let i = 1; i <= branches; i++) {
    const t = i / (branches + 1);
    const bx = x + Math.cos(angle) * length * t;
    const by = y + Math.sin(angle) * length * t;
    for (const side of [-1, 1]) {
      fern(
        ctx,
        bx,
        by,
        angle + side * (0.5 + random() * 0.25),
        length * (0.4 + random() * 0.22),
        width * 0.7,
        depth - 1,
        random
      );
    }
  }
}

/**
 * Frost in den Ecken, damit der Bildschirm wie eine gefrorene Scheibe wirkt.
 * Wird nur bei Groessenaenderung neu gezeichnet.
 */
export function makeFrostLayer(width, height, dpr) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * dpr));
  canvas.height = Math.max(1, Math.ceil(height * dpr));
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const random = mulberry32(20261224);
  const cornerRadius = Math.min(width, height) * 0.55;

  const corners = [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ];

  for (const [cx, cy] of corners) {
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, cornerRadius);
    gradient.addColorStop(0, 'rgba(240,249,255,0.26)');
    gradient.addColorStop(0.35, 'rgba(226,242,255,0.12)');
    gradient.addColorStop(0.7, 'rgba(214,236,255,0.035)');
    gradient.addColorStop(1, 'rgba(210,232,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    const inward = Math.atan2(height / 2 - cy, width / 2 - cx);
    for (let i = 0; i < 3; i++) {
      const angle = inward + (random() - 0.5) * 1.5;
      fern(
        ctx,
        cx + (random() - 0.5) * 30,
        cy + (random() - 0.5) * 30,
        angle,
        70 + random() * 90,
        2.2,
        2,
        random
      );
    }
  }

  // Ganz dezenter Rand wie eine Glasscheibe.
  ctx.strokeStyle = 'rgba(226,244,255,0.10)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, width - 3, height - 3);

  return canvas;
}
