import { rand, TAU } from '../utils.js';
import { fillEllipse, softShadow, strokeLine, fillPolygon } from '../draw.js';

/** Fuchs, der ueber die Schneedecke trottet und Pfotenabdruecke hinterlaesst. */
export class Fox {
  constructor(scene, fromLeft) {
    this.scene = scene;
    this.layer = 'ground';
    this.dead = false;
    this.dir = fromLeft ? 1 : -1;
    this.x = fromLeft ? -80 : scene.W + 80;
    this.speed = rand(52, 70);
    this.phase = rand(0, 10);
    this.stepTimer = rand(0.05, 0.3);
    this.stepSide = 1;
    this.tailSeed = rand(0, 10);
  }

  update(dt, time) {
    this.phase += dt * (this.speed / 8);
    this.x += this.dir * this.speed * dt;

    this.stepTimer -= dt;
    if (this.stepTimer <= 0) {
      this.stepTimer = 0.33;
      this.stepSide *= -1;
      this.scene.surfaces.addFootprint(
        this.scene.ground,
        this.x - this.dir * 12 + this.stepSide * 3,
        0,
        1.25,
        'paw'
      );
    }

    if ((this.dir > 0 && this.x > this.scene.W + 100) || (this.dir < 0 && this.x < -100)) {
      this.dead = true;
    }
  }

  draw(ctx, time) {
    const groundY = this.scene.groundTop(this.x);
    const bob = Math.sin(this.phase * 2) * 0.7;

    ctx.save();
    ctx.translate(this.x, groundY);
    ctx.scale(this.dir, 1);
    softShadow(ctx, 0, 0, 36, 7, 0.22);
    ctx.translate(0, bob);

    // Schwanz
    const wag = Math.sin(time * 2.1 + this.tailSeed) * 0.13;
    ctx.save();
    ctx.translate(-19, -27);
    ctx.rotate(wag);
    ctx.beginPath();
    ctx.moveTo(2, 1);
    ctx.bezierCurveTo(-12, -13, -29, -15, -39, -3);
    ctx.bezierCurveTo(-30, 6, -13, 9, 2, 4);
    ctx.closePath();
    ctx.fillStyle = '#d9672a';
    ctx.fill();
    fillEllipse(ctx, -36, -2.5, 7.5, 5.4, '#f3f6f9');
    ctx.restore();

    // Hinterbeine
    const swingA = Math.sin(this.phase) * 5.5;
    const swingB = Math.sin(this.phase + Math.PI) * 5.5;
    this.leg(ctx, -15, -18, -15 + swingA, '#b24a19', 3.4);
    this.leg(ctx, -9, -17, -9 + swingB, '#a8441a', 3.1);

    // Koerper
    const body = ctx.createLinearGradient(0, -40, 0, -14);
    body.addColorStop(0, '#f0a05d');
    body.addColorStop(0.55, '#e07c38');
    body.addColorStop(1, '#c85a1f');
    ctx.beginPath();
    ctx.ellipse(0, -27, 25, 12.5, -0.04, 0, TAU);
    ctx.fillStyle = body;
    ctx.fill();

    // helle Brust
    fillEllipse(ctx, 12, -24, 9, 8, 'rgba(255,235,215,0.55)');

    // Vorderbeine
    const swingC = Math.sin(this.phase + Math.PI * 0.5) * 5.5;
    const swingD = Math.sin(this.phase + Math.PI * 1.5) * 5.5;
    this.leg(ctx, 14, -18, 14 + swingC, '#b24a19', 3.4);
    this.leg(ctx, 19, -17, 19 + swingD, '#a8441a', 3.1);

    // Kopf
    fillEllipse(ctx, 23, -37, 11.5, 9.8, '#e8813f', -0.06);
    // Schnauze
    ctx.beginPath();
    ctx.moveTo(29, -41);
    ctx.quadraticCurveTo(40, -38, 41, -33);
    ctx.quadraticCurveTo(38, -29, 29, -30);
    ctx.closePath();
    ctx.fillStyle = '#f2b07a';
    ctx.fill();
    fillEllipse(ctx, 41.2, -33.2, 2, 1.7, '#2a1a12');
    // Auge
    fillEllipse(ctx, 27, -40.5, 1.6, 1.9, '#2a1a12');
    fillEllipse(ctx, 27.5, -41.2, 0.55, 0.6, '#ffffff');
    // Ohren
    fillPolygon(ctx, [[16, -44], [19.5, -54], [25.5, -44]], '#d9672a');
    fillPolygon(ctx, [[18.2, -45], [20.2, -51], [23.4, -45]], '#8f3a1c');
    fillPolygon(ctx, [[24, -45], [29, -54.5], [33, -43.5]], '#d9672a');
    fillPolygon(ctx, [[26.3, -45], [29.2, -51], [31.4, -44.5]], '#8f3a1c');

    ctx.restore();
  }

