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

/** Schwarzes Knopfauge mit Glanzpunkt und zwei kleinen Naehlochern. */
function drawButtonEye(ctx, x, y, radius, k) {
  if (k <= 0) return;
  const r = radius * k;
  fillEllipse(ctx, x, y, r, r * 1.08, '#20262e');
  fillEllipse(
    ctx,
    x - r * 0.3,
    y - r * 0.34,
    r * 0.3,
    r * 0.3,
    'rgba(255,255,255,0.82)'
  );
  fillEllipse(ctx, x + r * 0.16, y + r * 0.2, r * 0.12, r * 0.12, '#3b4653');
  fillEllipse(ctx, x - r * 0.36, y + r * 0.28, r * 0.1, r * 0.1, '#3b4653');
}

/** Kohleknopf am Koerper. */
function drawCoalButton(ctx, x, y, radius, k) {
  if (k <= 0) return;
  const r = radius * k;
  fillEllipse(ctx, x, y, r, r * 1.04, '#20262e');
  fillEllipse(
    ctx,
    x - r * 0.25,
    y - r * 0.3,
    r * 0.28,
    r * 0.28,
    'rgba(255,255,255,0.2)'
  );
}

/** Karottennase, die in Blickrichtung zeigt. */
function drawCarrotNose(ctx, x, y, r3, k, dir = 1) {
  if (k <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir * k, k);
  ctx.beginPath();
  ctx.moveTo(0, -3);
  ctx.lineTo(r3 * 0.98, 1.5);
  ctx.lineTo(0, 4);
  ctx.closePath();
  ctx.fillStyle = '#e8862f';
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,80,20,0.45)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  strokeLine(ctx, r3 * 0.12, 0.1, r3 * 0.62, 1.2, 0.55, 'rgba(150,70,15,0.35)');
  ctx.restore();
}

/**
 * Rote Zipfelmütze mit weissem Rand und Bommel. Die Spitze neigt sich leicht
 * und pendelt sanft, damit sie lebendig wirkt.
 */
function drawZipfelCap(ctx, x, hy, r3, k, time, dir = 1) {
  if (k <= 0) return;
  ctx.save();
  ctx.translate(x, hy);
  ctx.scale(dir * k, k);

  const sway = Math.sin(time * 2.1 + 0.6) * 0.08;
  const tipX = r3 * (1.18 + sway);
  const tipY = -r3 * (2.62 + Math.cos(time * 1.7) * 0.06);

  ctx.beginPath();
  ctx.moveTo(-r3 * 0.98, -r3 * 0.42);
  ctx.quadraticCurveTo(-r3 * 0.72, -r3 * 1.6, tipX, tipY);
  ctx.quadraticCurveTo(r3 * 0.68, -r3 * 1.22, r3 * 0.98, -r3 * 0.42);
  ctx.closePath();
  const grad = ctx.createLinearGradient(-r3, -r3 * 2.1, r3, -r3 * 0.4);
  grad.addColorStop(0, '#e65a5a');
  grad.addColorStop(0.5, '#c0392b');
  grad.addColorStop(1, '#8f1f25');
  ctx.fillStyle = grad;
  ctx.fill();

  // Helle Strickkante am Rand.
  fillRoundRect(
    ctx,
    -r3 * 1.02,
    -r3 * 0.64,
    r3 * 2.04,
    r3 * 0.34,
    r3 * 0.17,
    '#f4f8fc'
  );
  fillRoundRect(
    ctx,
    -r3 * 0.9,
    -r3 * 0.56,
    r3 * 0.7,
    r3 * 0.12,
    r3 * 0.06,
    'rgba(210,225,240,0.5)'
  );

  // Bommel an der Spitze.
  fillEllipse(ctx, tipX + r3 * 0.06, tipY - r3 * 0.03, r3 * 0.29, r3 * 0.29, '#f8fbff');
  fillEllipse(
    ctx,
    tipX + r3 * 0.16,
    tipY + r3 * 0.06,
    r3 * 0.12,
    r3 * 0.12,
    'rgba(196,214,230,0.5)'
  );

  ctx.restore();
}

/**
 * Roter, weiss gepunkteter Schal. Das lange Ende flattert nach rechts und
 * bewegt sich leicht mit der Zeit.
 */
