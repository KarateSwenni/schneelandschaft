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
  softShadow,
  sparkle,
  strokeLine,
} from '../draw.js';
import { drawKid } from './kid-figure.js';
import { ADULT_SCALE, drawAdult } from './snowman.js';

/**
 * Erwachsene stellen rechts unten einen Tannenbaum auf. Spaeter kommen die
 * Kinder dazu, gemeinsam wird der Baum mit rot-goldenen Kugeln, Baendern und
 * einer warmweissen Lichterkette geschmueckt und ein goldener Stern auf die
 * Spitze gesetzt. Danach spielen die Kinder im Schnee, waehrend die
 * Erwachsenen Geschenke in verschiedenen Groessen darunter legen.
 *
 * Alle Zeiten sind Sekunden seit dem Erscheinen des Baumes.
 */
const T = {
  arrive: 2.6,
  place: 4.2,
  cheer: 6.6,

  // Nach dem Aufstellen bleiben die Erwachsenen am Baum. Die Kinder kommen
  // langsam und versetzt dazu, erst danach wird gemeinsam geschmueckt.
  kidsStart: 8.0,
  kidsArrive: 20.0,
  decorate: 20.5,
  ribbon: 21.5,
  lights: 23.5,
  star: 30.0,
  play: 33.0,
  gifts: 36.0,
  giftsEnd: 47.0,
  grownupsLeave: 52.0,
  kidsLeave: 56.0,
  end: 60.0,

  linger: 240,
  fade: 14,
};

const TREE_HEIGHT = 168;
const TREE_HALF = 66;

const BALL_COLORS = ['#c0392b', '#e6b33a', '#b02a33', '#f2c14e'];
const GIFT_COLORS = [
  '#c0392b',
  '#2a7f8f',
  '#e0b64e',
  '#7d3b46',
  '#3d6b8e',
  '#8e4a9e',
];
const GIFT_RIBBONS = ['#f2c14e', '#f6f9fc', '#e8b04a'];

