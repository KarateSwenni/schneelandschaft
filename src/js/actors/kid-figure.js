import { clamp, lerp, TAU } from '../utils.js';
import { fillEllipse, fillRoundRect, softShadow, strokeLine } from '../draw.js';

/**
 * Gemeinsame Kinder-Figur und Stolper-/Schneeengel-Logik.
 *
 * Sowohl der Schneemann-Aufbau als auch der freie Spaziergang nutzen diese
 * Bausteine, damit Aussehen und Bewegung ueberall gleich bleiben.
 */

/** Ab dieser Haufenhoehe (Pixel) stolpern die Kinder. */
export const STUMBLE_HEIGHT = 5.3;
export const FALL_DOWN = 0.45;
export const ANGEL_TIME = 2.8;
export const RISE_TIME = 0.55;
export const CHEER_TIME = 1.5;

/**
 * Stolper-Folge fortschreiben: Hinfallen, Schneeengel, Aufstehen, Jubeln.
 * Gibt true zurueck, solange die Folge noch laeuft.
 */
export function stepKidFall(kid, dt, scale) {
  const f = kid.fall;
  if (!f) return false;

  f.t += dt;
  const angelEnd = FALL_DOWN + ANGEL_TIME;
  const riseEnd = angelEnd + RISE_TIME;
  const cheerEnd = riseEnd + CHEER_TIME;

  if (f.t >= cheerEnd) return false;

  if (f.t < FALL_DOWN) {
    f.phase = 'fall';
    // Beim Hinfallen rutscht das Kind ein Stueck in Laufrichtung.
    kid.x = f.x + f.dir * (f.t / FALL_DOWN) * 5 * scale;
  } else if (f.t < angelEnd) {
    f.phase = 'angel';
    kid.x = f.x + f.dir * 5 * scale + Math.sin(f.t * 2.4) * 0.5;
  } else if (f.t < riseEnd) {
    f.phase = 'rise';
    kid.x = f.x + f.dir * 5 * scale;
  } else {
    f.phase = 'cheer';
    kid.x = f.x + f.dir * 5 * scale;
    kid.stumbleJump = Math.abs(Math.sin((f.t - riseEnd) * 9)) * 10 * scale;
  }

  kid.walk = false;
  return true;
}

/** 0 = steht, 1 = liegt im Schnee (fuer die Fall-/Aufsteh-Animation). */
export function fallLying(f) {
  if (!f) return 0;
  if (f.phase === 'angel') return 1;
  if (f.phase === 'fall') return clamp(f.t / FALL_DOWN, 0, 1);
  if (f.phase === 'rise') {
    return 1 - clamp((f.t - FALL_DOWN - ANGEL_TIME) / RISE_TIME, 0, 1);
  }
  return 0;
}

/** Wischbewegung der Arme und Beine waehrend des Schneeengels. */
export function angelSweep(f) {
  return f ? Math.sin(f.t * 5.5) * 0.5 + 0.5 : 0;
}

/** Abdruck eines Schneeengels: Koerper, Fluegel und gespreizte Beine. */
export function drawSnowAngelImprint(ctx, a, progress) {
  const s = a.scale;
  const fade = clamp((45 - a.age) / 8, 0, 1);
  const alpha = 0.58 * progress * fade;
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.translate(a.x, a.y + 2);
  ctx.scale(1, 0.5);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = 'rgba(108,146,186,0.95)';
  ctx.fillStyle = 'rgba(138,176,214,0.5)';
  ctx.lineWidth = 2.2 * s;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Koerper-Mulde
  ctx.beginPath();
  ctx.ellipse(0, 0, 22 * s, 8 * s, 0, 0, TAU);
  ctx.fill();

  // Zwei Fluegel
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-7 * s, side * 1 * s);
    ctx.quadraticCurveTo(-3 * s, side * 16 * s, 8 * s, side * 15 * s);
    ctx.quadraticCurveTo(14 * s, side * 7 * s, 6 * s, side * 1 * s);
    ctx.stroke();

    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo((k * 3 - 2) * s, side * 2.5 * s);
      ctx.quadraticCurveTo(
        (k * 3 + 1) * s,
        side * (7 + k * 2) * s,
        (k * 3 + 5) * s,
        side * (12 + k) * s
      );
      ctx.stroke();
    }
  }

  // In den Schnee gegrabene Beine
  const d = a.dir;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(d * 2 * s, side * 1 * s);
    ctx.quadraticCurveTo(d * 11 * s, side * 6 * s, d * 19 * s, side * 9 * s);
    ctx.stroke();
  }

  ctx.restore();
  ctx.globalAlpha = 1;
}