function drawDottedScarf(ctx, x, neckY, r3, k, time) {
  if (k <= 0) return;
  ctx.save();
  ctx.translate(x, neckY);
  ctx.scale(k, k);

  const flutter = Math.sin(time * 3.1 + 0.7) * 0.18;

  // Wickel um den Hals.
  fillRoundRect(ctx, -r3 * 0.98, -2.9, r3 * 1.96, 5.8, 2.7, '#c0392b');
  fillRoundRect(
    ctx,
    -r3 * 0.9,
    -2.4,
    r3 * 1.8,
    1.8,
    0.9,
    'rgba(255,255,255,0.16)'
  );

  // Flatterndes Ende nach rechts.
  ctx.beginPath();
  ctx.moveTo(r3 * 0.55, 1.5);
  ctx.bezierCurveTo(
    r3 * 1.3,
    4.5 + flutter * 5,
    r3 * 1.95,
    6.5 - flutter * 4,
    r3 * 2.45,
    12.5 + flutter * 5
  );
  ctx.bezierCurveTo(
    r3 * 2.05,
    15.5 + flutter * 5,
    r3 * 1.35,
    12.5 - flutter * 4,
    r3 * 0.72,
    8.2
  );
  ctx.closePath();
  ctx.fillStyle = '#c0392b';
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,20,30,0.4)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Weisse Punkte auf dem Wickel und dem flatternden Ende.
  for (let i = 0; i < 5; i++) {
    fillEllipse(
      ctx,
      -r3 * 0.74 + i * r3 * 0.37,
      0.1,
      0.72,
      0.72,
      'rgba(255,255,255,0.92)'
    );
  }
  fillEllipse(ctx, r3 * 1.28, 5.4 + flutter * 5, 0.85, 0.85, 'rgba(255,255,255,0.92)');
  fillEllipse(ctx, r3 * 1.78, 8.6 - flutter * 3, 0.8, 0.8, 'rgba(255,255,255,0.92)');
  fillEllipse(ctx, r3 * 2.18, 11.9 + flutter * 4, 0.72, 0.72, 'rgba(255,255,255,0.92)');

  fillEllipse(ctx, -r3 * 0.98, 2.6, 0.55, 0.55, 'rgba(255,255,255,0.9)');
  ctx.restore();
}

