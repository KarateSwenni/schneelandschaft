import {
  TAU,
  clamp,
  easeInOutCubic,
  easeOutBack,
  easeOutCubic,
  lerp,
  rand,
} from '../utils.js';
import {
  fillEllipse,
  fillRoundRect,
  snowball,
  softShadow,
  sparkle,
  strokeLine,
} from '../draw.js';
import {
  STUMBLE_HEIGHT,
  angelSweep,
  drawKid,
  drawSnowAngelImprint,
  fallLying,
  stepKidFall,
} from './kid-figure.js';

/**
 * Zwei Kinder bauen einen Schneemann: Kugeln rollen, stapeln, dekorieren,
 * jubeln und wieder gehen. Der Schneemann bleibt danach stehen.
 */
const T = {
  arrive: 3.0,
  rollBase: 3.6,
  placeBase: 9.2,
  rollMid: 10.5,
  placeMid: 15.1,
  rollHead: 16.4,
  placeHead: 19.0,
  decorate: 20.2,
  cheer: 23.6,
  leave: 25.8,
  end: 29.2,
};

/**
 * Nach dem Schneemann kommen zwei Erwachsene, bauen neben ihm eine
 * Schneefrau, gehen wieder weg und ueberlassen die beiden sich selbst.
 * Alle Zeiten sind relativ zu T.end + A.delay.
 */
const A = {
  delay: 2.0,
  arrive: 3.0,
  rollBase: 3.2,
  placeBase: 7.0,
  rollMid: 8.0,
  placeMid: 12.0,
  rollHead: 13.0,
  placeHead: 16.0,
  decorate: 17.0,
  cheer: 19.0,
  leave: 21.0,
  dance: 26.0,
  danceEnd: 42.0,
};

/**
 * Erwachsene sind mindestens einen Kopf groesser als die Kinder. Die
 * Kinderfigur ist rund 62 Einheiten hoch, die Erwachsenenfigur 73 Einheiten;
 * mit diesem Faktor ergibt sich ein klar sichtbarer Groessenunterschied.
 */
export const ADULT_SCALE = 1.25;

/** Erwachsene Figur mit langem Mantel, Schal und Muetze. */
export function drawAdult(ctx, x, y, adult, pose, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(adult.dir * scale, scale);

  softShadow(ctx, 0, 1, 17, 5, 0.2);

  const swing = Math.sin(adult.phase) * (adult.walk ? 5.5 : 1.2);
  const armSwing = Math.sin(adult.phase) * 3;
  const push = pose.push || 0;
  const cheer = pose.cheer || 0;

  // Beine und Stiefel
  strokeLine(ctx, -5, -18, -5 + swing, -3, 6, '#2b3444');
  strokeLine(ctx, 5, -18, 5 - swing, -3, 6, '#2b3444');
  fillEllipse(ctx, -5 + swing + 1, -1.4, 5, 2.8, '#1d222b');
  fillEllipse(ctx, 5 - swing + 1, -1.4, 5, 2.8, '#1d222b');

  // Langer Mantel
  fillRoundRect(ctx, -11, -44, 22, 28, 8, adult.color);
  fillRoundRect(ctx, -11, -44, 22, 7, 4, 'rgba(255,255,255,0.14)');

  // Knoepfe
  for (let i = 0; i < 3; i++) {
    fillEllipse(ctx, 2, -38 + i * 7, 1.2, 1.2, '#efe7d6');
  }

  // Arme
  const frontX = lerp(13, 22, push);
  const frontY = lerp(-30 + armSwing, -38, push) - cheer * 13;
  const backX = lerp(-13, -21, push);
  const backY = lerp(-30 - armSwing, -38, push) - cheer * 13;
  strokeLine(ctx, 9, -39, frontX, frontY, 5.2, adult.color);
  strokeLine(ctx, -9, -39, backX, backY, 5.2, adult.color);
  fillEllipse(ctx, frontX + 1, frontY - 1, 3, 3, '#f3c9a4');
  fillEllipse(ctx, backX - 1, backY - 1, 3, 3, '#f3c9a4');

  // Schal
  fillRoundRect(ctx, -9.5, -47, 19, 5, 2.5, adult.scarf);
  fillRoundRect(ctx, 4, -45, 5, 9, 2, adult.scarf);

  // Kopf
  fillEllipse(ctx, 0, -56, 9, 9.2, '#f3c9a4');
  fillEllipse(ctx, 2.8, -54.4, 1.3, 1.5, '#2b2523');
  fillEllipse(ctx, 5.6, -54.4, 1.3, 1.5, '#2b2523');
  fillEllipse(ctx, 1.5, -52.2, 2.4, 1.3, 'rgba(228,140,140,0.45)');
  fillEllipse(ctx, 4.5, -52.2, 2.4, 1.3, 'rgba(228,140,140,0.45)');

  // Muetze
  ctx.beginPath();
  ctx.arc(0, -57.5, 9.2, Math.PI, TAU);
  ctx.closePath();
  ctx.fillStyle = adult.hat;
  ctx.fill();
  fillRoundRect(ctx, -10, -59, 20, 4.5, 2, adult.hat);
  fillEllipse(ctx, 0, -68, 3.2, 3.2, '#f6f9fc');

  ctx.restore();
}

/** Kohleauge mit weichem Glanzpunkt, wie in der Vorlage. */
function drawButtonEye(ctx, x, y, radius, k) {
  if (k <= 0) return;
  const r = radius * k;
  fillEllipse(ctx, x, y, r, r * 1.12, '#20262e');
  fillEllipse(ctx, x - r * 0.28, y - r * 0.34, r * 0.3, r * 0.24, 'rgba(255,255,255,0.72)');
}

/** Unregelmaessiges Kohleknopf-Stueck am Koerper. */
function drawCoalButton(ctx, x, y, radius, k) {
  if (k <= 0) return;
  const r = radius * k;
  fillEllipse(ctx, x, y, r, r * 1.04, '#20262e');
  fillEllipse(ctx, x - r * 0.28, y + r * 0.2, r * 0.56, r * 0.44, '#20262e');
  fillEllipse(ctx, x + r * 0.3, y - r * 0.18, r * 0.4, r * 0.32, '#20262e');
  fillEllipse(ctx, x - r * 0.3, y - r * 0.34, r * 0.26, r * 0.2, 'rgba(255,255,255,0.2)');
}

