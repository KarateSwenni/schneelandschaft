import { rand, TAU } from './utils.js';
import { makeFlakeSprite } from './sprites.js';

/**
 * Drei Tiefenebenen: weit hinten klein und langsam, vorne gross und schnell.
 * Dadurch entsteht ein weicher, räumlicher Schneefall.
 */
const LAYERS = [
  {
    weight: 0.46,
    rMin: 0.6,
    rMax: 1.3,
    vtMin: 20,
    vtMax: 34,
    alphaMin: 0.24,
    alphaMax: 0.5,
    swayMin: 3,
    swayMax: 9,
    windFactor: 0.35,
  },
  {
    weight: 0.38,
    rMin: 1.4,
    rMax: 2.6,
    vtMin: 42,
    vtMax: 68,
    alphaMin: 0.42,
    alphaMax: 0.78,
    swayMin: 7,
    swayMax: 17,
    windFactor: 0.7,
  },
  {
    weight: 0.16,
    rMin: 2.9,
    rMax: 5.0,
    vtMin: 82,
    vtMax: 128,
    alphaMin: 0.36,
    alphaMax: 0.68,
    swayMin: 10,
    swayMax: 24,
    windFactor: 1,
  },
];

export class SnowSystem {
  constructor(scene) {
    this.scene = scene;
    this.width = 0;
    this.height = 0;
    this.intensity = 1;
    this.rate = 1.1;
    this.sprites = LAYERS.map(() => makeFlakeSprite(48));
    this.layers = LAYERS.map(() => []);
    this.targets = [0, 0, 0];
    this.count = 0;
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
    this.updateTargets();

    for (const layer of this.layers) {
      for (const flake of layer) {
        if (flake.x > width + 30) flake.x = rand(-20, width);
        if (flake.y > height + 30) flake.y = rand(-height * 0.4, -10);
      }
    }
    this.fill();
  }

  setIntensity(intensity) {
    this.intensity = Math.max(0.15, intensity);
    this.rate = 1.0 * this.intensity;
    this.updateTargets();
  }

  updateTargets() {
    const area = Math.max(1, this.width * this.height);
    const base = Math.min(2300, Math.max(90, (area / 4600) * this.intensity));
    for (let i = 0; i < LAYERS.length; i++) {
      this.targets[i] = Math.round(base * LAYERS[i].weight);
    }
  }

  fill() {
    for (let l = 0; l < LAYERS.length; l++) {
      while (this.layers[l].length < this.targets[l]) {
        this.layers[l].push(this.createFlake(l, true));
      }
      if (this.layers[l].length > this.targets[l]) {
        this.layers[l].length = this.targets[l];
      }
    }
    this.count = this.layers[0].length + this.layers[1].length + this.layers[2].length;
  }

  createFlake(layerIndex, initial = false) {
    const cfg = LAYERS[layerIndex];
    const r = rand(cfg.rMin, cfg.rMax);
    const terminal = rand(cfg.vtMin, cfg.vtMax) * (0.85 + r * 0.06);
    return {
      x: rand(-20, this.width + 20),
      y: initial ? rand(-this.height * 0.35, this.height) : rand(-90, -8),
      r,
      vy: initial ? terminal * rand(0.3, 1) : terminal * 0.2,
      vt: terminal,
      g: terminal * 2.4,
      alpha: rand(cfg.alphaMin, cfg.alphaMax),
      swayAmp: rand(cfg.swayMin, cfg.swayMax),
      swayFreq: rand(0.45, 1.5),
      phase: rand(0, TAU),
      twinkle: rand(0.8, 2.4),
      amount: 0.01 + r * 0.018,
      layer: layerIndex,
    };
  }

  respawn(flake) {
    const cfg = LAYERS[flake.layer];
    flake.x = rand(-30, this.width + 30);
    flake.y = rand(-90, -8);
    flake.vy = rand(cfg.vtMin, cfg.vtMax) * 0.2;
    flake.alpha = rand(cfg.alphaMin, cfg.alphaMax);
    flake.phase = rand(0, TAU);
    flake.pile = false;
    flake.windFactor = null;
  }

