import { clamp, rand, TAU } from '../utils.js';
import {
  fillEllipse,
  fillPolygon,
  softShadow,
  strokeLine,
} from '../draw.js';

const GRAVITY = 620;

/**
 * Laeuft eine Fensterkante fuer Pinguine geeignet? Sie brauchen ein inaktives
 * Fenster mit sichtbarer linker und rechter Ecke, damit sie dort hinunterfallen
 * koennen.
 */
export function canHostPenguins(scene, surface) {
  if (!surface || !surface.alive || surface.kind !== 'window') return false;
  if (!surface.inactive) return false;
  if (surface.width < 260) return false;
  if (surface.y < 70 || surface.y > scene.H * 0.86) return false;
  if (surface.x0 < 6 || surface.x1 > scene.W - 24) return false;
  return true;
}

/**
 * Eine kleine Pinguin-Gruppe watschelt auf der Schneekante eines inaktiven
 * Fensters von links nach rechts. An der rechten Ecke purzelt sie auf den
 * Boden und laeuft dort nach links aus dem Bild.
 *
 * Wird das Fenster aktiviert, waehrend die Pinguine noch laufen oder fallen,
 * erschrecken sie und stieben in alle Richtungen davon.
 */
export class PenguinWalk {
  constructor(scene, surface, count) {
    this.scene = scene;
    this.layer = 'ground';
    this.dead = false;
    this.isPenguins = true;
    this.surface = surface;
    this.scale = clamp(scene.H / 1000, 0.8, 1.15);
    this.speed = rand(58, 74);
    this.t = 0;
    this.escaped = false;

    const n = count || (Math.random() < 0.5 ? 2 : 3);
    this.penguins = [];
    const base = surface ? surface.x0 + 12 * this.scale : 0;
    for (let i = 0; i < n; i++) {
      const x = base + i * 26 * this.scale;
      this.penguins.push({
        x,
        y: surface ? surface.topAt(x) : 0,
        state: 'walk',
        dir: 1,
        phase: rand(0, TAU),
        angle: 0,
        spin: 0,
        vx: 0,
        vy: 0,
        fleeDir: 0,
        bounced: false,
        foot: rand(0, 0.25),
        gone: false,
      });
    }
  }

  /** Beginnt den Sturz von der Fensterkante. */
  startFall(penguin) {
    const surface = this.surface;
    const alive = surface && surface.alive;
    penguin.state = 'fall';
    if (alive) {
      penguin.x = clamp(penguin.x, surface.x0, surface.x1 - 3);
      penguin.y = surface.topAt(penguin.x);
      penguin.vx = this.speed * 0.22;
    }
    penguin.vy = 22;
    penguin.spin = rand(-3.2, 3.2);
    penguin.bounced = false;
  }

  /** Fenster wurde aktiviert: die ganze Gruppe stiebt auseinander. */
  checkEscape() {
    if (this.escaped) return;
    const surface = this.surface;
    if (!surface || surface.inactive) return;

    this.escaped = true;
    for (const p of this.penguins) {
      if (p.gone || (p.state !== 'walk' && p.state !== 'fall')) continue;
      p.state = 'flee';
      const angle = rand(0, TAU);
      const power = rand(200, 340);
      p.vx = Math.cos(angle) * power;
      p.vy = Math.sin(angle) * power - 110;
      // Der Aufwaertsimpuls darf den Schwung nie unter ein Minimum druecken,
      // sonst wirken einzelne Pinguine beim Losstieben wie stehengeblieben.
      const burst = Math.hypot(p.vx, p.vy);
      if (burst < 160) {
        const boost = 160 / Math.max(burst, 0.001);
        p.vx *= boost;
        p.vy *= boost;
      }
      p.fleeDir = Math.sign(p.vx) || (Math.random() < 0.5 ? -1 : 1);
      p.spin = rand(-8, 8);
      p.angle = 0;
      p.bounced = false;
      this.puff(p, 4);
    }
  }