/** Karottennase mit feinen Querrillen, die in Blickrichtung zeigt. */
function drawCarrotNose(ctx, x, y, r3, k, dir = 1) {
  if (k <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir * k, k);

  const len = r3 * 1.05;
  const grad = ctx.createLinearGradient(0, -r3 * 0.24, len, r3 * 0.24);
  grad.addColorStop(0, '#f6a623');
  grad.addColorStop(0.55, '#ed7d1f');
  grad.addColorStop(1, '#d95f10');

  ctx.beginPath();
  ctx.moveTo(-r3 * 0.08, -r3 * 0.24);
  ctx.quadraticCurveTo(len * 0.55, -r3 * 0.25, len, 0);
  ctx.quadraticCurveTo(len * 0.55, r3 * 0.23, -r3 * 0.08, r3 * 0.22);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,70,15,0.45)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Feine Rillen quer ueber die Karotte.
  ctx.strokeStyle = 'rgba(160,72,12,0.38)';
  ctx.lineWidth = 0.65;
  for (const u of [0.32, 0.55, 0.76]) {
    const h = (1 - u) * r3 * 0.2;
    ctx.beginPath();
    ctx.moveTo(len * u, -h);
    ctx.quadraticCurveTo(len * (u + 0.04), 0, len * u, h);
    ctx.stroke();
  }

  // Warmer Lichtreflex auf der Oberseite.
  strokeLine(ctx, len * 0.18, -r3 * 0.13, len * 0.58, -r3 * 0.08, 0.6, 'rgba(255,236,180,0.65)');
  ctx.restore();
}

/** Klassische rote Strickmuetze mit weissem Rand und seitlichem Bommel. */
function drawKnitCap(ctx, x, hy, r3, k, time, dir = 1) {
  if (k <= 0) return;
  ctx.save();
  ctx.translate(x, hy);
  ctx.scale(dir * k, k);

  const sway = Math.sin(time * 1.8 + 0.5) * r3 * 0.035;
  const topY = -r3 * 2.02;

  // Seitlich herabhaengender Zipfel hinter der Krone.
  ctx.beginPath();
  ctx.moveTo(-r3 * 0.28, -r3 * 1.86);
  ctx.bezierCurveTo(
    -r3 * 1.15,
    -r3 * 2.02,
    -r3 * 1.95,
    -r3 * 1.42,
    -r3 * 1.72 + sway,
    -r3 * 0.72
  );
  ctx.bezierCurveTo(-r3 * 1.5, -r3 * 1.12, -r3 * 1.0, -r3 * 1.42, -r3 * 0.52, -r3 * 1.46);
  ctx.closePath();
  const tailGrad = ctx.createLinearGradient(-r3 * 1.9, -r3 * 1.5, -r3 * 0.4, -r3 * 1.5);
  tailGrad.addColorStop(0, '#c62828');
  tailGrad.addColorStop(0.55, '#d32f2f');
  tailGrad.addColorStop(1, '#b71c1c');
  ctx.fillStyle = tailGrad;
  ctx.fill();

  // Gerippte Strickstruktur auf dem Zipfel.
  ctx.strokeStyle = 'rgba(120,20,26,0.2)';
  ctx.lineWidth = Math.max(0.45, r3 * 0.045);
  for (const u of [0.25, 0.5, 0.75]) {
    ctx.beginPath();
    ctx.moveTo(-r3 * (0.7 + u * 0.9), -r3 * (1.65 - u * 0.3));
    ctx.quadraticCurveTo(
      -r3 * (0.5 + u * 1.0),
      -r3 * (1.25 - u * 0.2),
      -r3 * (0.9 + u * 0.7),
      -r3 * (1.0 - u * 0.15)
    );
    ctx.stroke();
  }

  // Runde Krone.
  ctx.beginPath();
  ctx.moveTo(-r3 * 0.99, -r3 * 0.68);
  ctx.bezierCurveTo(-r3 * 1.08, -r3 * 1.5, -r3 * 0.5, topY, r3 * 0.06, topY);
  ctx.bezierCurveTo(r3 * 0.66, topY, r3 * 1.12, -r3 * 1.4, r3 * 1.0, -r3 * 0.68);
  ctx.closePath();
  const crownGrad = ctx.createLinearGradient(-r3, -r3 * 1.9, r3, -r3 * 0.6);
  crownGrad.addColorStop(0, '#e53935');
  crownGrad.addColorStop(0.55, '#c62828');
  crownGrad.addColorStop(1, '#a71b1b');
  ctx.fillStyle = crownGrad;
  ctx.fill();

  // Senkrechte Strickrippen.
  ctx.strokeStyle = 'rgba(122,18,24,0.16)';
  ctx.lineWidth = Math.max(0.45, r3 * 0.045);
  for (let i = -2; i <= 2; i++) {
    const bx = i * r3 * 0.34;
    ctx.beginPath();
    ctx.moveTo(bx * 1.05, -r3 * 0.7);
    ctx.quadraticCurveTo(bx * 1.2, -r3 * 1.38, bx * 0.55, -r3 * 1.92);
    ctx.stroke();
  }

  // Dicker, flauschiger weisser Muetzenrand.
  const brimGrad = ctx.createLinearGradient(0, -r3 * 1.06, 0, -r3 * 0.44);
  brimGrad.addColorStop(0, '#ffffff');
  brimGrad.addColorStop(0.55, '#f4f9fd');
  brimGrad.addColorStop(1, '#d6e6f2');
  ctx.beginPath();
  ctx.moveTo(-r3 * 1.06, -r3 * 0.74);
  ctx.quadraticCurveTo(0, -r3 * 1.06, r3 * 1.06, -r3 * 0.74);
  ctx.lineTo(r3 * 1.02, -r3 * 0.44);
  ctx.quadraticCurveTo(0, -r3 * 0.76, -r3 * 1.02, -r3 * 0.44);
  ctx.closePath();
  ctx.fillStyle = brimGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(154,184,210,0.45)';
  ctx.lineWidth = Math.max(0.4, r3 * 0.035);
  ctx.stroke();

  // Weiche Wollkante.
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = Math.max(0.5, r3 * 0.05);
  ctx.beginPath();
  ctx.moveTo(-r3 * 0.92, -r3 * 0.84);
  ctx.quadraticCurveTo(0, -r3 * 1.0, r3 * 0.92, -r3 * 0.84);
  ctx.stroke();

  // Bommel am herabhaengenden Zipfel.
  const px = -r3 * 1.74 + sway;
  const py = -r3 * 0.64;
  fillEllipse(ctx, px, py, r3 * 0.35, r3 * 0.33, '#f8fbff');
  fillEllipse(ctx, px - r3 * 0.1, py - r3 * 0.1, r3 * 0.22, r3 * 0.19, '#ffffff');
  fillEllipse(
    ctx,
    px + r3 * 0.13,
    py + r3 * 0.13,
    r3 * 0.14,
    r3 * 0.12,
    'rgba(188,211,231,0.55)'
  );

  ctx.restore();
}