  /**
   * Flocke, die von einer bewegten Fensterkante faellt. Mit `pile` landet
   * sie am Boden als kleiner Haufen und wird vom Wind weniger verweht.
   */
  spawnAt(x, y, radius, { pile = false } = {}) {
    const flake = this.createFlake(1, false);
    flake.x = x;
    flake.y = y;
    flake.r = radius;
    flake.vy = rand(10, 40);
    flake.pile = pile;
    if (pile) flake.windFactor = 0.2;
    this.layers[1].push(flake);
    if (this.layers[1].length > this.targets[1] * 1.6 + 60) {
      this.layers[1].shift();
    }
  }

  update(dt, time, wind) {
    // Langsam auf Zielmenge regeln, damit Intensitaetswechsel weich wirken.
    for (let l = 0; l < LAYERS.length; l++) {
      const layer = this.layers[l];
      const target = this.targets[l];
      if (layer.length < target) {
        const add = Math.min(6, target - layer.length);
        for (let i = 0; i < add; i++) layer.push(this.createFlake(l, false));
      } else if (layer.length > target + 12) {
        // Aeltere Flocke entfernen. Frisch vom Fenster gefallene Haufen-
        // Flocken bleiben erhalten, bis sie gelandet sind.
        const index = layer.findIndex((flake) => !flake.pile);
        if (index >= 0) layer.splice(index, 1);
        else layer.shift();
      }
    }
    this.count = this.layers[0].length + this.layers[1].length + this.layers[2].length;

    const surfaces = this.scene.surfaces;

    for (let l = 0; l < LAYERS.length; l++) {
      const layer = this.layers[l];
      const layerWind = LAYERS[l].windFactor;

      for (let i = 0; i < layer.length; i++) {
        const flake = layer[i];
        flake.vy = Math.min(flake.vy + flake.g * dt, flake.vt);

        const windFactor =
          flake.windFactor != null ? flake.windFactor : layerWind;
        const sway = Math.sin(time * flake.swayFreq + flake.phase) * flake.swayAmp;
        const vx = sway + wind * windFactor;

        const previousY = flake.y;
        flake.x += vx * dt;
        flake.y += flake.vy * dt;

        if (flake.x < -40) flake.x += this.width + 80;
        else if (flake.x > this.width + 40) flake.x -= this.width + 80;

        if (flake.y > this.height + 30) {
          this.respawn(flake);
          continue;
        }

        const surface = surfaces.surfaceAt(flake.x, previousY);
        if (!surface) continue;

        const top = surface.y - surface.heightAt(flake.x);
        if (flake.y >= top) {
          surface.deposit(flake.x, flake.amount);

          // Schnee von der Fensterkante bildet am Boden ein Haeufchen.
          if (flake.pile && surface.kind === 'ground') {
            this.scene.surfaces.addPile(flake.x, rand(0.05, 0.11), flake.r);
            if (Math.random() < 0.22) {
              this.scene.addPowder(
                flake.x,
                top - 1,
                rand(-9, 9),
                rand(-10, 2),
                rand(0.7, 1.6),
                rand(0.25, 0.6)
              );
            }
          }

          this.respawn(flake);
        }
      }
    }
  }

  draw(ctx, time, layerIndex) {
    const sprite = this.sprites[layerIndex];
    const layer = this.layers[layerIndex];

    for (let i = 0; i < layer.length; i++) {
      const flake = layer[i];
      const twinkle = 0.82 + 0.18 * Math.sin(time * flake.twinkle + flake.phase);
      ctx.globalAlpha = Math.min(1, flake.alpha * twinkle);

      if (layerIndex === 2) {
        // Nahe Flocken leicht in die Laenge gezogen (Bewegungsunschaerfe).
        const w = flake.r * 3.1;
        const h = flake.r * 5.4;
        ctx.drawImage(sprite, flake.x - w, flake.y - h * 0.65, w * 2, h * 2);
      } else {
        const size = flake.r * 4.2;
        ctx.drawImage(sprite, flake.x - size / 2, flake.y - size / 2, size, size);
      }
    }
    ctx.globalAlpha = 1;
  }
}