  /** Kleine Schneewolke beim Aufprall oder beim Losflitzen. */
  puff(penguin, amount = 7) {
    for (let i = 0; i < amount; i++) {
      this.scene.addPowder(
        penguin.x + rand(-7, 7),
        Math.max(0, penguin.y - rand(0, 3)),
        rand(-45, 45),
        -rand(8, 48),
        rand(0.7, 1.6),
        rand(0.3, 0.7)
      );
    }
  }

  land(penguin) {
    penguin.state = 'ground';
    penguin.vy = 0;
    penguin.vx = 0;
    penguin.angle = 0;
    penguin.bounced = false;
    penguin.dir = this.escaped && penguin.fleeDir ? penguin.fleeDir : -1;
    this.puff(penguin, 6);
  }

  update(dt, time) {
    this.t += dt;
    this.checkEscape();

    let anyAlive = false;
    for (const p of this.penguins) {
      if (p.gone) continue;
      anyAlive = true;
      p.phase += dt * (p.state === 'walk' ? 8 : 14);

      if (p.state === 'walk') {
        const surface = this.surface;
        if (!surface || !surface.alive) {
          this.startFall(p);
          continue;
        }
        p.dir = 1;
        p.x += this.speed * dt;
        const fallX = surface.x1 - 3;
        p.y = surface.topAt(Math.min(p.x, surface.x1));
        if (p.x >= fallX) {
          p.x = fallX;
          this.startFall(p);
        }
      } else if (p.state === 'fall' || p.state === 'flee') {
        p.vy += GRAVITY * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.angle += p.spin * dt;

        const ground = this.scene.groundTop(
          clamp(p.x, -40, this.scene.W + 40)
        );
        if (p.y >= ground && p.vy > 0) {
          p.y = ground;
          if (!p.bounced && p.vy > 220) {
            // Ein kleiner, weicher Aufpraller, dann geht es rennend weiter.
            p.bounced = true;
            p.vy = -p.vy * 0.22;
            p.vx *= 0.7;
            this.puff(p, 5);
          } else {
            this.land(p);
          }
        }
        if (p.x < -90 || p.x > this.scene.W + 90) p.gone = true;
      } else if (p.state === 'ground') {
        p.x += p.dir * (this.escaped ? 175 : 105) * dt;
        p.y = this.scene.groundTop(p.x);
        p.foot -= dt;
        if (p.foot <= 0) {
          p.foot = 0.26;
          this.scene.surfaces.addFootprint(
            this.scene.ground,
            p.x - p.dir * 4,
            0,
            0.55,
            'paw'
          );
        }
        if (p.x < -70 || p.x > this.scene.W + 70) p.gone = true;
      }
    }

    if (!anyAlive) this.dead = true;
  }

  draw(ctx, time) {
    // Schnee und Pinguine eines hinteren Fensters verschwinden hinter den
    // Fenstern, die weiter vorne liegen.
    const surface = this.surface;
    const blockers =
      surface && surface.alive
        ? this.scene.surfaces.blockersFor(surface)
        : [];
    if (blockers.length) {
      ctx.save();
      this.scene.surfaces.clipRectOut(
        ctx,
        0,
        this.scene.W,
        0,
        this.scene.H,
        blockers
      );
      this.drawAll(ctx, time);
      ctx.restore();
    } else {
      this.drawAll(ctx, time);
    }
  }

  drawAll(ctx, time) {
    for (const p of this.penguins) {
      if (p.gone) continue;
      if (p.x < -60 || p.x > this.scene.W + 60) continue;
      this.drawPenguin(ctx, p, time);
    }
  }

