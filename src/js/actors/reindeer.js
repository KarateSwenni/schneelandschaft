import { rand, randInt, TAU } from '../utils.js';
import { fillEllipse, fillPolygon, softShadow, sparkle } from '../draw.js';
import { drawReindeer } from './santa.js';

/**
 * Eine kleine Rentierherde.
 *
 * - `flying = false`: laeuft unten ueber die Schneedecke und hinterlaesst
 *   Hufspuren im Hoehenfeld.
 * - `flying = true`: zieht als lose Gruppe durch den Nachthimmel, mit
 *   leichtem Auf und Ab und einem Glitzerstreifen hinter dem Schlusslicht.
 *
 * Die Herde wird als ein Akteur gefuehrt, damit Regie und Aufraeumen einfach
 * bleiben – die einzelnen Tiere sind nur Unterobjekte.
 */

const COATS = [
  { body: '#6a4a34', dark: '#4c3222', light: '#8a6347' },
  { body: '#5c3d2a', dark: '#41291b', light: '#7b553a' },
  { body: '#75563f', dark: '#563d2c', light: '#98714f' },
];

/** Rentier mit den Hufen auf dem Boden (lokaler Ursprung = Schneeoberflaeche). */
function drawGroundReindeer(ctx, phase, coat) {
  // Beine zuerst, damit der Koerper die Hüftansaetze verdeckt.
  const legs = [
    { x: -17, swing: 0.0 },
    { x: -10, swing: Math.PI },
    { x: 11, swing: Math.PI * 0.55 },
    { x: 18, swing: Math.PI * 1.55 },
  ];
  for (let i = 0; i < legs.length; i++) {
    const l = legs[i];
    const sw = Math.sin(phase + l.swing) * 7;
    ctx.beginPath();
    ctx.moveTo(l.x, -30);
    ctx.quadraticCurveTo(l.x + sw * 0.35, -14, l.x + sw, -1.5);
    ctx.strokeStyle = i % 2 === 0 ? coat.dark : coat.body;
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.stroke();
    fillEllipse(ctx, l.x + sw + 0.6, -1, 2.8, 1.7, '#2e1c12');
  }

  // Schwanz
  fillEllipse(ctx, -24, -35, 4.6, 3.4, coat.light);

  // Koerper
  const g = ctx.createLinearGradient(0, -48, 0, -24);
  g.addColorStop(0, coat.light);
  g.addColorStop(0.55, coat.body);
  g.addColorStop(1, coat.dark);
  ctx.beginPath();
  ctx.ellipse(0, -36, 25, 12, -0.05, 0, TAU);
  ctx.fillStyle = g;
  ctx.fill();

  // heller Bauch
  fillEllipse(ctx, 3, -30, 15, 5, 'rgba(255,240,225,0.16)');

  // Hals
  ctx.beginPath();
  ctx.moveTo(13, -41);
  ctx.quadraticCurveTo(23, -49, 27, -62);
  ctx.lineTo(36, -60);
  ctx.quadraticCurveTo(31, -46, 23, -33);
  ctx.closePath();
  ctx.fillStyle = coat.body;
  ctx.fill();

  // Kopf
  fillEllipse(ctx, 32, -63, 8.6, 5.9, coat.body, -0.3);
  fillEllipse(ctx, 38, -60, 3.9, 2.6, coat.dark, -0.3);
  fillEllipse(ctx, 35, -65, 1.3, 1.3, '#150e0a');

  // Ohren
  fillPolygon(ctx, [[27, -67], [23, -75], [31, -70]], coat.dark);
  fillPolygon(ctx, [[33, -68], [32, -76], [37, -70]], coat.dark);

  // Geweih
  ctx.strokeStyle = '#3a2418';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(27, -68);
  ctx.quadraticCurveTo(22, -78, 16, -83);
  ctx.moveTo(23, -75);
  ctx.lineTo(17, -77);
  ctx.moveTo(20, -79);
  ctx.lineTo(22, -86);
  ctx.moveTo(32, -69);
  ctx.quadraticCurveTo(35, -79, 32, -86);
  ctx.moveTo(33, -78);
  ctx.lineTo(39, -81);
  ctx.stroke();
}

export class ReindeerHerd {
  constructor(scene, fromLeft = Math.random() < 0.5, flying = false) {
    this.scene = scene;
    this.flying = flying;
    this.layer = flying ? 'sky' : 'ground';
    this.dead = false;
    this.t = 0;

    this.dir = fromLeft ? 1 : -1;
    this.x = fromLeft ? -150 : scene.W + 150;
    this.phase = rand(0, 10);

    this.count = flying ? randInt(2, 3) : randInt(3, 4);
    this.speed = flying ? rand(92, 126) : rand(38, 50);
    this.spacing = flying ? rand(58, 74) : rand(64, 84);
    this.baseScale = flying ? rand(1.25, 1.55) : rand(1.0, 1.12);
    this.baseY = flying ? rand(scene.H * 0.15, scene.H * 0.46) : 0;

    this.members = [];
    for (let i = 0; i < this.count; i++) {
      this.members.push({
        index: i,
        phase: rand(0, TAU),
        coat: COATS[i % COATS.length],
        scale: this.baseScale * rand(0.9, 1.06),
        yOff: flying ? rand(-16, 16) : 0,
        stepTimer: rand(0, 0.3),
      });
    }

    // Glitzerstaub hinter dem fliegenden Schlusslicht.
    this.dust = [];
    this.dustTimer = 0;
  }