/**
 * Roter, weiss gepunkteter Schal mit Wickel, Knoten, flatterndem Ende und
 * Fransen - wie in der Vorlage. `dir` dreht das flatternde Ende zur Seite.
 */
function drawDottedScarf(ctx, x, neckY, r3, k, time, dir = 1) {
  if (k <= 0) return;
  ctx.save();
  ctx.translate(x, neckY);
  ctx.scale(dir * k, k);

  const flutter = Math.sin(time * 2.8 + 0.7) * 0.16;

  // Hinterer Wickel, leicht dunkler.
  fillRoundRect(ctx, -r3 * 0.96, -3.5, r3 * 1.92, 6.2, 3.0, '#a71d1d');

  // Vorderer, schraeg sitzender Wickel.
  ctx.save();
  ctx.rotate(-0.055);
  fillRoundRect(ctx, -r3 * 1.04, -2.6, r3 * 2.08, 5.8, 2.8, '#c62828');
  fillRoundRect(
    ctx,
    -r3 * 0.94,
    -2.15,
    r3 * 1.88,
    1.7,
    0.85,
    'rgba(255,255,255,0.17)'
  );
  ctx.restore();

  // Knoten vorn.
  fillEllipse(ctx, r3 * 0.34, 0.5, r3 * 0.3, r3 * 0.25, '#b71c1c');
  fillEllipse(ctx, r3 * 0.25, 0.28, r3 * 0.1, r3 * 0.08, 'rgba(255,255,255,0.22)');

  // Breites, flatterndes Ende nach rechts.
  ctx.beginPath();
  ctx.moveTo(r3 * 0.35, 0.0);
  ctx.bezierCurveTo(
    r3 * 1.2,
    1.5 + flutter * 2.5,
    r3 * 2.0,
    2.4 - flutter * 1.5,
    r3 * 2.55,
    5.6 + flutter * 2.5
  );
  ctx.bezierCurveTo(
    r3 * 2.72,
    7.4 + flutter * 2,
    r3 * 2.52,
    9.4 + flutter * 1.5,
    r3 * 2.22,
    8.9 + flutter * 1.5
  );
  ctx.bezierCurveTo(
    r3 * 1.66,
    5.9 - flutter * 1.5,
    r3 * 0.95,
    4.0,
    r3 * 0.28,
    3.3
  );
  ctx.closePath();
  const scarfGrad = ctx.createLinearGradient(r3 * 0.2, 1, r3 * 2.4, 9);
  scarfGrad.addColorStop(0, '#d32f2f');
  scarfGrad.addColorStop(0.6, '#c62828');
  scarfGrad.addColorStop(1, '#a71d1d');
  ctx.fillStyle = scarfGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,16,22,0.45)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Fransen am breiten Ende des flatternden Teils.
  ctx.strokeStyle = '#f6e9dd';
  ctx.lineWidth = Math.max(0.55, r3 * 0.055);
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const px = r3 * (2.42 + (i % 2) * 0.06);
    const py = 5.9 + i * 0.78 + flutter * 1.2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + r3 * 0.2, py + r3 * 0.08 - i * r3 * 0.05);
    ctx.stroke();
  }

  // Weisse Punkte auf Wickel, Knoten und flatterndem Ende.
  for (let i = 0; i < 5; i++) {
    fillEllipse(
      ctx,
      -r3 * 0.76 + i * r3 * 0.38,
      0.05,
      0.72,
      0.72,
      'rgba(255,255,255,0.94)'
    );
  }
  fillEllipse(ctx, r3 * 0.3, 0.55, 0.6, 0.6, 'rgba(255,255,255,0.9)');
  fillEllipse(ctx, r3 * 1.12, 3.3 + flutter * 2, 0.85, 0.85, 'rgba(255,255,255,0.94)');
  fillEllipse(ctx, r3 * 1.62, 4.9 - flutter * 1.5, 0.8, 0.8, 'rgba(255,255,255,0.94)');
  fillEllipse(ctx, r3 * 2.04, 6.7 + flutter * 1.5, 0.72, 0.72, 'rgba(255,255,255,0.94)');

  fillEllipse(ctx, -r3 * 0.94, 2.7, 0.55, 0.55, 'rgba(255,255,255,0.9)');
  ctx.restore();
}

/** Kleine rote Schleife am Schalknoten der Schneefrau. */
function drawScarfBow(ctx, x, y, r3, k) {
  if (k <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  fillEllipse(ctx, -r3 * 0.22, 0, r3 * 0.24, r3 * 0.15, '#d32f2f', -0.4);
  fillEllipse(ctx, r3 * 0.22, 0, r3 * 0.24, r3 * 0.15, '#d32f2f', 0.4);
  fillEllipse(ctx, 0, 0, r3 * 0.1, r3 * 0.1, '#8f1f25');
  ctx.restore();
}

/** Kohle-Mund als breites Laecheln aus kleinen Stuecken. */
function drawCoalSmile(ctx, cx, cy, r3, k, count = 5) {
  if (k <= 0) return;
  for (let i = 0; i < count; i++) {
    const u = count === 1 ? 0.5 : i / (count - 1);
    const dotX = cx + (u - 0.5) * r3 * 0.82;
    const dotY = cy + Math.sin(u * Math.PI) * r3 * 0.13;
    const size = r3 * 0.075 * Math.min(1, k);
    fillEllipse(ctx, dotX, dotY, size, size, '#20262e');
  }
}

/** Duenner, gegabelter Zweigarm wie in der Vorlage. */
function drawTwigArm(ctx, sx, sy, len, k, side) {
  if (k <= 0) return;
  const endX = sx + side * len * (side < 0 ? 1.0 : 0.9);
  const endY = sy - len * (side < 0 ? 0.28 : 0.62);

  ctx.save();
  ctx.strokeStyle = '#4a2f20';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Hauptast.
  ctx.lineWidth = Math.max(1.7, len * 0.088);
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.quadraticCurveTo(sx + side * len * 0.5, sy - len * 0.08, endX, endY);
  ctx.stroke();

  // Zwei kurze, natuerlich wirkende Abzweigungen.
  ctx.lineWidth = Math.max(1.1, len * 0.05);
  ctx.beginPath();
  ctx.moveTo(sx + side * len * 0.48, sy - len * 0.08);
  ctx.quadraticCurveTo(
    sx + side * len * 0.72,
    sy - len * 0.24,
    sx + side * len * 0.68,
    sy - len * 0.44
  );
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(sx + side * len * 0.78, sy - len * 0.2);
  ctx.quadraticCurveTo(
    endX - side * len * 0.06,
    endY + len * 0.02,
    endX + side * len * 0.04,
    endY - len * 0.16
  );
  ctx.stroke();

  ctx.restore();
}

/** Kleines schwebendes Herz fuer den Tanz. */
function drawHeart(ctx, x, y, size, alpha) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.beginPath();
  ctx.moveTo(0, 0.38);
  ctx.bezierCurveTo(-0.85, -0.28, -0.55, -1.0, 0, -0.55);
  ctx.bezierCurveTo(0.55, -1.0, 0.85, -0.28, 0, 0.38);
  ctx.closePath();
  ctx.fillStyle = '#e8526e';
  ctx.fill();
  ctx.restore();
}