  drawPenguin(ctx, p, time) {
    const s = this.scale;
    const grounded = p.state === 'walk' || p.state === 'ground';

    if (grounded) {
      softShadow(ctx, p.x, p.y + 1, 13 * s, 3.8 * s, 0.22);
    }

    const waddle = grounded ? Math.sin(p.phase) : 0;
    const flapping = p.state === 'fall' || p.state === 'flee';
    const face = p.state === 'ground' ? p.dir || -1 : 1;

    ctx.save();
    ctx.translate(p.x, p.y);
    if (!grounded) ctx.rotate(p.angle);
    ctx.rotate(waddle * 0.1);
    ctx.translate(0, -Math.abs(waddle) * 1.2 * s);
    ctx.scale(face * s, s);

    // Wuermchen-Fuesse
    const step = grounded ? Math.sin(p.phase) * 2.2 : 0;
    fillEllipse(ctx, -4 + step, -1.2, 3.3, 1.7, '#e08a2e');
    fillEllipse(ctx, 4 - step, -1.2, 3.3, 1.7, '#e08a2e');
    if (flapping) {
      fillEllipse(ctx, -5, -2.2, 3.4, 1.5, '#d98227');
      fillEllipse(ctx, 5, -2.2, 3.4, 1.5, '#d98227');
    }

    // Schwanz
    fillPolygon(
      ctx,
      [
        [-7.5, -9],
        [-12.5, -4],
        [-7, -2.5],
      ],
      '#1b2430'
    );

    // Koerper
    const body = ctx.createLinearGradient(-7, -24, 8, -4);
    body.addColorStop(0, '#33404e');
    body.addColorStop(0.55, '#202b37');
    body.addColorStop(1, '#141c25');
    ctx.beginPath();
    ctx.ellipse(0, -14.5, 8.8, 12.4, 0, 0, TAU);
    ctx.fillStyle = body;
    ctx.fill();

    // Weisser Bauch
    const belly = ctx.createLinearGradient(0, -23, 0, -3);
    belly.addColorStop(0, '#ffffff');
    belly.addColorStop(1, '#e7f2fb');
    fillEllipse(ctx, 1.1, -13.8, 6.1, 9.4, belly);

    // Flossen
    const flap = flapping
      ? 1.05 + Math.sin(p.phase * 1.8) * 0.18
      : Math.sin(p.phase) * 0.2;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * 8, -16.5);
      ctx.rotate(side * (0.16 + flap));
      fillEllipse(ctx, side * 1.8, 1.5, 3.1, 8.2, '#1b2430');
      ctx.restore();
    }

    // Kopf
    fillEllipse(ctx, 0, -27.2, 7.9, 7.3, '#1b2430');
    fillEllipse(ctx, -2.7, -27.4, 3.3, 4.3, '#f7fbff');
    fillEllipse(ctx, 2.7, -27.4, 3.3, 4.3, '#f7fbff');

    // Knopfaugen
    fillEllipse(ctx, -2.5, -28.2, 1.35, 1.5, '#111820');
    fillEllipse(ctx, 2.5, -28.2, 1.35, 1.5, '#111820');
    fillEllipse(ctx, -2.2, -28.6, 0.45, 0.45, '#ffffff');
    fillEllipse(ctx, 2.8, -28.6, 0.45, 0.45, '#ffffff');

    // Schnabel
    fillPolygon(
      ctx,
      [
        [5.2, -26.2],
        [10.8, -24.7],
        [5.2, -23.1],
      ],
      '#d98227'
    );
    fillPolygon(
      ctx,
      [
        [5.2, -25.4],
        [8.9, -24.6],
        [5.2, -23.8],
      ],
      '#f2b45c'
    );

    // Kalte Wangen
    fillEllipse(ctx, -4.6, -24.9, 2.2, 1.35, 'rgba(226,120,140,0.3)');
    fillEllipse(ctx, 4.6, -24.9, 2.2, 1.35, 'rgba(226,120,140,0.3)');

    // Bewegungsstriche beim Fliehen
    if (p.state === 'flee') {
      strokeLine(ctx, -15, -10, -25, -14, 1.2, 'rgba(222,242,255,0.68)');
      strokeLine(ctx, -14, -18, -26, -20, 1.0, 'rgba(222,242,255,0.5)');
      strokeLine(ctx, 14, -8, 24, -12, 1.1, 'rgba(222,242,255,0.6)');
    }

    ctx.restore();
  }
}