  leg(ctx, hipX, hipY, footX, color, width) {
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.quadraticCurveTo(hipX + (footX - hipX) * 0.35, hipY + 8, footX, -1.5);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke();
    fillEllipse(ctx, footX + 1, -1, 3.2, 1.8, '#6f3016');
  }
}

/** Schneehase: huepft in kleinen Spruengen und hinterlaesst typische Spuren. */
export class Rabbit {
  constructor(scene, fromLeft) {
    this.scene = scene;
    this.layer = 'ground';
    this.dead = false;
    this.dir = fromLeft ? 1 : -1;
    this.x = fromLeft ? -60 : scene.W + 60;
    this.speed = rand(38, 50);
    this.hopPhase = rand(0, 6);
    this.stepTimer = rand(0.2, 0.6);
    this.earSeed = rand(0, 10);
  }

  update(dt, time) {
    this.hopPhase += dt * 3.4;
    this.x += this.dir * this.speed * dt;

    this.stepTimer -= dt;
    if (this.stepTimer <= 0) {
      this.stepTimer = 0.6;
      this.scene.surfaces.addFootprint(
        this.scene.ground,
        this.x - this.dir * 6,
        0,
        1.05,
        'rabbit'
      );
    }

    if ((this.dir > 0 && this.x > this.scene.W + 80) || (this.dir < 0 && this.x < -80)) {
      this.dead = true;
    }
  }

  draw(ctx, time) {
    const groundY = this.scene.groundTop(this.x);
    const hop = Math.abs(Math.sin(this.hopPhase));
    const lift = hop * 13;

    ctx.save();
    ctx.translate(this.x, groundY);
    ctx.scale(this.dir, 1);

    softShadow(ctx, 0, 0, 18 - hop * 4, 4.5, 0.2 - hop * 0.08);

    ctx.translate(0, -lift);

    // Hinterlauf
    fillEllipse(ctx, -7, -8, 8.5, 6.5, '#eef3f8', -0.2);
    fillEllipse(ctx, -8, -4, 4, 3, '#dfe8f1');

    // Koerper
    const body = ctx.createLinearGradient(0, -24, 0, -2);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.7, '#f3f7fb');
    body.addColorStop(1, '#dde7f1');
    ctx.beginPath();
    ctx.ellipse(-1, -14, 14, 10.5, -0.12, 0, TAU);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,175,200,0.45)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Schwanz
    fillEllipse(ctx, -15, -15, 4.6, 4.2, '#ffffff');
    fillEllipse(ctx, -15.5, -15.5, 2.4, 2.2, '#f2f6fa');

    // Kopf
    fillEllipse(ctx, 10, -22, 8.2, 7.4, '#ffffff');
    ctx.strokeStyle = 'rgba(150,175,200,0.4)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(10, -22, 8.2, 7.4, 0, 0, TAU);
    ctx.stroke();

    // Ohren
    const twitch = Math.sin(time * 2.4 + this.earSeed) * 0.08;
    ctx.save();
    ctx.translate(9, -28);
    ctx.rotate(-0.25 + twitch);
    fillEllipse(ctx, 0, -8, 3.1, 9.5, '#ffffff');
    fillEllipse(ctx, 0, -8, 1.5, 7.2, '#e8b6bd');
    ctx.restore();
    ctx.save();
    ctx.translate(14, -27);
    ctx.rotate(0.12 - twitch * 0.6);
    fillEllipse(ctx, 0, -7.5, 2.8, 8.8, '#f7fafd');
    fillEllipse(ctx, 0, -7.5, 1.3, 6.4, '#e8b6bd');
    ctx.restore();

    // Auge, Nase
    fillEllipse(ctx, 13, -23.5, 1.4, 1.7, '#3a2b2e');
    fillEllipse(ctx, 13.5, -24.2, 0.5, 0.55, '#ffffff');
    fillEllipse(ctx, 17.6, -20.6, 1.3, 1, '#d98b98');

    // Vorderpfoten
    fillEllipse(ctx, 7, -3.4, 3.2, 2.4, '#e6eef6');

    ctx.restore();
  }
}