export class SnowmanBuilder {
  constructor(scene) {
    this.scene = scene;
    this.layer = 'ground';
    this.dead = false;
    this.isSnowman = true;

    this.siteX = rand(scene.W * 0.2, scene.W * 0.8);
    this.scale = clamp(scene.H / 1000, 0.78, 1.25);
    this.r1 = 30 * this.scale;
    this.r2 = 21 * this.scale;
    this.r3 = 13.5 * this.scale;

    this.t = 0;
    this.finished = false;
    this.danceDone = false;
    this.sequenceT = -Infinity;
    this.state = null;

    // Die Schneefrau entsteht neben dem Schneemann, auf der freieren Seite.
    this.womanSide = this.siteX < scene.W / 2 ? 1 : -1;
    this.womanX = clamp(
      this.siteX + this.womanSide * 118 * this.scale,
      60 * this.scale,
      scene.W - 60 * this.scale
    );
    this.wr1 = 27 * this.scale;
    this.wr2 = 19.5 * this.scale;
    this.wr3 = 12.5 * this.scale;
    this.womanBaseFinalY = 0;
    this.womanMidFinalY = 0;
    this.womanHeadFinalY = 0;
    this.womanState = null;

    this.adults = [
      {
        x: -90,
        dir: 1,
        phase: rand(0, 6),
        color: '#34507b',
        hat: '#1d2b45',
        scarf: '#e0b64e',
        walk: true,
      },
      {
        x: scene.W + 90,
        dir: -1,
        phase: rand(0, 6),
        color: '#7d3b46',
        hat: '#4b2027',
        scarf: '#f0e4d0',
        walk: true,
      },
    ];

    // Abdruecke im Schnee bleiben liegen, nachdem die Kinder aufgestanden sind.
    this.angels = [];

    // Nach einer Weile schmilzt der fertige Schneemann langsam weg,
    // damit spaeter wieder neue gebaut werden koennen.
    this.linger = 0;
    this.melt = 0;

    this.kids = [
      {
        x: this.siteX - 260,
        dir: 1,
        phase: rand(0, 6),
        color: '#c0392b',
        hat: '#7d1f18',
        scarf: '#f0c76a',
        walk: true,
        fall: null,
        catchUp: false,
        cooldown: 0,
        stumbleJump: 0,
      },
      {
        x: this.siteX + 260,
        dir: -1,
        phase: rand(0, 6),
        color: '#2a7f8f',
        hat: '#17515c',
        scarf: '#f2f6fa',
        walk: true,
        fall: null,
        catchUp: false,
        cooldown: 0,
        stumbleJump: 0,
      },
    ];

    this.baseFinalY = 0;
    this.midFinalY = 0;
    this.headFinalY = 0;
  }

  groundTop(x) {
    // scene.groundTop enthaelt auch die kleinen Schneehaufen vom Fensterschnee.
    return this.scene.groundTop(x);
  }

  /** Kind rutscht auf einem Haufen aus und beginnt die Schneeengel-Folge. */
  startKidFall(kid, index) {
    const dir = kid.dir >= 0 ? 1 : -1;
    kid.fall = {
      t: 0,
      phase: 'fall',
      x: kid.x,
      dir,
      index,
    };
    kid.catchUp = false;
    kid.walk = false;

    this.angels.push({
      x: kid.x,
      y: this.groundTop(kid.x),
      dir,
      age: 0,
      scale: this.scale,
    });
  }

  /**
   * Ein Kind laeuft, stolpert ueber einen Haufen, macht einen Schneeengel,
   * steht auf, huepft vor Freude und laeuft dann weiter.
   */
  updateKid(kid, dt, targetX, walking, index) {
    kid.cooldown = Math.max(0, kid.cooldown - dt);
    kid.stumbleJump = 0;

    if (kid.fall) {
      if (!stepKidFall(kid, dt, this.scale)) {
        kid.fall = null;
        kid.catchUp = true;
        kid.walk = false;
        kid.cooldown = rand(11, 18);
      }
      return;
    }

    if (kid.catchUp) {
      const dx = targetX - kid.x;
      const step = 175 * dt;
      if (Math.abs(dx) <= step) {
        kid.x = targetX;
        kid.catchUp = false;
      } else {
        kid.x += Math.sign(dx) * step;
        kid.dir = Math.sign(dx);
      }
      kid.walk = true;
      return;
    }

    kid.x = targetX;
    kid.walk = walking;

    // Ueber einen mindestens 5 mm hohen Schneehaufen stolpern.
    if (
      walking &&
      !this.finished &&
      kid.cooldown <= 0 &&
      this.scene.surfaces.pileHeightAt(kid.x) >= STUMBLE_HEIGHT
    ) {
      this.startKidFall(kid, index);
    }
  }