  memberX(index) {
    return this.x - this.dir * index * this.spacing;
  }

  update(dt, time) {
    this.t += dt;
    this.phase += dt * (this.speed / 8);
    this.x += this.dir * this.speed * dt;

    if (this.flying) {
      this.updateDust(dt, time);
    } else {
      this.leaveHoofprints(dt);
    }

    // Erst fertig, wenn auch das letzte Tier den Bildschirm verlassen hat.
    const tailX = this.memberX(this.members.length - 1);
    if (this.dir > 0 ? tailX > this.scene.W + 160 : tailX < -160) {
      this.dead = true;
    }
  }

  leaveHoofprints(dt) {
    const ground = this.scene.ground;
    if (!ground) return;
    for (const m of this.members) {
      m.stepTimer -= dt;
      if (m.stepTimer > 0) continue;
      m.stepTimer = 0.26 + rand(0, 0.08);
      const mx = this.memberX(m.index);
      if (mx < -20 || mx > this.scene.W + 20) continue;
      this.scene.surfaces.addFootprint(
        ground,
        mx - this.dir * 3,
        0,
        1.15,
        'hoof'
      );
    }
  }

  updateDust(dt, time) {
    this.dustTimer -= dt;
    if (this.dustTimer <= 0) {
      this.dustTimer = rand(0.05, 0.11);
      const last = this.members[this.members.length - 1];
      const mx = this.memberX(last.index);
      const my =
        this.baseY +
        last.yOff +
        Math.sin(time * 1.25 + last.phase + last.index) * 9;
      this.dust.push({
        x: mx - this.dir * 28,
        y: my + rand(-4, 12),
        size: rand(1.6, 3.2),
        life: 0,
        maxLife: rand(0.5, 1.0),
      });
      if (this.dust.length > 90) this.dust.shift();
    }

    for (let i = this.dust.length - 1; i >= 0; i--) {
      const d = this.dust[i];
      d.life += dt;
      d.x -= this.dir * 8 * dt;
      if (d.life >= d.maxLife) this.dust.splice(i, 1);
    }
  }

  draw(ctx, time) {
    if (this.flying) this.drawFlying(ctx, time);
    else this.drawGround(ctx, time);
  }

  drawGround(ctx, time) {
    const surface = this.scene.ground;
    if (!surface) return;

    // Von hinten nach vorne zeichnen, damit das Leittier oben liegt.
    for (let i = this.members.length - 1; i >= 0; i--) {
      const m = this.members[i];
      const mx = this.memberX(m.index);
      if (mx < -130 || mx > this.scene.W + 130) continue;

      const gy = this.scene.groundTop(mx);
      const bob = Math.abs(Math.sin(this.phase + m.phase)) * 1.6;

      ctx.save();
      ctx.translate(mx, gy);
      softShadow(ctx, 0, 0, 30 * m.scale, 5 * m.scale, 0.18);
      ctx.restore();

      ctx.save();
      ctx.translate(mx, gy - bob);
      ctx.scale(this.dir * m.scale, m.scale);
      drawGroundReindeer(ctx, this.phase * 1.6 + m.phase, m.coat);
      ctx.restore();
    }
  }

  drawFlying(ctx, time) {
    // Glitzerstreifen hinter der Gruppe.
    for (const d of this.dust) {
      const k = d.life / d.maxLife;
      sparkle(ctx, d.x, d.y, d.size * (1 - k * 0.5), (1 - k) * 0.8, '#ffe9c2');
    }

    for (let i = this.members.length - 1; i >= 0; i--) {
      const m = this.members[i];
      const mx = this.memberX(m.index);
      if (mx < -170 || mx > this.scene.W + 170) continue;

      const my =
        this.baseY +
        m.yOff +
        Math.sin(time * 1.25 + m.phase + m.index) * 9;

      // Kalter Mondglanz hebt die dunklen Tiere vom Nachthimmel ab.
      const glow = ctx.createRadialGradient(mx, my, 6, mx, my, 64 * m.scale);
      glow.addColorStop(0, 'rgba(206,228,255,0.13)');
      glow.addColorStop(0.55, 'rgba(206,228,255,0.05)');
      glow.addColorStop(1, 'rgba(206,228,255,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(mx, my, 64 * m.scale, 0, TAU);
      ctx.fill();

      ctx.save();
      ctx.translate(mx, my);
      ctx.scale(this.dir * m.scale, m.scale);
      drawReindeer(ctx, 0, 0, time * 7 + m.phase, false);
      ctx.restore();
    }
  }
}
