import { clamp, lerp, rand, TAU } from '../utils.js';
import { fillEllipse, fillRoundRect, softShadow, strokeLine } from '../draw.js';

/**
 * Schneepflug: faehrt ueber den unteren Bildschirmrand, schiebt die
 * Schneedecke vor sich her und wirbelt Schnee auf.
 */
export class Plow {
  constructor(scene, direction) {
    this.scene = scene;
    this.layer = 'front';
    this.dead = false;

    this.dir = direction > 0 ? 1 : -1;
    this.scale = clamp(scene.H / 1100, 0.8, 1.18);
    this.x = this.dir > 0 ? -340 : scene.W + 340;
    this.speed = rand(150, 185);
    this.wheelPhase = 0;
    this.mound = 0;
    this.sprayTimer = 0;
    this.beaconPhase = rand(0, 10);
    this.smokeTimer = 0;
    this.y = scene.H - 4;
  }

  update(dt, time) {
    this.x += this.dir * this.speed * dt;
    this.wheelPhase += (this.speed * dt) / (16 * this.scale);
    this.beaconPhase += dt;

    const ground = this.scene.ground;
    const bladeX = this.x + this.dir * 128 * this.scale;

    // Schnee vor dem Schild wegnehmen
    ground.carve(bladeX, 44 * this.scale, 500);

    // Die Haufen vom Fensterschnee raeumt der Pflug gleich mit weg.
    const clearedPiles = this.scene.surfaces.plowPiles(
      bladeX,
      44 * this.scale
    );
    for (const pile of clearedPiles) {
      for (let i = 0; i < 5; i++) {
        this.scene.addPowder(
          pile.x + rand(-8, 8),
          this.y - rand(0, 12),
          this.dir * rand(40, 180),
          -rand(30, 150),
          rand(1.4, 3.2),
          rand(0.5, 1.1)
        );
      }
    }

    const depth = ground.heightAt(bladeX);
    this.mound = lerp(this.mound, depth, Math.min(1, dt * 4));

    // Schnee spritzt zur Seite
    this.sprayTimer -= dt;
    if (this.sprayTimer <= 0) {
      this.sprayTimer = 0.025;
      const count = depth > 6 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        this.scene.addPowder(
          bladeX + this.dir * rand(-6, 16),
          this.y - rand(0, 12 + depth * 0.5),
          this.dir * rand(50, 240),
          -rand(20, 150),
          rand(1.4, 3.4),
          rand(0.45, 1.1)
        );
      }
    }