const YETI_LIGHT_COLORS = [
  [255, 205, 70],
  [255, 70, 70],
  [90, 220, 120],
  [90, 160, 255],
  [255, 120, 70],
  [255, 110, 200],
];

/**
 * Yeti mit Lichterkette: laeuft gemaechlich ueber die Schneedecke, bleibt in
 * der Bildmitte kurz stehen, waver mit dem Arm und laesst die Lichterkette
 * um den Oberkoerper aufleuchten. Hinterlaesst grosse Fussspuren.
 */
export class Yeti {
  constructor(scene, fromLeft) {
    this.scene = scene;
    this.layer = 'ground';
    this.dead = false;
    this.dir = fromLeft ? 1 : -1;
    this.x = fromLeft ? -120 : scene.W + 120;
    this.speed = rand(34, 46);
    this.phase = rand(0, 10);
    this.stepTimer = rand(0.15, 0.45);
    this.stepSide = 1;
    this.bulbSeed = rand(0, 10);
    this.lights = this.makeLights();

    // Einmal pro Durchlauf bleibt er stehen und zeigt seine Lichterkette.
    this.showProgress = rand(0.38, 0.55);
    this.showTimer = 0;
    this.showed = false;
    this.showPuffed = false;
  }

  makeLights() {
    const count = 14;
    const lights = [];
    for (let i = 0; i < count; i++) {
      const u = i / (count - 1);
      lights.push({
        x: Math.sin(u * TAU * 1.35 + 0.55) * (25 - u * 5),
        y: -88 + u * 48,
        color: YETI_LIGHT_COLORS[i % YETI_LIGHT_COLORS.length],
        phase: i * 0.85 + rand(0, 0.35),
        size: 2.3 + (i % 3) * 0.3,
      });
    }
    return lights;
  }

  update(dt, time) {
    const span = this.scene.W + 240;
    const progress =
      this.dir > 0
        ? (this.x + 120) / span
        : (this.scene.W + 120 - this.x) / span;

    if (!this.showed && progress >= this.showProgress) {
      this.showed = true;
      this.showTimer = 3.2;
    }

    if (this.showTimer > 0) {
      // Stehen bleiben, mit den Armen winken und die Lichter aufdrehen.
      this.showTimer = Math.max(0, this.showTimer - dt);
      this.phase += dt * 7;

      if (!this.showPuffed) {
        this.showPuffed = true;
        for (let i = 0; i < 10; i++) {
          this.scene.addPowder(
            this.x + rand(-30, 30),
            this.scene.groundTop(this.x) - rand(1, 6),
            rand(-45, 45),
            -rand(15, 65),
            rand(0.5, 1.4),
            rand(0.4, 0.9)
          );
        }
      }
    } else {
      this.x += this.dir * this.speed * dt;
      this.phase += dt * (this.speed / 7);

      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = 0.55;
        this.stepSide *= -1;
        this.scene.surfaces.addFootprint(
          this.scene.ground,
          this.x - this.dir * 14 + this.stepSide * 8,
          0,
          2.1,
          'yeti'
        );
      }
    }