/** Kleiner roter Schleifenknoten, der die Schneefrau unterscheidet. */
function drawScarfBow(ctx, x, y, r3, k) {
  if (k <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  fillEllipse(ctx, -r3 * 0.22, 0, r3 * 0.24, r3 * 0.15, '#d94f6a', -0.4);
  fillEllipse(ctx, r3 * 0.22, 0, r3 * 0.24, r3 * 0.15, '#d94f6a', 0.4);
  fillEllipse(ctx, 0, 0, r3 * 0.1, r3 * 0.1, '#b02a3a');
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

    // Knopfaugen
    if (eyes > 0) {
      const rx = r3 * 0.34;
      const ry = r3 * 0.3;
      drawButtonEye(ctx, wx - rx, hy - ry, 2.0, eyes);
      drawButtonEye(ctx, wx + rx, hy - ry, 2.0, eyes);
    }

    // Karottennase zeigt zum Schneemann
    if (carrot > 0) {
      drawCarrotNose(ctx, wx, hy + r3 * 0.22, r3 * 0.92, carrot, dir);
    }

    // Kohle-Mund
    if (mouth > 0) {
      for (let i = 0; i < 5; i++) {
        const a = -0.35 + i * 0.33;
        const mx = wx + Math.sin(a) * r3 * 0.5;
        const myy = hy + r3 * 0.48 + Math.cos(a) * r3 * 0.14;
        fillEllipse(ctx, mx, myy, 1.15 * mouth, 1.15 * mouth, '#20262e');
      }
    }

    // Rouge auf den Wangen
    if (blush > 0) {
      fillEllipse(ctx, wx - r3 * 0.55, hy + r3 * 0.2, r3 * 0.18 * blush, r3 * 0.11 * blush, 'rgba(226,120,140,0.4)');
      fillEllipse(ctx, wx + r3 * 0.55, hy + r3 * 0.2, r3 * 0.18 * blush, r3 * 0.11 * blush, 'rgba(226,120,140,0.4)');
    }

    // Kohleknoepfe
    if (buttons > 0) {
      for (let i = 0; i < 3; i++) {
        drawCoalButton(
          ctx,
          wx,
          my - r2 * 0.28 + i * r2 * 0.34,
          1.9,
          buttons
        );
      }
    }

    // Zweigarme
    if (arms > 0) {
      const len = r2 * 1.25 * arms;
      ctx.strokeStyle = '#5b3b24';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        const sx = wx + side * r2 * 0.85;
        const sy = my - r2 * 0.1;
        const ex = sx + side * len;
        const ey = sy - len * 0.55;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + side * len * 0.5, sy - len * 0.1, ex, ey);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx + side * len * 0.45, sy - len * 0.12);
        ctx.lineTo(sx + side * len * 0.62, sy - len * 0.48);
        ctx.moveTo(sx + side * len * 0.75, sy - len * 0.34);
        ctx.lineTo(sx + side * len * 0.9, sy - len * 0.7);
        ctx.stroke();
      }
    }

    // Gepunkteter Schal, dessen Ende nach rechts flattert.
    if (scarf > 0) {
      const neckY = (hy + r3 + my - r2) * 0.5;
      drawDottedScarf(ctx, wx, neckY, r3, scarf, time);
      drawScarfBow(ctx, wx + r3 * 1.02, neckY + 1.2, r3, scarf);
    }

    // Rote Zipfelmütze mit weissem Bommel
    if (hat > 0) {
      drawZipfelCap(ctx, wx, hy, r3, hat, time, -1);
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
    const arms = this.pop(1.45);
    const scarf = this.pop(1.9);
    const hat = this.pop(2.3);

    // Augen
    if (eyes > 0) {
      const rx = r3 * 0.34;
      const ry = r3 * 0.3;
      drawButtonEye(ctx, hx - rx, hy - ry, 2.1, eyes);
      drawButtonEye(ctx, hx + rx, hy - ry, 2.1, eyes);
    }

    // Karottennase
    if (carrot > 0) {
      drawCarrotNose(ctx, hx, hy + r3 * 0.22, r3 * 0.95, carrot, 1);
    }

    // Mund
    if (mouth > 0) {
      for (let i = 0; i < 5; i++) {
        const a = -0.35 + i * 0.33;
        const x = hx + Math.sin(a) * r3 * 0.5;
        const y = hy + r3 * 0.48 + Math.cos(a) * r3 * 0.14;
        fillEllipse(ctx, x, y, 1.3 * mouth, 1.3 * mouth, '#20262e');
      }
    }

    // Knoepfe
    if (buttons > 0) {
      for (let i = 0; i < 3; i++) {
        drawCoalButton(
          ctx,
          hx,
          my - r2 * 0.28 + i * r2 * 0.34,
          1.9,
          buttons
        );
      }
    }

    // Zweigarme
    if (arms > 0) {
      const len = r2 * 1.25 * arms;
      ctx.strokeStyle = '#5b3b24';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        const sx = hx + side * r2 * 0.85;
        const sy = my - r2 * 0.1;
        const ex = sx + side * len;
        const ey = sy - len * 0.55;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + side * len * 0.5, sy - len * 0.1, ex, ey);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx + side * len * 0.45, sy - len * 0.12);
        ctx.lineTo(sx + side * len * 0.62, sy - len * 0.48);
        ctx.moveTo(sx + side * len * 0.75, sy - len * 0.34);
        ctx.lineTo(sx + side * len * 0.9, sy - len * 0.7);
        ctx.stroke();
      }
    }

    // Gepunkteter Schal, dessen Ende nach rechts flattert.
    if (scarf > 0) {
      const neckY = (hy + r3 + my - r2) * 0.5;
      drawDottedScarf(ctx, hx, neckY, r3, scarf, time);
    }

    // Rote Zipfelmütze mit weissem Bommel.
    if (hat > 0) {
      drawZipfelCap(ctx, hx, hy, r3, hat, time, 1);
    }

    // Kleiner Glitzer auf der Schneedecke
    const tw = 0.5 + 0.5 * Math.sin(time * 2.2);
    sparkle(ctx, hx - r1 * 0.7, s.groundY - 4, 2.2, 0.35 * tw);
  }
}