  update(dt, time) {
    this.t += dt;
    const t = this.t;
    this.finished = t >= T.end;
    this.sequenceT = t - (T.end + A.delay);
    this.danceDone = this.sequenceT >= A.danceEnd;

    // Erst wenn auch der Tanz vorbei ist, beginnt der Schneemann langsam
    // wieder zu schmelzen.
    if (this.danceDone) {
      this.linger += dt;
      if (this.linger > 130) this.melt = Math.min(1, (this.linger - 130) / 12);
      if (this.melt >= 1) this.dead = true;
    }

    const groundY = this.groundTop(this.siteX);
    this.baseFinalY = groundY - this.r1;
    this.midFinalY = this.baseFinalY - this.r1 + this.r2 * 0.16 - this.r2;
    this.headFinalY = this.midFinalY - this.r2 + this.r3 * 0.2 - this.r3;

    // --- Kinder bewegen -----------------------------------------------------
    const kidA = this.kids[0];
    const kidB = this.kids[1];
    const pushing = t >= T.rollBase && t < T.decorate;

    let targetA;
    let targetB;
    let walking;
    if (t < T.arrive) {
      const p = easeOutCubic(t / T.arrive);
      targetA = lerp(this.siteX - 260, this.siteX - 64, p);
      targetB = lerp(this.siteX + 260, this.siteX + 64, p);
      walking = true;
    } else if (t < T.leave) {
      const shuffle = pushing ? Math.sin(t * 3.2) * 3 : 0;
      targetA = this.siteX - 64 - shuffle;
      targetB = this.siteX + 64 + shuffle;
      walking = pushing;
    } else {
      const p = clamp((t - T.leave) / (T.end - T.leave), 0, 1);
      const e = p * p * (3 - 2 * p);
      targetA = lerp(this.siteX - 64, this.siteX - 360, e);
      targetB = lerp(this.siteX + 64, this.siteX + 360, e);
      kidA.dir = -1;
      kidB.dir = 1;
      walking = true;
    }

    this.updateKid(kidA, dt, targetA, walking, 0);
    this.updateKid(kidB, dt, targetB, walking, 1);

    for (const kid of this.kids) {
      kid.phase += dt * (kid.walk ? 8 : 2);
    }

    // Schneeengel-Abdruecke altern langsam.
    for (let i = this.angels.length - 1; i >= 0; i--) {
      const a = this.angels[i];
      a.age += dt;
      if (a.age > 45) this.angels.splice(i, 1);
    }

    // --- Kugeln -------------------------------------------------------------
    let r1 = 0;
    let b1x = this.siteX;
    let b1y = groundY;
    if (t >= T.rollBase) {
      const p = clamp((t - T.rollBase) / (T.placeBase - T.rollBase), 0, 1);
      r1 = lerp(6 * this.scale, this.r1, easeOutCubic(p));
      b1x = this.siteX + Math.sin(t * 2.2) * 7;
      b1y = this.groundTop(b1x) - r1;
    }
    if (t >= T.placeBase) {
      const p = clamp((t - T.placeBase) / (T.rollMid - T.placeBase), 0, 1);
      const e = easeOutCubic(p);
      const startX = this.siteX + Math.sin(T.placeBase * 2.2) * 7;
      const startY = this.groundTop(startX) - this.r1;
      b1x = lerp(startX, this.siteX, e);
      b1y = lerp(startY, this.baseFinalY, e);
      r1 = this.r1;
    }

    let r2 = 0;
    let b2x = this.siteX;
    let b2y = groundY;
    if (t >= T.rollMid) {
      const p = clamp((t - T.rollMid) / (T.placeMid - T.rollMid), 0, 1);
      r2 = lerp(5 * this.scale, this.r2, easeOutCubic(p));
      b2x = this.siteX + Math.cos(t * 2.4) * 9;
      b2y = this.groundTop(b2x) - r2;
    }
    if (t >= T.placeMid) {
      const p = clamp((t - T.placeMid) / (T.rollHead - T.placeMid), 0, 1);
      const e = easeOutCubic(p);
      const startX = this.siteX + Math.cos(T.placeMid * 2.4) * 9;
      const startY = this.groundTop(startX) - this.r2;
      b2x = lerp(startX, this.siteX, e);
      b2y = lerp(startY, this.midFinalY, e);
      r2 = this.r2;
    }

    let r3 = 0;
    let b3x = this.siteX;
    let b3y = groundY;
    if (t >= T.rollHead) {
      const p = clamp((t - T.rollHead) / (T.placeHead - T.rollHead), 0, 1);
      r3 = lerp(4 * this.scale, this.r3, easeOutCubic(p));
      b3x = this.siteX + Math.sin(t * 3.1) * 6;
      b3y = this.groundTop(b3x) - r3;
    }
    if (t >= T.placeHead) {
      const p = clamp((t - T.placeHead) / (T.decorate - T.placeHead), 0, 1);
      const e = easeOutCubic(p);
      const startX = this.siteX + Math.sin(T.placeHead * 3.1) * 6;
      const startY = this.groundTop(startX) - this.r3;
      b3x = lerp(startX, this.siteX, e);
      b3y = lerp(startY, this.headFinalY, e);
      r3 = this.r3;
    }

    this.state = { r1, b1x, b1y, r2, b2x, b2y, r3, b3x, b3y, groundY, pushing };

    // Jubel-Spruenge (beim Schneemann und nach dem Schneeengel)
    for (const kid of this.kids) {
      kid.jump = kid.stumbleJump || 0;
      if (t >= T.cheer && t < T.leave) {
        kid.jump += Math.abs(Math.sin((t - T.cheer) * 7.5)) * 9 * this.scale;
      }
    }

    this.updateAdults(dt);
    this.updateSnowWoman();
  }

  /** Erwachsene kommen von den Bildschirmraendern, bauen und gehen wieder. */
  updateAdults(dt) {
    const seq = this.sequenceT;
    const homeA = this.womanX - 64 * this.scale;
    const homeB = this.womanX + 64 * this.scale;
    const pushing = seq >= A.rollBase && seq < A.decorate;

    const a0 = this.adults[0];
    const a1 = this.adults[1];

    let targetA = -120;
    let targetB = this.scene.W + 120;
    let walking = false;

    if (seq >= 0 && seq < A.arrive) {
      const p = easeOutCubic(seq / A.arrive);
      targetA = lerp(-90, homeA, p);
      targetB = lerp(this.scene.W + 90, homeB, p);
      walking = true;
    } else if (seq >= A.arrive && seq < A.leave) {
      const shuffle = pushing ? Math.sin(seq * 3.2) * 3 : 0;
      targetA = homeA - shuffle;
      targetB = homeB + shuffle;
      walking = pushing;
    } else if (seq >= A.leave && seq < A.dance) {
      const p = clamp((seq - A.leave) / (A.dance - A.leave), 0, 1);
      const e = p * p * (3 - 2 * p);
      targetA = lerp(homeA, -120, e);
      targetB = lerp(homeB, this.scene.W + 120, e);
      a0.dir = -1;
      a1.dir = 1;
      walking = true;
    } else if (seq >= A.dance) {
      targetA = -120;
      targetB = this.scene.W + 120;
    }

    a0.x = targetA;
    a1.x = targetB;
    a0.walk = walking;
    a1.walk = walking;

    for (const adult of this.adults) {
      adult.phase += dt * (adult.walk ? 8 : 2);
    }
  }