/** Ein Kind mit Wintermuetze, Schal und Stiefeln. */
export function drawKid(ctx, x, y, kid, pose, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(kid.dir * scale, scale);

  softShadow(ctx, 0, 1, 15, 4.5, 0.2);

  const angel = pose.angel || 0;
  const sweep = pose.angelSweep || 0;
  const swing = Math.sin(kid.phase) * (kid.walk ? 5 : 1.2);
  const armSwing = Math.sin(kid.phase) * 3;

  // Beim Schneeengel graben die Beine abwechselnd durch den Schnee.
  const legA = angel ? Math.sin(sweep * TAU) * 10 : swing;
  const legB = angel ? Math.sin(sweep * TAU + Math.PI) * 10 : -swing;

  // Beine
  strokeLine(ctx, -4.5, -15, -4.5 + legA, -3 + (angel ? 1.5 : 0), 5.2, '#2b3444');
  strokeLine(ctx, 4.5, -15, 4.5 + legB, -3 - (angel ? 1.5 : 0), 5.2, '#2b3444');
  // Stiefel
  fillEllipse(ctx, -4.5 + legA + 1, -1.4, 4.4, 2.6, '#1d222b');
  fillEllipse(ctx, 4.5 + legB + 1, -1.4, 4.4, 2.6, '#1d222b');

  // Mantel
  fillRoundRect(ctx, -9.5, -35, 19, 22, 7.5, kid.color);
  fillRoundRect(ctx, -9.5, -35, 19, 6, 4, 'rgba(255,255,255,0.16)');

  // Arme
  const push = pose.push || 0;
  const cheer = pose.cheer || 0;
  let frontX = lerp(12, 21, push);
  let frontY = lerp(-22 + armSwing, -30, push) - cheer * 12;
  let backX = lerp(-12, -20, push);
  let backY = lerp(-22 - armSwing, -30, push) - cheer * 12;

  if (angel) {
    // Arme gleiten beim Schneeengel am Koerper entlang.
    const a1 = Math.sin(sweep * TAU);
    frontX = 11 + a1 * 3;
    frontY = -31 - 20 * a1;
    backX = -11 - a1 * 3;
    backY = -31 + 20 * a1;
  }

  strokeLine(ctx, 8, -31, frontX, frontY, 4.4, kid.color);
  strokeLine(ctx, -8, -31, backX, backY, 4.4, kid.color);
  fillEllipse(ctx, frontX + 1, frontY - 1, 2.6, 2.6, '#f3c9a4');
  fillEllipse(ctx, backX - 1, backY - 1, 2.6, 2.6, '#f3c9a4');

  // Schal
  fillRoundRect(ctx, -8.5, -38.5, 17, 4.4, 2, kid.scarf);
  fillRoundRect(ctx, 3.5, -36.5, 4.4, 8, 1.8, kid.scarf);

  // Kopf
  fillEllipse(ctx, 0, -46, 8, 8.2, '#f3c9a4');
  fillEllipse(ctx, 2.6, -44.6, 1.2, 1.4, '#2b2523');
  fillEllipse(ctx, 5.2, -44.6, 1.2, 1.4, '#2b2523');
  fillEllipse(ctx, 1.6, -42.6, 2.2, 1.2, 'rgba(228,140,140,0.5)');
  fillEllipse(ctx, 4.2, -42.6, 2.2, 1.2, 'rgba(228,140,140,0.5)');

  // Muetze
  ctx.beginPath();
  ctx.arc(0, -47.5, 8.4, Math.PI, TAU);
  ctx.closePath();
  ctx.fillStyle = kid.hat;
  ctx.fill();
  fillRoundRect(ctx, -9, -49, 18, 4, 2, kid.hat);
  fillEllipse(ctx, 0, -57.5, 2.9, 2.9, '#f6f9fc');

  ctx.restore();
}