    if (
      (this.dir > 0 && this.x > this.scene.W + 140) ||
      (this.dir < 0 && this.x < -140)
    ) {
      this.dead = true;
    }
  }

  draw(ctx, time) {
    const groundY = this.scene.groundTop(this.x);
    const showing = this.showTimer > 0;
    const bob = Math.sin(this.phase * 2) * (showing ? 2.4 : 1.2);
    const sway =
      Math.sin(this.phase * 0.55) * 0.012 +
      (showing ? Math.sin(this.phase * 0.9) * 0.05 : 0);

    ctx.save();
    ctx.translate(this.x, groundY);
    ctx.scale(this.dir, 1);
    softShadow(ctx, 0, 0, 66, 12, 0.24);
    ctx.translate(0, bob);
    ctx.rotate(sway);

    const swing = Math.sin(this.phase) * 7;
    const swing2 = Math.sin(this.phase + Math.PI) * 7;

    // Hinteres Bein
    strokeLine(ctx, -16, -34, -16 + swing, -5, 15, '#c9ddec');
    fillEllipse(ctx, -16 + swing + 3, -3.5, 12, 5.6, '#e6f2fb');

    // Zottelfell am Koerperrand (hinter dem Koerper)
    const tufts = [
      [[-30, -76], [-43, -68], [-29, -63]],
      [[-33, -58], [-46, -52], [-31, -47]],
      [[-28, -40], [-38, -28], [-22, -32]],
      [[28, -72], [41, -70], [29, -62]],
      [[31, -55], [43, -47], [29, -44]],
      [[22, -38], [33, -27], [18, -31]],
      [[-10, -95], [-18, -107], [-3, -96]],
    ];
    for (const tuft of tufts) fillPolygon(ctx, tuft, 'rgba(216,234,247,0.95)');

    // Koerper
    const body = ctx.createLinearGradient(0, -96, 0, -26);
    body.addColorStop(0, '#f7fbff');
    body.addColorStop(0.5, '#dcebf7');
    body.addColorStop(1, '#b6d1e6');
    ctx.beginPath();
    ctx.ellipse(0, -62, 31, 35, -0.03, 0, TAU);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = 'rgba(145,176,201,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Helles Bauchfell
    fillEllipse(ctx, 4, -55, 20, 23, 'rgba(247,252,255,0.55)');

    // Vorderes Bein
    strokeLine(ctx, 12, -34, 12 + swing2, -5, 15, '#d3e5f3');
    fillEllipse(ctx, 12 + swing2 + 3, -3.5, 12, 5.6, '#edf6fd');
    for (let i = 0; i < 3; i++) {
      fillEllipse(
        ctx,
        8 + swing2 + i * 4.5,
        -3.3,
        1.5,
        2.2,
        'rgba(163,193,214,0.6)'
      );
    }

    // Hinterer Arm
    strokeLine(ctx, -22, -82, -36, -58, 12, '#cfe2f1');
    fillEllipse(ctx, -37, -55, 9, 8.5, '#e2eef8');

    // Kopf
    fillEllipse(ctx, 6, -105, 24, 21, '#e7f2fb');
    fillEllipse(ctx, -17, -107, 6, 7.5, '#d6e7f5');
    fillEllipse(ctx, 28, -108, 5.5, 7, '#d6e7f5');
    fillEllipse(ctx, 12, -102, 16, 13.5, '#f3f9fe');

    // Brauen, Augen, Nase
    strokeLine(ctx, 3, -110, 10, -109, 2.2, '#9db9cf');
    strokeLine(ctx, 15, -109.5, 23, -110.5, 2.2, '#9db9cf');
    fillEllipse(ctx, 8, -105.5, 2.2, 2.6, '#2c3a46');
    fillEllipse(ctx, 20, -106, 2.2, 2.6, '#2c3a46');
    fillEllipse(ctx, 8.7, -106.4, 0.8, 0.9, '#ffffff');
    fillEllipse(ctx, 20.7, -106.9, 0.8, 0.9, '#ffffff');
    fillEllipse(ctx, 15, -100.5, 2.6, 2, '#8fa9bc');

    // Laecheln und Wangen
    ctx.beginPath();
    ctx.arc(15, -97.5, 5.2, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.strokeStyle = '#6f8ba1';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.stroke();
    fillEllipse(ctx, 4, -99, 3.2, 2, 'rgba(226,150,170,0.28)');
    fillEllipse(ctx, 24, -99.5, 3.2, 2, 'rgba(226,150,170,0.28)');

    // Zottelige Haare auf dem Kopf
    fillPolygon(ctx, [[-8, -120], [-2, -134], [6, -121]], '#eef7fe');
    fillPolygon(ctx, [[2, -123], [10, -137], [16, -122]], '#f7fbff');
    fillPolygon(ctx, [[13, -121], [21, -132], [25, -119]], '#e9f4fc');

    // Vorderer Arm: beim Stehenbleiben hoch und winken.
    const wave = showing ? Math.sin(this.phase * 3) * 5 : 0;
    const handX = showing ? 38 + wave : 35;
    const handY = showing ? -102 + Math.cos(this.phase * 2) * 3 : -60;
    strokeLine(ctx, 20, -84, handX, handY, 13, '#e3eff9');
    fillEllipse(ctx, handX + 2, handY - 2, 9.5, 9, '#eef7fe');
    for (let i = 0; i < 3; i++) {
      strokeLine(
        ctx,
        handX + 5,
        handY - 6 + i * 3.5,
        handX + 10,
        handY - 8 + i * 3.5,
        2,
        'rgba(150,182,205,0.5)'
      );
    }

    this.drawLights(ctx, time, showing);

    ctx.restore();
  }

  drawLights(ctx, time, showing) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Kabel um den Oberkoerper
    ctx.beginPath();
    for (let i = 0; i < this.lights.length; i++) {
      const light = this.lights[i];
      if (i === 0) ctx.moveTo(light.x, light.y);
      else ctx.lineTo(light.x, light.y);
    }
    ctx.strokeStyle = 'rgba(70,62,48,0.9)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Warmes Licht auf dem Fell
    const ambient = ctx.createRadialGradient(0, -64, 4, 0, -64, 62);
    ambient.addColorStop(0, 'rgba(255,225,150,0.16)');
    ambient.addColorStop(1, 'rgba(255,225,150,0)');
    ctx.fillStyle = ambient;
    ctx.beginPath();
    ctx.arc(0, -64, 62, 0, TAU);
    ctx.fill();

    const boost = showing ? 1.25 : 1;
    for (const light of this.lights) {
      const blink =
        0.55 + 0.45 * Math.sin(time * 3.2 + light.phase + this.bulbSeed);
      const alpha = (0.55 + 0.45 * blink) * boost;
      const [r, g, b] = light.color;

      const glow = ctx.createRadialGradient(
        light.x,
        light.y,
        0,
        light.x,
        light.y,
        11
      );
      glow.addColorStop(0, `rgba(${r},${g},${b},${0.9 * alpha})`);
      glow.addColorStop(0.45, `rgba(${r},${g},${b},${0.34 * alpha})`);
      glow.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(light.x, light.y, 11, 0, TAU);
      ctx.fill();

      fillEllipse(
        ctx,
        light.x,
        light.y,
        light.size,
        light.size * 1.25,
        `rgb(${r},${g},${b})`
      );
      fillEllipse(
        ctx,
        light.x - 0.5,
        light.y - 0.8,
        0.7,
        0.8,
        'rgba(255,255,255,0.92)'
      );
    }

    ctx.restore();
  }
}