  /** Die Schneefrau entsteht Kugel fuer Kugel neben dem Schneemann. */
  updateSnowWoman() {
    const seq = this.sequenceT;
    const wx = this.womanX;
    const groundY = this.groundTop(wx);

    this.womanBaseFinalY = groundY - this.wr1;
    this.womanMidFinalY =
      this.womanBaseFinalY - this.wr1 + this.wr2 * 0.16 - this.wr2;
    this.womanHeadFinalY =
      this.womanMidFinalY - this.wr2 + this.wr3 * 0.2 - this.wr3;

    let r1 = 0;
    let b1x = wx;
    let b1y = groundY;
    if (seq >= A.rollBase) {
      const p = clamp((seq - A.rollBase) / (A.placeBase - A.rollBase), 0, 1);
      r1 = lerp(5.5 * this.scale, this.wr1, easeOutCubic(p));
      b1x = wx + Math.sin(seq * 2.2) * 6;
      b1y = this.groundTop(b1x) - r1;
    }
    if (seq >= A.placeBase) {
      const p = clamp((seq - A.placeBase) / (A.rollMid - A.placeBase), 0, 1);
      const e = easeOutCubic(p);
      const startX = wx + Math.sin(A.placeBase * 2.2) * 6;
      const startY = this.groundTop(startX) - this.wr1;
      b1x = lerp(startX, wx, e);
      b1y = lerp(startY, this.womanBaseFinalY, e);
      r1 = this.wr1;
    }

    let r2 = 0;
    let b2x = wx;
    let b2y = groundY;
    if (seq >= A.rollMid) {
      const p = clamp((seq - A.rollMid) / (A.placeMid - A.rollMid), 0, 1);
      r2 = lerp(4.5 * this.scale, this.wr2, easeOutCubic(p));
      b2x = wx + Math.cos(seq * 2.4) * 8;
      b2y = this.groundTop(b2x) - r2;
    }
    if (seq >= A.placeMid) {
      const p = clamp((seq - A.placeMid) / (A.rollHead - A.placeMid), 0, 1);
      const e = easeOutCubic(p);
      const startX = wx + Math.cos(A.placeMid * 2.4) * 8;
      const startY = this.groundTop(startX) - this.wr2;
      b2x = lerp(startX, wx, e);
      b2y = lerp(startY, this.womanMidFinalY, e);
      r2 = this.wr2;
    }

    let r3 = 0;
    let b3x = wx;
    let b3y = groundY;
    if (seq >= A.rollHead) {
      const p = clamp((seq - A.rollHead) / (A.placeHead - A.rollHead), 0, 1);
      r3 = lerp(3.5 * this.scale, this.wr3, easeOutCubic(p));
      b3x = wx + Math.sin(seq * 3.1) * 5;
      b3y = this.groundTop(b3x) - r3;
    }
    if (seq >= A.placeHead) {
      const p = clamp((seq - A.placeHead) / (A.decorate - A.placeHead), 0, 1);
      const e = easeOutCubic(p);
      const startX = wx + Math.sin(A.placeHead * 3.1) * 5;
      const startY = this.groundTop(startX) - this.wr3;
      b3x = lerp(startX, wx, e);
      b3y = lerp(startY, this.womanHeadFinalY, e);
      r3 = this.wr3;
    }

    this.womanState = { r1, b1x, b1y, r2, b2x, b2y, r3, b3x, b3y, groundY };
  }

  pop(at, duration = 0.45) {
    const p = clamp((this.t - (T.decorate + at)) / duration, 0, 1);
    return p <= 0 ? 0 : easeOutBack(p);
  }

  womanPop(at, duration = 0.45) {
    const p = clamp((this.sequenceT - (A.decorate + at)) / duration, 0, 1);
    return p <= 0 ? 0 : easeOutBack(p);
  }

  /** Schwungvoller Tanz der beiden Schneemaenner. */
  dancePose() {
    const seq = this.sequenceT;
    if (seq < A.dance || seq >= A.danceEnd) return null;
    const easeIn = clamp((seq - A.dance) / 1.4, 0, 1);
    const easeOut = clamp((A.danceEnd - seq) / 2.2, 0, 1);
    const amp = Math.min(easeIn, easeOut);
    if (amp <= 0.001) return null;

    const beat = (seq - A.dance) * 3.0;
    return {
      amp,
      beat,
      manBob: Math.max(0, Math.sin(beat)) * 8 * this.scale * amp,
      womanBob: Math.max(0, -Math.sin(beat)) * 8 * this.scale * amp,
      manAngle:
        this.womanSide * (0.055 + Math.sin(beat) * 0.02) * amp,
      womanAngle:
        -this.womanSide * (0.055 + Math.sin(beat + Math.PI) * 0.02) * amp,
      sway: Math.sin(beat * 0.5) * 2.2 * this.scale * amp,
    };
  }

  applyDanceTransform(ctx, pivotX, pivotY, angle, bob, sway) {
    ctx.translate(pivotX + sway, pivotY);
    ctx.rotate(angle);
    ctx.translate(0, -bob);
    ctx.translate(-pivotX, -pivotY);
  }

