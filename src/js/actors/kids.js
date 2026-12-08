import { clamp, easeInOutCubic, rand } from '../utils.js';
import {
  STUMBLE_HEIGHT,
  angelSweep,
  drawKid,
  drawSnowAngelImprint,
  fallLying,
  stepKidFall,
} from './kid-figure.js';

const PALETTES = [
  { color: '#c0392b', hat: '#7d1f18', scarf: '#f0c76a' },
  { color: '#2a7f8f', hat: '#17515c', scarf: '#f2f6fa' },
  { color: '#3d6b3a', hat: '#274a26', scarf: '#e7b95c' },
  { color: '#8e4a9e', hat: '#5f2f6b', scarf: '#f6e2a8' },
];

// Damit die Kinder nicht direkt am Bildrand stolpern.
const EDGE_MARGIN = 50;

/**
 * Zwei Kinder spazieren ueber die verschneite Erde. Ueber mindestens 5 mm
 * hohe Schneehaufen stolpern sie, machen einen Schneeengel, jubeln und
 * laufen danach weiter. Die Abdruecke bleiben noch eine Weile liegen.
 */
export class KidsStroll {
  constructor(scene, direction) {
    this.scene = scene;
    this.layer = 'ground';
    this.dead = false;
    this.isKidsStroll = true;

    this.scale = clamp(scene.H / 1000, 0.78, 1.25);
    this.dir = direction > 0 ? 1 : -1;
    this.speed = rand(44, 58);
    this.headX = this.dir > 0 ? -80 : scene.W + 80;
    this.t = 0;
    this.angels = [];

    // Zwei Kinder mit unterschiedlichen Farben, leicht versetzt hintereinander.
    const first = Math.floor(rand(0, PALETTES.length));
    let second = Math.floor(rand(0, PALETTES.length - 1));
    if (second >= first) second++;
    const picks = [PALETTES[first], PALETTES[second]];

    this.kids = picks.map((pal, i) => ({
      x: this.headX - this.dir * i * rand(28, 40),
      behind: i * rand(28, 40),
      dir: this.dir,
      phase: rand(0, 6),
      color: pal.color,
      hat: pal.hat,
      scarf: pal.scarf,
      walk: true,
      fall: null,
      catchUp: false,
      cooldown: 0,
      stumbleJump: 0,
      jump: 0,
    }));
  }

  /** Sind die Kinder gerade auf dem Bildschirm unterwegs? */
  isActive() {
    return this.kids.some(
      (k) => k.fall || (k.x > -40 && k.x < this.scene.W + 40)
    );
  }

  startFall(kid) {
    const dir = kid.dir >= 0 ? 1 : -1;
    kid.fall = { t: 0, phase: 'fall', x: kid.x, dir };
    kid.catchUp = false;
    kid.walk = false;

    this.angels.push({
      x: kid.x,
      y: this.scene.groundTop(kid.x),
      dir,
      age: 0,
      scale: this.scale,
    });
  }

  update(dt, time) {
    this.t += dt;

    // Solange ein Kind am Boden liegt, wartet die Gruppe geduldig.
    const waiting = this.kids.some((k) => k.fall);
    if (!waiting) {
      this.headX += this.dir * this.speed * dt;
    }

    for (const kid of this.kids) {
      kid.cooldown = Math.max(0, kid.cooldown - dt);
      kid.stumbleJump = 0;

      if (kid.fall) {
        if (!stepKidFall(kid, dt, this.scale)) {
          kid.fall = null;
          kid.catchUp = true;
          kid.cooldown = rand(10, 17);
        }
      } else {
        const target = this.headX - this.dir * kid.behind;

        if (kid.catchUp) {
          const dx = target - kid.x;
          const step = 180 * dt;
          if (Math.abs(dx) <= step) {
            kid.x = target;
            kid.catchUp = false;
          } else {
            kid.x += Math.sign(dx) * step;
            kid.dir = Math.sign(dx);
          }
          kid.walk = true;
        } else if (!waiting) {
          kid.x = target;
          kid.dir = this.dir;
          kid.walk = true;
        } else {
          kid.walk = false;
        }

        // Ueber einen mindestens 5 mm hohen Schneehaufen stolpern.
        if (
          kid.cooldown <= 0 &&
          kid.x > EDGE_MARGIN &&
          kid.x < this.scene.W - EDGE_MARGIN &&
          this.scene.surfaces.pileHeightAt(kid.x) >= STUMBLE_HEIGHT
        ) {
          this.startFall(kid);
        }
      }

      kid.phase += dt * (kid.walk ? 8 : 2);
      kid.jump = kid.stumbleJump || 0;
    }

    // Schneeengel-Abdruecke altern langsam.
    for (let i = this.angels.length - 1; i >= 0; i--) {
      const a = this.angels[i];
      a.age += dt;
      if (a.age > 45) this.angels.splice(i, 1);
    }

    const anyKidVisible = this.kids.some(
      (k) => k.x > -70 && k.x < this.scene.W + 70
    );
    const headGone =
      this.dir > 0 ? this.headX > this.scene.W + 220 : this.headX < -220;
    if (!anyKidVisible && headGone && this.angels.length === 0) {
      this.dead = true;
    }
  }

  draw(ctx, time) {
    // Abdruecke liegen unter den Kindern im Schnee.
    for (const a of this.angels) {
      const p = clamp((a.age - 0.35) / 1.1, 0, 1);
      if (p > 0) drawSnowAngelImprint(ctx, a, p);
    }

    for (const kid of this.kids) {
      if (kid.x < -80 || kid.x > this.scene.W + 80) continue;

      const groundY = this.scene.groundTop(kid.x);
      const f = kid.fall;

      if (f && f.phase !== 'cheer') {
        const angle = easeInOutCubic(clamp(fallLying(f), 0, 1));
        ctx.save();
        ctx.translate(kid.x, groundY - 2);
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
            angelSweep: angelSweep(f),
          },
          this.scale
        );
        ctx.restore();
      } else {
        drawKid(
          ctx,
          kid.x,
          groundY - (kid.jump || 0),
          kid,
          {
            push: 0,
            cheer: f && f.phase === 'cheer' ? 1 : 0,
          },
          this.scale
        );
      }
    }
  }
}