function starPath(ctx, x, y, outer, inner, points = 5) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export class ChristmasTree {
  constructor(scene) {
    this.scene = scene;
    this.layer = 'ground';
    this.dead = false;
    this.isChristmasTree = true;

    this.scale = clamp(scene.H / 1000, 0.8, 1.2);
    this.treeX = scene.W - 145 * this.scale;
    this.treeHalf = TREE_HALF;
    this.treeHeight = TREE_HEIGHT;

    this.t = 0;
    this.treeGrow = 0;
    this.treeTilt = 0;
    this.placedPuff = false;
    this.sequenceDone = false;
    this.linger = 0;
    this.fade = 0;

    this.decorated = false;
    this.starOnTop = false;
    this.kidsDecorating = false;
    this.kidsPlaying = false;
    this.ornamentsRevealed = 0;
    this.giftsPlaced = 0;

    this.snowPuffTimer = 0;

    this.adults = [
      {
        x: -110,
        dir: 1,
        phase: rand(0, 6),
        color: '#34507b',
        hat: '#1d2b45',
        scarf: '#e0b64e',
        walk: true,
        push: false,
        cheer: false,
      },
      {
        x: scene.W + 110,
        dir: -1,
        phase: rand(0, 6),
        color: '#7d3b46',
        hat: '#4b2027',
        scarf: '#f0e4d0',
        walk: true,
        push: false,
        cheer: false,
      },
    ];

    this.kids = [
      {
        x: -200,
        dir: 1,
        phase: rand(0, 6),
        color: '#c0392b',
        hat: '#7d1f18',
        scarf: '#f0c76a',
        walk: true,
        push: false,
        cheer: false,
        jump: 0,
      },
      {
        x: -280,
        dir: 1,
        phase: rand(0, 6),
        color: '#2a7f8f',
        hat: '#17515c',
        scarf: '#f2f6fa',
        walk: true,
        push: false,
        cheer: false,
        jump: 0,
      },
    ];

    this.ornaments = this.makeOrnaments();
    this.lights = this.makeLights();
    this.ribbons = [
      { color: '#e6b33a', phase: 0.0 },
      { color: '#c0392b', phase: 1.7 },
    ];
    this.gifts = this.makeGifts();
  }

  makeOrnaments() {
    const out = [];
    for (let i = 0; i < 20; i++) {
      const u = 0.12 + (i / 19) * 0.7 + rand(-0.012, 0.012);
      const spread = TREE_HALF * u * 0.8;
      out.push({
        u,
        dx: rand(-spread, spread),
        r: 2.5 + (i % 3) * 0.5 + rand(0, 0.7),
        color: BALL_COLORS[i % BALL_COLORS.length],
        reveal: T.decorate + 0.2 + i * 0.32,
      });
    }
    return out;
  }

  makeLights() {
    const out = [];
    const count = 32;
    for (let i = 0; i < count; i++) {
      const u = 0.1 + (i / (count - 1)) * 0.72;
      const spread = TREE_HALF * u * 0.88;
      const angle = u * TAU * 2.5 + 0.5;
      out.push({
        u,
        dx: Math.sin(angle) * spread,
        phase: i * 1.7,
        reveal: T.lights + 0.2 + i * 0.08,
      });
    }
    return out;
  }

  makeGifts() {
    const slots = [-80, -52, -22, 12, 44, 76];
    return slots.map((slot, i) => ({
      dx: slot + rand(-4, 4),
      w: rand(15, 29),
      h: rand(12, 23),
      color: GIFT_COLORS[i % GIFT_COLORS.length],
      ribbon: GIFT_RIBBONS[i % GIFT_RIBBONS.length],
      tilt: rand(-0.09, 0.09),
      delay: T.gifts + 0.5 + i * 1.8,
    }));
  }

  groundTop(x) {
    return this.scene.groundTop(x);
  }

  /** Laeuft die Szene noch mit Menschen am Baum? */
  isActive() {
    return this.t < T.end;
  }

  /** Kind laeuft mit begrenzter Geschwindigkeit zu einem Ziel. */
  stepPerson(person, targetX, dt, speed) {
    const dx = targetX - person.x;
    const step = speed * dt;
    if (Math.abs(dx) <= step) {
      person.x = targetX;
      person.walk = false;
    } else {
      person.x += Math.sign(dx) * step;
      person.dir = Math.sign(dx);
      person.walk = true;
    }
  }

  update(dt, time) {
    this.t += dt;
    const t = this.t;
    const s = this.scale;

    this.sequenceDone = t >= T.end;
    if (this.sequenceDone) {
      this.linger += dt;
      if (this.linger > T.linger) {
        this.fade = Math.min(1, (this.linger - T.linger) / T.fade);
      }
      if (this.fade >= 1) this.dead = true;
    }

    const placeStart = T.place - 0.9;
    const placeP = clamp((t - placeStart) / 1.6, 0, 1);
    this.treeGrow = placeP <= 0 ? 0 : Math.max(0.05, easeOutBack(placeP));
    this.treeTilt =
      placeP > 0 && placeP < 1
        ? Math.sin(placeP * Math.PI * 3) * 0.07 * (1 - placeP)
        : 0;

    // Beim Hinstellen wirbelt eine kleine Schneewolke am Stamm auf.
    if (placeP >= 1 && !this.placedPuff) {
      this.placedPuff = true;
      for (let i = 0; i < 16; i++) {
        this.scene.addPowder(
          this.treeX + rand(-42, 42) * s,
          this.groundTop(this.treeX) - rand(1, 8),
          rand(-65, 65),
          -rand(25, 95),
          rand(0.5, 1.5),
          rand(0.4, 0.9)
        );
      }
    }
    this.decorated = t >= T.star;
    this.starOnTop = t >= T.star;
    this.kidsDecorating = t >= T.kidsArrive && t < T.play;
    this.kidsPlaying = t >= T.play && t < T.end;
    this.ornamentsRevealed = this.ornaments.filter(
      (o) => t >= o.reveal
    ).length;
    this.giftsPlaced = this.gifts.filter((g) => t >= g.delay).length;

    const aA = this.adults[0];
    const aB = this.adults[1];
    const kA = this.kids[0];
    const kB = this.kids[1];

    for (const p of [...this.adults, ...this.kids]) {
      p.push = false;
      p.cheer = false;
      p.jump = 0;
    }

    // --- Erwachsene -------------------------------------------------------
    if (t < T.arrive) {
      const p = easeOutCubic(t / T.arrive);
      aA.x = lerp(-110, this.treeX - 52 * s, p);
      aB.x = lerp(this.scene.W + 110, this.treeX + 52 * s, p);
      aA.dir = 1;
      aB.dir = -1;
      aA.walk = true;
      aB.walk = true;
    } else if (t < T.kidsArrive) {
      // Nach dem Aufstellen bleiben beide beim Baum und warten auf die
      // Kinder. Zum Jubeln heben sie kurz die Arme, danach schauen sie
      // erwartungsvoll nach links, wo die Kinder herankommen.
      const pushing = t >= T.place - 0.9 && t < T.cheer;
      const shuffle = pushing ? Math.sin(t * 3.6) * 2 * s : 0;
      const settle = easeInOutCubic(
        clamp((t - T.cheer - 2.4) / 2.6, 0, 1)
      );
      const waiting = t >= T.cheer + 2.4;
      const swayA = waiting ? Math.sin(t * 0.9) * 2.2 * s : 0;
      const swayB = waiting ? Math.cos(t * 0.8 + 0.6) * 2.2 * s : 0;
      aA.x =
        lerp(this.treeX - 52 * s, this.treeX - 64 * s, settle) -
        shuffle +
        swayA;
      aB.x =
        lerp(this.treeX + 52 * s, this.treeX + 60 * s, settle) +
        shuffle +
        swayB;
      aA.dir = waiting ? -1 : 1;
      aB.dir = -1;
      aA.push = pushing;
      aB.push = pushing;
      aA.cheer = t >= T.cheer && t < T.cheer + 2.4;
      aB.cheer = aA.cheer;
      aA.walk = false;
      aB.walk = false;
    } else if (t < T.grownupsLeave) {
      if (t < T.gifts) {
        // Gemeinsam mit den Kindern schmuecken.
        const p = easeInOutCubic(
          clamp((t - T.kidsArrive) / 1.8, 0, 1)
        );
        const offA = lerp(64, 68, p);
        const offB = lerp(60, 55, p);
        const shuffle = Math.sin(t * 3.1) * 1.6 * s;
        aA.x = this.treeX - offA * s - shuffle;
        aB.x = this.treeX + offB * s + shuffle;
        aA.dir = 1;
        aB.dir = -1;
        aA.push = t >= T.decorate;
        aB.push = t >= T.decorate;
        aA.cheer = t >= T.star && t < T.star + 2.4;
        aB.cheer = aA.cheer;
        aA.walk = false;
        aB.walk = false;
      } else {
        const gp = t - T.gifts;
        aA.x = this.treeX - (72 + Math.sin(gp * 1.2) * 10) * s;
        aB.x = this.treeX + (55 + Math.cos(gp * 1.1) * 9) * s;
        aA.dir = 1;
        aB.dir = -1;
        aA.push = true;
        aB.push = true;
        aA.walk = true;
        aB.walk = true;
      }
    } else {
      const p = clamp(
        (t - T.grownupsLeave) / (T.end - T.grownupsLeave),
        0,
        1
      );
      const e = easeInOutCubic(p);
      aA.x = lerp(this.treeX - 72 * s, -140, e);
      aB.x = lerp(this.treeX + 55 * s, this.scene.W + 140, e);
      aA.dir = -1;
      aB.dir = 1;
      aA.walk = p < 1;
      aB.walk = p < 1;
    }

    // --- Kinder -----------------------------------------------------------
    if (t < T.kidsStart) {
      kA.x = -200;
      kB.x = -280;
      kA.dir = 1;
      kB.dir = 1;
      kA.walk = false;
      kB.walk = false;
    } else if (t < T.kidsArrive) {
      // Die Kinder kommen langsam und versetzt von links zum Baum. Die
      // Erwachsenen warten in der Zwischenzeit dort auf sie.
      const speedA = 90 + this.scene.W * 0.03;
      const speedB = 80 + this.scene.W * 0.026;
      this.stepPerson(kA, this.treeX - 140 * s, dt, speedA);
      this.stepPerson(kB, this.treeX - 105 * s, dt, speedB);
      kA.dir = 1;
      kB.dir = 1;
    } else if (t < T.play) {
      // Gemeinsam schmuecken: die Kinder ruecken langsam an ihre Plaetze
      // links vom Baum und wippen im Takt.
      const pushing = t >= T.decorate && t < T.star;
      const shuffle = pushing ? Math.sin(t * 3.4) * 2.2 * s : 0;
      this.stepPerson(kA, this.treeX - 140 * s - shuffle, dt, 140);
      this.stepPerson(kB, this.treeX - 105 * s + shuffle, dt, 125);
      kA.dir = 1;
      kB.dir = 1;
      kA.push = pushing;
      kB.push = pushing;
      const cheering = t >= T.star && t < T.star + 2;
      kA.cheer = pushing || cheering;
      kB.cheer = kA.cheer;
      if (cheering) {
        kA.jump = Math.abs(Math.sin((t - T.star) * 8)) * 5 * s;
        kB.jump = Math.abs(Math.sin((t - T.star) * 8 + 1.2)) * 5 * s;
      }
    } else if (t < T.kidsLeave) {
      const pt = t - T.play;
      this.stepPerson(
        kA,
        this.treeX - (175 + Math.sin(pt * 1.15) * 65) * s,
        dt,
        135
      );
      this.stepPerson(
        kB,
        this.treeX - (118 + Math.sin(pt * 1.0 + 2.2) * 55) * s,
        dt,
        120
      );
      kA.jump = Math.abs(Math.sin(pt * 5.2)) * 6 * s;
      kB.jump = Math.abs(Math.sin(pt * 4.7 + 1.3)) * 6 * s;
      kA.cheer = Math.sin(pt * 2.3) > 0.9 ? 1 : 0;
      kB.cheer = Math.sin(pt * 2.0 + 1.1) > 0.9 ? 1 : 0;
    } else if (t < T.end) {
      this.stepPerson(kA, -220, dt, 190);
      this.stepPerson(kB, -300, dt, 190);
      kA.dir = -1;
      kB.dir = -1;
    } else {
      kA.x = -220;
      kB.x = -300;
      kA.walk = false;
      kB.walk = false;
    }

    for (const p of [...this.adults, ...this.kids]) {
      p.phase += dt * (p.walk ? 8 : 2);
    }

    // Beim Spielen wirbeln die Kinder ein wenig Schnee auf.
    if (this.kidsPlaying) {
      this.snowPuffTimer -= dt;
      if (this.snowPuffTimer <= 0) {
        this.snowPuffTimer = rand(0.08, 0.22);
        const kid = Math.random() < 0.5 ? kA : kB;
        this.scene.addPowder(
          kid.x + rand(-5, 5),
          this.groundTop(kid.x) - rand(0, 4),
          rand(-25, 25),
          -rand(10, 50),
          rand(0.7, 1.6),
          rand(0.3, 0.6)
        );
      }
    }
  }

  draw(ctx, time) {
    const baseY = this.groundTop(this.treeX);

    ctx.save();
    if (this.fade > 0) {
      ctx.globalAlpha = Math.max(0, 1 - this.fade);
      ctx.translate(0, this.fade * 24);
    }

    if (this.treeGrow > 0) {
      softShadow(
        ctx,
        this.treeX,
        baseY + 2,
        this.treeHalf * this.scale * 1.4,
        9 * this.scale,
        0.2
      );

      ctx.save();
      ctx.translate(this.treeX, baseY);
      ctx.rotate(this.treeTilt);
      ctx.scale(
        this.scale * this.treeGrow,
        this.scale * this.treeGrow
      );
      this.drawTreeShape(ctx, time);
      this.drawDecorations(ctx, time);
      ctx.restore();
    }

    this.drawGifts(ctx);
    this.drawPeople(ctx, time);

    // Funken um den Stern und die frisch gesetzten Geschenke.
    if (this.t >= T.star && this.t < T.star + 5) {
      const topY =
        baseY - (this.treeHeight + 8) * this.scale * this.treeGrow;
      const k = (this.t - T.star) / 5;
      for (let i = 0; i < 6; i++) {
        const a = time * 1.8 + i * 1.1;
        sparkle(
          ctx,
          this.treeX + Math.cos(a) * (14 + i * 5) * this.scale,
          topY + Math.sin(a * 1.4) * (10 + i * 2) * this.scale,
          2 + (i % 2),
          0.55 * (1 - k) + 0.1,
          i % 2 ? '#ffffff' : '#f6d77a'
        );
      }
    }

    ctx.restore();
  }

  drawTreeShape(ctx, time) {
    const tiers = [
      { y: -6, h: 64, w: 64, light: '#2e7d4c', dark: '#1e5536' },
      { y: -44, h: 58, w: 54, light: '#348a55', dark: '#225f3b' },
      { y: -80, h: 52, w: 43, light: '#3b9860', dark: '#276845' },
      { y: -114, h: 52, w: 31, light: '#42a56a', dark: '#2b724c' },
    ];

    // Stamm
    fillRoundRect(ctx, -5.5, -18, 11, 20, 3, '#6b4a2b');
    fillRoundRect(ctx, -3.5, -18, 3, 20, 1.5, '#8a6239');

    for (const tier of tiers) {
      const grad = ctx.createLinearGradient(
        0,
        tier.y - tier.h,
        0,
        tier.y
      );
      grad.addColorStop(0, tier.light);
      grad.addColorStop(1, tier.dark);

      ctx.beginPath();
      ctx.moveTo(0, tier.y - tier.h);
      ctx.quadraticCurveTo(
        -tier.w * 0.52,
        tier.y - tier.h * 0.42,
        -tier.w,
        tier.y
      );
      ctx.quadraticCurveTo(-tier.w * 0.38, tier.y + 4, 0, tier.y - 2);
      ctx.quadraticCurveTo(
        tier.w * 0.38,
        tier.y + 4,
        tier.w,
        tier.y
      );
      ctx.quadraticCurveTo(
        tier.w * 0.52,
        tier.y - tier.h * 0.42,
        0,
        tier.y - tier.h
      );
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // Schnee auf den unteren Zweigen
      ctx.strokeStyle = 'rgba(245,250,255,0.62)';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-tier.w * 0.92, tier.y - 1);
      ctx.quadraticCurveTo(-tier.w * 0.3, tier.y + 3, 0, tier.y - 1);
      ctx.quadraticCurveTo(tier.w * 0.3, tier.y + 3, tier.w * 0.92, tier.y - 1);
      ctx.stroke();

      // Ein paar Schneehauben an den Spitzen
      fillEllipse(
        ctx,
        -tier.w * 0.82,
        tier.y - 2,
        tier.w * 0.12,
        2.1,
        'rgba(255,255,255,0.86)'
      );
      fillEllipse(
        ctx,
        tier.w * 0.82,
        tier.y - 2,
        tier.w * 0.12,
        2.1,
        'rgba(255,255,255,0.86)'
      );
    }

    // Ganz leichter Glanz auf der linken Seite
    const glow = 0.22 + 0.08 * Math.sin(time * 1.4);
    const shine = ctx.createLinearGradient(0, -160, 0, -10);
    shine.addColorStop(0, `rgba(255,255,255,${glow * 0.6})`);
    shine.addColorStop(0.5, `rgba(255,255,255,${glow})`);
    shine.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shine;
    ctx.beginPath();
    ctx.moveTo(0, -166);
    ctx.quadraticCurveTo(-30, -90, -54, -8);
    ctx.quadraticCurveTo(-20, -6, 0, -10);
    ctx.closePath();
    ctx.fill();
  }

  drawDecorations(ctx, time) {
    const t = this.t;
    const top = -this.treeHeight;

    // Bänder als goldene und rote Schleifen um den Baum.
    const ribbonP = clamp((t - T.ribbon) / 2.2, 0, 1);
    if (ribbonP > 0) {
      for (const ribbon of this.ribbons) {
        this.drawRibbon(ctx, ribbon.color, ribbon.phase, ribbonP);
      }
    }

    // Warmweise Lichterkette.
    for (const light of this.lights) {
      if (t < light.reveal) continue;
      const x = light.dx;
      const y = top + light.u * this.treeHeight;
      const blink = 0.68 + 0.32 * Math.sin(time * 3.1 + light.phase);
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 7.5);
      glow.addColorStop(0, `rgba(255,244,205,${0.92 * blink})`);
      glow.addColorStop(0.35, `rgba(255,216,135,${0.38 * blink})`);
      glow.addColorStop(1, 'rgba(255,205,100,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, 7.5, 0, TAU);
      ctx.fill();
      fillEllipse(ctx, x, y, 1.7, 1.7, '#fff6d8');
    }

    // Rot-goldene Kugeln.
    for (const o of this.ornaments) {
      if (t < o.reveal) continue;
      const p = easeOutBack(clamp((t - o.reveal) / 0.42, 0, 1));
      if (p <= 0) continue;
      const x = o.dx;
      const y = top + o.u * this.treeHeight;
      const r = o.r * p;

      strokeLine(ctx, x, y - r, x, y - r - 2.2, 0.7, 'rgba(230,180,80,0.8)');
      fillEllipse(ctx, x, y, r, r, o.color);
      fillEllipse(
        ctx,
        x - r * 0.3,
        y - r * 0.34,
        r * 0.3,
        r * 0.3,
        'rgba(255,255,255,0.8)'
      );
    }

    // Goldener Stern auf der Spitze.
    if (t >= T.star) {
      const p = easeOutBack(clamp((t - T.star) / 0.7, 0, 1));
      if (p > 0) {
        const y = top - 5;
        const r = 10 * p;
        const pulse = 0.55 + 0.45 * Math.sin(time * 2.4);
        const glow = ctx.createRadialGradient(0, y, 0, 0, y, 28 * p);
        glow.addColorStop(0, `rgba(255,225,120,${0.5 + 0.3 * pulse})`);
        glow.addColorStop(0.45, `rgba(255,205,80,${0.22 + 0.12 * pulse})`);
        glow.addColorStop(1, 'rgba(255,195,60,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, y, 28 * p, 0, TAU);
        ctx.fill();

        starPath(ctx, 0, y, r, r * 0.45);
        ctx.fillStyle = '#f6c945';
        ctx.fill();
        ctx.strokeStyle = '#d79b1e';
        ctx.lineWidth = 1;
        ctx.stroke();
        fillEllipse(ctx, -r * 0.25, y - r * 0.25, r * 0.18, r * 0.18, '#fff6cd');
      }
    }
  }

  drawRibbon(ctx, color, phase, progress) {
    const steps = 40;
    const count = Math.max(2, Math.floor(steps * progress));
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.shadowColor = color;
    ctx.shadowBlur = 4;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const u = 0.1 + (i / (steps - 1)) * 0.74;
      const spread = TREE_HALF * u * 0.9;
      const angle = u * TAU * 2.2 + phase;
      const x = Math.sin(angle) * spread;
      const y = -this.treeHeight + u * this.treeHeight;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  drawGifts(ctx) {
    for (const gift of this.gifts) {
      if (this.t < gift.delay) continue;
      const p = clamp((this.t - gift.delay) / 0.45, 0, 1);
      if (p <= 0) continue;
      const pop = easeOutBack(p);
      const x = this.treeX + gift.dx * this.scale;
      const y = this.groundTop(x) + 1;

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(this.scale * pop, this.scale * pop);
      ctx.rotate(gift.tilt);

      softShadow(ctx, 0, 0, gift.w * 0.65, 3, 0.18);
      fillRoundRect(
        ctx,
        -gift.w / 2,
        -gift.h,
        gift.w,
        gift.h,
        2.5,
        gift.color
      );
      fillRoundRect(
        ctx,
        -gift.w / 2,
        -gift.h,
        gift.w,
        3,
        1.5,
        'rgba(255,255,255,0.22)'
      );
      fillRoundRect(
        ctx,
        -gift.w * 0.12,
        -gift.h,
        gift.w * 0.24,
        gift.h,
        1.2,
        gift.ribbon
      );
      fillRoundRect(
        ctx,
        -gift.w / 2,
        -gift.h * 0.55,
        gift.w,
        3,
        1,
        gift.ribbon
      );
      fillEllipse(
        ctx,
        -gift.w * 0.12,
        -gift.h,
        2.6,
        1.7,
        gift.ribbon,
        -0.55
      );
      fillEllipse(
        ctx,
        gift.w * 0.12,
        -gift.h,
        2.6,
        1.7,
        gift.ribbon,
        0.55
      );
      fillEllipse(ctx, 0, -gift.h, 1.5, 1.5, '#f6d77a');
      ctx.restore();
    }
  }

  drawPeople(ctx, time) {
    for (const adult of this.adults) {
      if (adult.x < -160 || adult.x > this.scene.W + 160) continue;
      drawAdult(
        ctx,
        adult.x,
        this.groundTop(adult.x),
        adult,
        { push: adult.push ? 1 : 0, cheer: adult.cheer ? 1 : 0 },
        this.scale * ADULT_SCALE
      );
    }

    for (const kid of this.kids) {
      if (kid.x < -160 || kid.x > this.scene.W + 160) continue;
      drawKid(
        ctx,
        kid.x,
        this.groundTop(kid.x) - (kid.jump || 0),
        kid,
        { push: kid.push ? 1 : 0, cheer: kid.cheer ? 1 : 0 },
        this.scale
      );
    }
  }
}
