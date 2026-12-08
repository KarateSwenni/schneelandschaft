import { TAU } from './utils.js';

export function pathRoundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, Math.abs(width) / 2, Math.abs(height) / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function fillRoundRect(ctx, x, y, width, height, radius, fill) {
  pathRoundRect(ctx, x, y, width, height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function ellipsePath(ctx, x, y, rx, ry, rotation = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rotation, 0, TAU);
}

export function fillEllipse(ctx, x, y, rx, ry, fill, rotation = 0) {
  ellipsePath(ctx, x, y, rx, ry, rotation);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function strokeLine(ctx, x1, y1, x2, y2, width, color, cap = 'round') {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.lineCap = cap;
  ctx.stroke();
}

export function fillPolygon(ctx, points, fill) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Weicher, runder Schatten unter Figuren. */
export function softShadow(ctx, x, y, rx, ry, alpha = 0.2) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, rx);
  gradient.addColorStop(0, `rgba(26,46,70,${alpha})`);
  gradient.addColorStop(0.6, `rgba(26,46,70,${alpha * 0.5})`);
  gradient.addColorStop(1, 'rgba(26,46,70,0)');
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, TAU);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.restore();
}

/** Schneekugel mit Licht von links oben. */
export function snowball(ctx, x, y, radius, { rim = true, highlight = true } = {}) {
  const gradient = ctx.createRadialGradient(
    x - radius * 0.36,
    y - radius * 0.42,
    radius * 0.08,
    x,
    y,
    radius * 1.06
  );
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(0.42, '#fbfdff');
  gradient.addColorStop(0.78, '#e7f1fb');
  gradient.addColorStop(1, '#c6dbee');

  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fillStyle = gradient;
  ctx.fill();

  if (rim) {
    ctx.lineWidth = Math.max(0.7, radius * 0.05);
    ctx.strokeStyle = 'rgba(120,154,190,0.5)';
    ctx.stroke();
  }

  if (highlight) {
    ctx.beginPath();
    ctx.ellipse(
      x - radius * 0.34,
      y - radius * 0.42,
      radius * 0.26,
      radius * 0.16,
      -0.6,
      0,
      TAU
    );
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fill();
  }
}

/** Vierstrahliger Glitzerstern. */
export function sparkle(ctx, x, y, size, alpha, color = '#ffffff') {
  if (alpha <= 0.01 || size <= 0.1) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(size * 0.16, -size * 0.16, size, 0);
  ctx.quadraticCurveTo(size * 0.16, size * 0.16, 0, size);
  ctx.quadraticCurveTo(-size * 0.16, size * 0.16, -size, 0);
  ctx.quadraticCurveTo(-size * 0.16, -size * 0.16, 0, -size);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function polarPoint(cx, cy, radius, angle) {
  return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
}