  draw(ctx, time) {
    const s = this.state;
    if (!s) return;

    ctx.save();
    if (this.melt > 0) {
      ctx.globalAlpha = Math.max(0, 1 - this.melt);
      ctx.translate(0, this.melt * 26);
    }

    const groundY = this.groundTop(this.siteX);
    const womanGroundY = this.groundTop(this.womanX);
    const w = this.womanState;
    const dance = this.dancePose();

    // Schatten unter beiden Figuren
    if (s.r1 > 2) {
      softShadow(ctx, this.siteX, groundY + 2, this.r1 * 1.7, this.r1 * 0.36, 0.2);
    }
    if (w && w.r1 > 2) {
      softShadow(
        ctx,
        this.womanX,
        womanGroundY + 2,
        this.wr1 * 1.7,
        this.wr1 * 0.36,
        0.2
      );
    }

    // Schneeklumpen am Boden
    if (this.t > T.placeBase) {
      fillEllipse(ctx, this.siteX - this.r1 * 0.9, groundY - 3, this.r1 * 0.45, 4, '#eef6ff');
      fillEllipse(ctx, this.siteX + this.r1 * 1.05, groundY - 2.5, this.r1 * 0.38, 3.4, '#eaf3fc');
    }
    if (this.sequenceT > A.placeBase) {
      fillEllipse(ctx, this.womanX - this.wr1 * 0.9, womanGroundY - 3, this.wr1 * 0.45, 4, '#eef6ff');
      fillEllipse(ctx, this.womanX + this.wr1 * 1.05, womanGroundY - 2.5, this.wr1 * 0.38, 3.4, '#eaf3fc');
    }

    // Schneemann (beim Tanz wippt und neigt er sich zur Schneefrau)
    ctx.save();
    if (dance) {
      this.applyDanceTransform(
        ctx,
        this.siteX,
        groundY,
        dance.manAngle,
        dance.manBob,
        dance.sway
      );
    }
    if (s.r1 > 0.5) snowball(ctx, s.b1x, s.b1y, s.r1);
    if (s.r2 > 0.5) snowball(ctx, s.b2x, s.b2y, s.r2);
    if (s.r3 > 0.5) snowball(ctx, s.b3x, s.b3y, s.r3);

    // Deko erst, wenn der Kopf sitzt
    if (this.t >= T.decorate) this.drawDecor(ctx, s, time);
    ctx.restore();

    // Schneefrau
    if (w) {
      ctx.save();
      if (dance) {
        this.applyDanceTransform(
          ctx,
          this.womanX,
          womanGroundY,
          dance.womanAngle,
          dance.womanBob,
          -dance.sway
        );
      }
      this.drawSnowWoman(ctx, w, time);
      ctx.restore();
    }

    // Schneeengel-Abdruecke liegen unter den Kindern im Schnee.
    for (const a of this.angels) {
      const p = clamp((a.age - 0.35) / 1.1, 0, 1);
      if (p > 0) drawSnowAngelImprint(ctx, a, p);
    }

    // Kinder
    if (this.t < T.end) {
      for (const kid of this.kids) {
        const x = kid.x;
        const groundY = this.groundTop(x);
        const y = groundY - (kid.jump || 0);
        const f = kid.fall;

        if (f && f.phase !== 'cheer') {
          const angle = easeInOutCubic(clamp(fallLying(f), 0, 1));
          const sweep = angelSweep(f);

          ctx.save();
          ctx.translate(x, groundY - 2);
          ctx.rotate(((-angle * Math.PI) / 2) * (kid.dir >= 0 ? 1 : -1));
          drawKid(
            ctx,
            0,
            0,
            kid,
            {
              push: 0,
              cheer: 0,
              angel: f.phase === 'angel' ? 1 : 0,
              angelSweep: sweep,
            },
            this.scale
          );
          ctx.restore();
        } else {
          const pose = {
            push: s.pushing && this.t < T.cheer ? 1 : 0,
            cheer:
              (this.t >= T.cheer && this.t < T.leave) ||
              (f && f.phase === 'cheer')
                ? 1
                : 0,
          };
          drawKid(ctx, x, y, kid, pose, this.scale);
        }
      }
    }

    // Glitzer beim Jubeln
    if (this.t >= T.cheer && this.t < T.leave + 0.6) {
      const k = (this.t - T.cheer) / (T.leave - T.cheer);
      for (let i = 0; i < 5; i++) {
        const a = time * 2 + i * 1.7;
        const rad = this.r1 * (1.1 + i * 0.35);
        sparkle(
          ctx,
          this.siteX + Math.cos(a) * rad,
          this.midFinalY + Math.sin(a * 1.3) * this.r1 * 0.9,
          2 + (i % 2),
          0.5 * (1 - k) + 0.15,
          '#ffffff'
        );
      }
    }

    // Erwachsene bauen die Schneefrau und gehen danach wieder weg.
    if (this.sequenceT >= 0 && this.sequenceT < A.dance) {
      const pushing = this.sequenceT >= A.rollBase && this.sequenceT < A.decorate;
      const cheering = this.sequenceT >= A.cheer && this.sequenceT < A.leave;
      for (const adult of this.adults) {
        if (adult.x < -140 || adult.x > this.scene.W + 140) continue;
        drawAdult(
          ctx,
          adult.x,
          this.groundTop(adult.x),
          adult,
          { push: pushing ? 1 : 0, cheer: cheering ? 1 : 0 },
          this.scale * ADULT_SCALE
        );
      }
    }

    // Herz und Glitzer, waehrend Schneemann und Schneefrau tanzen.
    if (dance) {
      const cx = (this.siteX + this.womanX) * 0.5;
      const topY = Math.min(this.midFinalY, this.womanMidFinalY);
      const pulse = 1 + Math.sin(dance.beat * 2) * 0.14;
      drawHeart(
        ctx,
        cx,
        topY - 46 * this.scale - Math.abs(Math.sin(dance.beat)) * 5 * this.scale,
        10 * this.scale * pulse,
        dance.amp
      );

      for (let i = 0; i < 8; i++) {
        const a = dance.beat * 0.8 + (i * TAU) / 8;
        sparkle(
          ctx,
          cx + Math.cos(a) * (72 + (i % 3) * 22) * this.scale,
          topY -
            22 * this.scale +
            Math.sin(a * 1.3) * 16 * this.scale,
          1.6 + (i % 3),
          0.22 + 0.3 * Math.abs(Math.sin(a)),
          i % 2 ? '#ffffff' : '#ffd7e2'
        );
      }
    }

    ctx.restore();
  }