    // Auspuff
    this.smokeTimer -= dt;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = 0.18;
      this.scene.addSmoke(
        this.x + this.dir * -42 * this.scale,
        this.y - 82 * this.scale,
        this.dir * rand(-8, 8),
        -rand(8, 22)
      );
    }

    if (
      (this.dir > 0 && this.x > this.scene.W + 380) ||
      (this.dir < 0 && this.x < -380)
    ) {
      this.dead = true;
    }
  }

  draw(ctx, time) {
    const scale = this.scale;
    const y = this.y;

    ctx.save();
    ctx.translate(this.x, y);
    ctx.scale(this.dir * scale, scale);

    softShadow(ctx, -10, 0, 120, 12, 0.24);

    // Aufgeschobener Schneehaufen vor dem Schild
    if (this.mound > 1) {
      const rx = 26 + this.mound * 0.75;
      const ry = 7 + this.mound * 0.55;
      ctx.beginPath();
      ctx.ellipse(168, -ry * 0.55, rx, ry, 0, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(140,170,200,0.4)';
      ctx.lineWidth = 1;
      ctx.stroke();
      fillEllipse(ctx, 150, -ry * 0.35, rx * 0.45, ry * 0.6, '#f7fbff');
    }

    // Raeder
    this.wheel(ctx, -66, -17, 17);
    this.wheel(ctx, -10, -17, 17);
    this.wheel(ctx, 50, -17, 17);

    // Fahrgestell
    fillRoundRect(ctx, -92, -34, 165, 16, 4, '#3a3f46');
    fillRoundRect(ctx, -92, -30, 165, 5, 2, '#24282e');

    // Heckaufbau
    const bodyGradient = ctx.createLinearGradient(0, -80, 0, -28);
    bodyGradient.addColorStop(0, '#f0a92c');
    bodyGradient.addColorStop(0.6, '#e3941b');
    bodyGradient.addColorStop(1, '#b96f0e');
    ctx.beginPath();
    ctx.moveTo(-94, -30);
    ctx.lineTo(-94, -70);
    ctx.quadraticCurveTo(-92, -80, -78, -80);
    ctx.lineTo(20, -80);
    ctx.lineTo(20, -30);
    ctx.closePath();
    ctx.fillStyle = bodyGradient;
    ctx.fill();

    // Motorhaube
    ctx.beginPath();
    ctx.moveTo(20, -30);
    ctx.lineTo(20, -62);
    ctx.quadraticCurveTo(22, -70, 34, -70);
    ctx.lineTo(76, -70);
    ctx.quadraticCurveTo(86, -68, 88, -58);
    ctx.lineTo(88, -30);
    ctx.closePath();
    ctx.fillStyle = '#e8a020';
    ctx.fill();

    // Kuehlergrill
    fillRoundRect(ctx, 78, -60, 8, 26, 2, '#3b3f45');
    for (let i = 0; i < 3; i++) {
      strokeLine(ctx, 79, -56 + i * 7, 85, -56 + i * 7, 1, '#5a6068');
    }

    // Kabine
    ctx.beginPath();
    ctx.moveTo(-52, -80);
    ctx.lineTo(-46, -122);
    ctx.quadraticCurveTo(-44, -128, -34, -128);
    ctx.lineTo(0, -128);
    ctx.quadraticCurveTo(10, -128, 10, -118);
    ctx.lineTo(14, -80);
    ctx.closePath();
    ctx.fillStyle = '#d98c18';
    ctx.fill();

    // Fenster
    const glass = ctx.createLinearGradient(0, -120, 0, -88);
    glass.addColorStop(0, 'rgba(190,225,250,0.92)');
    glass.addColorStop(1, 'rgba(120,170,215,0.92)');
    ctx.beginPath();
    ctx.moveTo(-44, -84);
    ctx.lineTo(-39, -118);
    ctx.quadraticCurveTo(-38, -122, -30, -122);
    ctx.lineTo(-2, -122);
    ctx.quadraticCurveTo(4, -122, 4, -116);
    ctx.lineTo(7, -84);
    ctx.closePath();
    ctx.fillStyle = glass;
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,80,100,0.5)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Fahrer-Silhouette
    fillEllipse(ctx, -18, -104, 5, 6, 'rgba(45,55,70,0.55)');
    fillEllipse(ctx, -18, -96, 7, 5, 'rgba(45,55,70,0.45)');

    // Warnleuchte
    const pulse = 0.5 + 0.5 * Math.sin(this.beaconPhase * 7);
    const beacon = ctx.createRadialGradient(-14, -134, 0, -14, -134, 26 + pulse * 8);
    beacon.addColorStop(0, `rgba(255,170,60,${0.55 + pulse * 0.35})`);
    beacon.addColorStop(0.4, `rgba(255,150,40,${0.18 + pulse * 0.12})`);
    beacon.addColorStop(1, 'rgba(255,140,30,0)');
    ctx.fillStyle = beacon;
    ctx.beginPath();
    ctx.arc(-14, -134, 26 + pulse * 8, 0, TAU);
    ctx.fill();
    fillEllipse(ctx, -14, -131, 5, 5, '#ffb545');

    // Auspuff
    fillRoundRect(ctx, -44, -96, 5, 20, 2, '#4b5058');
    fillRoundRect(ctx, -46, -99, 9, 4, 2, '#6a7078');

    // Scheinwerfer
    for (const hy of [-56, -40]) {
      const light = ctx.createRadialGradient(90, hy, 0, 90, hy, 46);
      light.addColorStop(0, 'rgba(255,235,180,0.65)');
      light.addColorStop(0.35, 'rgba(255,225,150,0.2)');
      light.addColorStop(1, 'rgba(255,220,140,0)');
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.arc(90, hy, 46, 0, TAU);
      ctx.fill();
      fillEllipse(ctx, 89, hy, 3, 3, '#fff2c4');
    }

    // Raeumschild
    const blade = ctx.createLinearGradient(96, -90, 130, 0);
    blade.addColorStop(0, '#e8eef5');
    blade.addColorStop(0.4, '#b9c7d6');
    blade.addColorStop(1, '#8595a6');
    ctx.beginPath();
    ctx.moveTo(86, -88);
    ctx.quadraticCurveTo(120, -70, 132, 2);
    ctx.lineTo(112, 2);
    ctx.quadraticCurveTo(104, -50, 74, -70);
    ctx.closePath();
    ctx.fillStyle = blade;
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,110,130,0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Schneekante am Schild
    ctx.beginPath();
    ctx.moveTo(112, 2);
    ctx.quadraticCurveTo(118, -22, 132, 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();

    // Streben
    strokeLine(ctx, 70, -62, 100, -40, 3, '#5a6068');
    strokeLine(ctx, 74, -50, 104, -20, 3, '#5a6068');

    ctx.restore();
  }

  wheel(ctx, x, y, radius) {
    const rotation = this.wheelPhase;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.fillStyle = '#23262b';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.52, 0, TAU);
    ctx.fillStyle = '#6d737c';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.2, 0, TAU);
    ctx.fillStyle = '#3b4047';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * radius * 0.25, Math.sin(a) * radius * 0.25);
      ctx.lineTo(Math.cos(a) * radius * 0.92, Math.sin(a) * radius * 0.92);
      ctx.stroke();
    }
    ctx.restore();
  }
}
