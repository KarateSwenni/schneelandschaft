import { SnowSystem } from './snow.js';
import { SurfaceManager } from './surfaces.js';
import { Scenery } from './scenery.js';
import { Director } from './director.js';
import { rand, TAU } from './utils.js';

/**
 * Die komplette Szene: Schnee, Kanten, Atmosphaere, Figuren und Regie.
 * Zeichnet in fester Reihenfolge, damit die Tiefenwirkung stimmt.
 */
export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });

    this.W = 1;
    this.H = 1;
    this.dpr = 1;
    this.time = 0;

    this.actors = [];
    this.powder = [];
    this.smoke = [];
    this.ice = [];

    this.surfaces = new SurfaceManager(this);
    this.snow = new SnowSystem(this);
    this.scenery = new Scenery();
    this.director = new Director(this);

    this.wind = 10;
    this.windTime = 0;
    this.gust = { active: false, strength: 0, t: 0, duration: 1, dir: 1 };

    // Schneefall an/aus (steuert auch, ob im Hintergrund weiter simuliert wird).
    this.enabled = true;
  }

  get ground() {
    return this.surfaces.ground;
  }

  resize(width, height, dpr) {
    this.W = Math.max(1, width);
    this.H = Math.max(1, height);
    this.dpr = dpr;

    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.lineJoin = 'round';

    this.surfaces.reset(this.W, this.H);
    this.snow.resize(this.W, this.H);
    this.scenery.resize(this.W, this.H, dpr);
    this.ice.length = 0;
  }

  applySettings(settings) {
    this.enabled = settings.enabled !== false;
    this.snow.setIntensity(settings.intensity || 1);
    this.scenery.setIntensity(this.snow.intensity);
    this.director.applyEffects(settings.effects || {});
    this.scenery.applySettings(settings.sky || {});
  }

  setWindows(payload) {
    this.surfaces.setWindows(payload, this.W);
  }

  addActor(actor) {
    this.actors.push(actor);
    return actor;
  }

  groundTop(x) {
    const ground = this.ground;
    if (!ground) return this.H;
    // Kleine Schneehaufen vom Fensterschnee liegen auf der Grunddecke.
    return ground.y - ground.heightAt(x) - this.surfaces.pileHeightAt(x);
  }

  triggerGust() {
    if (this.gust.active) return;
    this.gust.active = true;
    this.gust.t = 0;
    this.gust.duration = rand(3, 6);
    this.gust.strength = rand(90, 195);
    this.gust.dir = Math.random() < 0.68 ? 1 : -1;
  }

  addPowder(x, y, vx, vy, radius, life) {
    this.powder.push({
      x,
      y,
      vx,
      vy,
      r: radius,
      life: 0,
      maxLife: life,
    });
    if (this.powder.length > 460) this.powder.shift();
  }

  addSmoke(x, y, vx, vy) {
    this.smoke.push({
      x,
      y,
      vx,
      vy,
      r: rand(3, 6),
      life: 0,
      maxLife: rand(1.2, 2.2),
    });
    if (this.smoke.length > 80) this.smoke.shift();
  }

  /** Abgebrochene Eiszapfen fallen als Splitter herunter. */
  addIceShard(shard) {
    this.ice.push(shard);
    if (this.ice.length > 320) this.ice.shift();
  }

  updateWind(dt) {
    this.windTime += dt;
    let wind =
      9 +
      Math.sin(this.windTime * 0.17) * 6 +
      Math.sin(this.windTime * 0.43 + 1.3) * 4;

    if (this.gust.active) {
      this.gust.t += dt;
      const p = this.gust.t / this.gust.duration;
      if (p >= 1) {
        this.gust.active = false;
      } else {
        const envelope = Math.sin(Math.PI * p);
        wind += this.gust.dir * this.gust.strength * envelope;

        // Bei starkem Wind wird lockerer Schnee vom Boden gehoben.
        if (Math.abs(wind) > 105 && Math.random() < dt * 26) {
          const x = rand(0, this.W);
          const h = this.ground.heightAt(x);
          if (h > 1.5) {
            this.addPowder(
              x,
              this.ground.y - h,
              wind * 0.22 + rand(-25, 25),
              -rand(14, 70),
              rand(0.9, 2.4),
              rand(0.5, 1.3)
            );
          }
        }
      }
    }

    this.wind = wind;
  }

  update(dt) {
    this.time += dt;

    this.updateWind(dt);
    this.surfaces.update(dt, this.time, this.wind);
    this.snow.update(dt, this.time, this.wind);
    this.scenery.update(dt, this.time, this.snow.intensity);
    this.director.update(dt);

    for (const actor of this.actors) actor.update(dt, this.time);
    this.actors = this.actors.filter((actor) => !actor.dead);

    for (let i = this.powder.length - 1; i >= 0; i--) {
      const p = this.powder[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.powder.splice(i, 1);
        continue;
      }
      p.vy += 420 * dt;
      p.vx *= 1 - 0.9 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const s = this.smoke[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.smoke.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy -= 4 * dt;
      s.r += 9 * dt;
    }

    // Abgebrochene Eiszapfen: Schwerkraft, Drehung, Aufprall unten.
    for (let i = this.ice.length - 1; i >= 0; i--) {
      const shard = this.ice[i];
      shard.life += dt;
      if (shard.life >= shard.maxLife || shard.y > this.H + 60) {
        this.ice.splice(i, 1);
        continue;
      }
      shard.vy += 560 * dt;
      shard.vx *= 1 - 0.6 * dt;
      shard.x += shard.vx * dt;
      shard.y += shard.vy * dt;
      shard.rot += shard.spin * dt;
    }
  }

  draw() {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, this.W, this.H);

    // Himmel & Atmosphaere
    this.scenery.drawHaze(ctx);
    this.scenery.drawSky(ctx, this.time);
    this.scenery.drawClouds(ctx, this.time);

    // Weit entfernte Flocken
    this.snow.draw(ctx, this.time, 0);

    // Weihnachtsmann im Himmel
    for (const actor of this.actors) {
      if (actor.layer === 'sky') actor.draw(ctx, this.time);
    }

    // Schneedecke auf Taskleiste und Fensterkanten
    this.surfaces.draw(ctx, this.time);
    this.surfaces.drawFootprints(ctx);

    // Figuren am Boden
    for (const actor of this.actors) {
      if (actor.layer === 'ground') actor.draw(ctx, this.time);
    }
    for (const actor of this.actors) {
      if (actor.layer === 'front') actor.draw(ctx, this.time);
    }

    // Aufgewirbelter Schnee und Rauch
    this.drawPowder(ctx);
    this.drawSmoke(ctx);
    this.drawIce(ctx);

    // Mittlere und nahe Flocken
    this.snow.draw(ctx, this.time, 1);
    this.snow.draw(ctx, this.time, 2);

    // Frost auf der "Scheibe"
    this.scenery.drawFrost(ctx);
  }

  drawPowder(ctx) {
    if (!this.powder.length) return;
    for (const p of this.powder) {
      const alpha = 1 - p.life / p.maxLife;
      ctx.globalAlpha = Math.min(1, alpha * 1.4) * 0.92;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawSmoke(ctx) {
    if (!this.smoke.length) return;
    for (const s of this.smoke) {
      const t = s.life / s.maxLife;
      ctx.globalAlpha = (1 - t) * 0.22;
      ctx.fillStyle = '#c9d3dd';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawIce(ctx) {
    if (!this.ice.length) return;
    for (const shard of this.ice) {
      const t = shard.life / shard.maxLife;
      const alpha = Math.max(0, 1 - t) * 0.92;
      if (alpha <= 0.02) continue;

      ctx.globalAlpha = alpha;
      ctx.save();
      ctx.translate(shard.x, shard.y);
      ctx.rotate(shard.rot);

      const half = shard.len * 0.5;
      const w = Math.max(0.8, shard.w);

      ctx.fillStyle = '#dceffb';
      ctx.beginPath();
      ctx.moveTo(-w, -half);
      ctx.lineTo(w, -half);
      ctx.lineTo(0, half);
      ctx.closePath();
      ctx.fill();

      // Glanzkante, damit die Splitter wie Eis wirken.
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.moveTo(-w * 0.25, -half);
      ctx.lineTo(w * 0.2, -half);
      ctx.lineTo(0, half);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}