  /** Schneefrau mit Schal, Muetze und zum Schneemann gedrehter Nase. */
  drawSnowWoman(ctx, w, time) {
    if (w.r1 <= 0.5) return;

    const wx = this.womanX;
    const r1 = this.wr1;
    const r2 = this.wr2;
    const r3 = this.wr3;
    const my = this.womanMidFinalY;
    const hy = this.womanHeadFinalY;
    const dir = -this.womanSide;

    if (w.r1 > 0.5) snowball(ctx, w.b1x, w.b1y, w.r1);
    if (w.r2 > 0.5) snowball(ctx, w.b2x, w.b2y, w.r2);
    if (w.r3 > 0.5) snowball(ctx, w.b3x, w.b3y, w.r3);

    if (this.sequenceT < A.decorate) return;

    const eyes = this.womanPop(0.05);
    const carrot = this.womanPop(0.35);
    const mouth = this.womanPop(0.7);
    const blush = this.womanPop(0.9);
    const buttons = this.womanPop(1.0);
    const arms = this.womanPop(1.35);
    const scarf = this.womanPop(1.8);
    const hat = this.womanPop(2.2);

    // Kohleaugen
    if (eyes > 0) {
      const rx = r3 * 0.33;
      const ry = r3 * 0.22;
      drawButtonEye(ctx, wx - rx, hy - ry, 2.0, eyes);
      drawButtonEye(ctx, wx + rx, hy - ry, 2.0, eyes);
    }

    // Karottennase zeigt zum Schneemann
    if (carrot > 0) {
      drawCarrotNose(ctx, wx, hy + r3 * 0.16, r3 * 0.94, carrot, dir);
    }

    // Kohle-Mund als Laecheln
    if (mouth > 0) {
      drawCoalSmile(ctx, wx, hy + r3 * 0.44, r3, mouth, 5);
    }

    // Rouge auf den Wangen
    if (blush > 0) {
      fillEllipse(
        ctx,
        wx - r3 * 0.56,
        hy + r3 * 0.18,
        r3 * 0.18 * blush,
        r3 * 0.11 * blush,
        'rgba(225,135,125,0.35)'
      );
      fillEllipse(
        ctx,
        wx + r3 * 0.56,
        hy + r3 * 0.18,
        r3 * 0.18 * blush,
        r3 * 0.11 * blush,
        'rgba(225,135,125,0.35)'
      );
    }

    // Kohleknoepfe: einer auf der mittleren, zwei auf der unteren Kugel.
    if (buttons > 0) {
      const spots = [
        { x: wx, y: w.b2y + r2 * 0.3 },
        { x: wx, y: w.b1y - r1 * 0.52 },
        { x: wx, y: w.b1y - r1 * 0.1 },
      ];
      for (const spot of spots) {
        drawCoalButton(ctx, spot.x, spot.y, 1.9, buttons);
      }
    }

    // Gegabelte Zweigarme
    if (arms > 0) {
      const len = r2 * 1.32 * arms;
      const sy = my - r2 * 0.08;
      drawTwigArm(ctx, wx - r2 * 0.85, sy, len, arms, -1);
      drawTwigArm(ctx, wx + r2 * 0.85, sy, len, arms, 1);
    }

    // Gepunkteter Schal, dessen Ende nach aussen flattert.
    if (scarf > 0) {
      const neckY = (hy + r3 * 1.12 + my - r2) * 0.5;
      drawDottedScarf(ctx, wx, neckY, r3, scarf, time, this.womanSide);
      drawScarfBow(
        ctx,
        wx + this.womanSide * r3 * 0.42,
        neckY + 0.6,
        r3,
        scarf
      );
    }

    // Rote Strickmuetze mit weissem Bommel.
    if (hat > 0) {
      drawKnitCap(ctx, wx, hy, r3, hat, time, -1);
    }

    // Kleiner Glitzer im Schnee neben ihr
    const tw = 0.5 + 0.5 * Math.sin(time * 2.4 + 1.1);
    sparkle(ctx, wx - r1 * 0.8, w.groundY - 4, 2.2, 0.35 * tw);
  }

  drawDecor(ctx, s, time) {
    const hx = this.siteX;
    const hy = this.headFinalY;
    const r3 = this.r3;
    const r2 = this.r2;
    const my = this.midFinalY;
    const r1 = this.r1;

    const eyes = this.pop(0.05);
    const carrot = this.pop(0.4);
    const mouth = this.pop(0.75);
    const buttons = this.pop(1.05);
    const arms = this.pop(1.35);
    const blush = this.pop(1.6);
    const scarf = this.pop(1.9);
    const hat = this.pop(2.3);

    // Kohleaugen
    if (eyes > 0) {
      const rx = r3 * 0.33;
      const ry = r3 * 0.22;
      drawButtonEye(ctx, hx - rx, hy - ry, 2.1, eyes);
      drawButtonEye(ctx, hx + rx, hy - ry, 2.1, eyes);
    }

    // Karottennase
    if (carrot > 0) {
      drawCarrotNose(ctx, hx, hy + r3 * 0.16, r3 * 0.95, carrot, 1);
    }

    // Kohle-Mund als Laecheln
    if (mouth > 0) {
      drawCoalSmile(ctx, hx, hy + r3 * 0.44, r3, mouth, 5);
    }

    // Rouge auf den Wangen
    if (blush > 0) {
      fillEllipse(
        ctx,
        hx - r3 * 0.56,
        hy + r3 * 0.18,
        r3 * 0.18 * blush,
        r3 * 0.11 * blush,
        'rgba(225,135,125,0.35)'
      );
      fillEllipse(
        ctx,
        hx + r3 * 0.56,
        hy + r3 * 0.18,
        r3 * 0.18 * blush,
        r3 * 0.11 * blush,
        'rgba(225,135,125,0.35)'
      );
    }

    // Kohleknoepfe: einer auf der mittleren, zwei auf der unteren Kugel.
    if (buttons > 0) {
      const spots = [
        { x: hx, y: s.b2y + r2 * 0.3 },
        { x: hx, y: s.b1y - r1 * 0.52 },
        { x: hx, y: s.b1y - r1 * 0.1 },
      ];
      for (const spot of spots) {
        drawCoalButton(ctx, spot.x, spot.y, 1.9, buttons);
      }
    }

    // Gegabelte Zweigarme
    if (arms > 0) {
      const len = r2 * 1.32 * arms;
      const sy = my - r2 * 0.08;
      drawTwigArm(ctx, hx - r2 * 0.85, sy, len, arms, -1);
      drawTwigArm(ctx, hx + r2 * 0.85, sy, len, arms, 1);
    }

    // Gepunkteter Schal mit flatterndem Ende.
    if (scarf > 0) {
      const neckY = (hy + r3 * 1.12 + my - r2) * 0.5;
      drawDottedScarf(ctx, hx, neckY, r3, scarf, time, 1);
    }

    // Rote Strickmuetze mit weissem Bommel.
    if (hat > 0) {
      drawKnitCap(ctx, hx, hy, r3, hat, time, 1);
    }

    // Kleiner Glitzer auf der Schneedecke
    const tw = 0.5 + 0.5 * Math.sin(time * 2.2);
    sparkle(ctx, hx - r1 * 0.7, s.groundY - 4, 2.2, 0.35 * tw);
  }
}
