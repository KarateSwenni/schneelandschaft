import { rand, TAU } from '../utils.js';
import {
  fillEllipse,
  fillPolygon,
  softShadow,
  strokeLine,
} from '../draw.js';

/**
 * Eisbaeren-Familie: Frau Eisbaer mit zwei Kindern.
 *
 * Die Familie wandert gemeinsam ueber die Schneedecke. Die Mutter geht voran,
 * die beiden Jungen trotten hinterher. Das maennliche Junge traegt einen
 * blauen Schal, das weibliche eine rosa Schleife und einen rosa Schal.
 * Grosse Eisbaeren-Pfoten bleiben im Schnee.
 */
export class PolarBearFamily {
  constructor(scene, fromLeft) {
    this.scene = scene;
    this.layer = 'ground';
    this.dead = false;
    this.dir = fromLeft ? 1 : -1;
    this.x = fromLeft ? -190 : scene.W + 190;
    this.speed = rand(36, 46);
    this.phase = rand(0, 10);
    this.stepTimer = rand(0.05, 0.35);
    this.stepSide = 1;
    this.cubStepTimer = rand(0.05, 0.3);
    this.puffTimer = rand(1.4, 2.8);

    this.cubs = [
      {
        sex: 'boy',
        offset: 82,
        scale: 0.53,
        scarf: '#5b9bd5',
        scarfDark: '#3f7fb8',
        bow: false,
        phase: rand(0, 10),
        hopTimer: rand(1.8, 3.4),
        jumpT: 0,
        lift: 0,
        wobble: rand(0, TAU),
      },
      {
        sex: 'girl',
        offset: 132,
        scale: 0.5,
        scarf: '#e98aa5',
        scarfDark: '#cc6685',
        bow: true,
        phase: rand(0, 10),
        hopTimer: rand(2.1, 3.8),
        jumpT: 0,
        lift: 0,
        wobble: rand(0, TAU),
      },
    ];
  }

  cubX(cub) {
    return this.x - this.dir * cub.offset;
  }

  update(dt, time) {
    this.phase += dt * (this.speed / 7);
    this.x += this.dir * this.speed * dt;

    // Grosse Pfotenabdruecke der Mutter.
    this.stepTimer -= dt;
    if (this.stepTimer <= 0) {
      this.stepTimer = 0.54;
      this.stepSide *= -1;
      this.scene.surfaces.addFootprint(
        this.scene.ground,
        this.x - this.dir * 14 + this.stepSide * 8,
        0,
        2.35,
        'bear'
      );
    }

    // Kleinere Abdruecke der beiden Jungen.
    this.cubStepTimer -= dt;
    if (this.cubStepTimer <= 0) {
      this.cubStepTimer = 0.46;
      for (let i = 0; i < this.cubs.length; i++) {
        const cub = this.cubs[i];
        this.scene.surfaces.addFootprint(
          this.scene.ground,
          this.cubX(cub) - this.dir * (4 + i * 3),
          0,
          1.35,
          'bearcub'
        );
      }
    }

    // Die Jungen huepfen ab und zu verspielt.
    for (const cub of this.cubs) {
      cub.phase += dt * (this.speed / 6);
      cub.hopTimer -= dt;
      if (cub.jumpT <= 0 && cub.hopTimer <= 0) {
        cub.jumpT = 0.56;
        cub.hopTimer = rand(2.6, 5.2);
      }
      if (cub.jumpT > 0) {
        cub.jumpT = Math.max(0, cub.jumpT - dt);
        const p = 1 - cub.jumpT / 0.56;
        cub.lift = Math.sin(Math.PI * p) * 7;
      } else {
        cub.lift = 0;
      }
    }

    // Atemwolken der Mutter.
    this.puffTimer -= dt;
    if (this.puffTimer <= 0) {
      this.puffTimer = rand(2.4, 4.4);
      if (this.x > 30 && this.x < this.scene.W - 30) {
        const headX = this.x + this.dir * 64;
        const headY = this.scene.groundTop(this.x) - 60;
        for (let i = 0; i < 3; i++) {
          this.scene.addPowder(
            headX + rand(-5, 5),
            headY + rand(-4, 4),
            this.dir * rand(8, 22),
            -rand(6, 20),
            rand(1.5, 3.0),
            rand(0.6, 1.1)
          );
        }
      }
    }

    if (
      (this.dir > 0 && this.x > this.scene.W + 210) ||
      (this.dir < 0 && this.x < -210)
    ) {
      this.dead = true;
    }
  }

  draw(ctx, time) {
    // Das weiter hinten laufende Maedchen zuerst, dann der Junge, dann die
    // Mutter. So stimmt die Tiefenstaffelung.
    for (let i = this.cubs.length - 1; i >= 0; i--) {
      const cub = this.cubs[i];
      const x = this.cubX(cub);
      this.drawCub(ctx, x, this.scene.groundTop(x), cub, time);
    }
    this.drawMother(ctx, this.x, this.scene.groundTop(this.x), time);
  }

  drawMother(ctx, x, groundY, time) {
    const bob = Math.sin(this.phase * 2) * 1.1;
    const swingA = Math.sin(this.phase) * 6.5;
    const swingB = Math.sin(this.phase + Math.PI) * 6.5;
    const swingC = Math.sin(this.phase + Math.PI * 0.5) * 6.5;
    const swingD = Math.sin(this.phase + Math.PI * 1.5) * 6.5;

    ctx.save();
    ctx.translate(x, groundY + bob);
    ctx.scale(this.dir, 1);
    softShadow(ctx, 0, 0, 64, 12, 0.22);

    // Entfernte Beine (dunkler, damit Tiefe entsteht).
    this.drawLeg(ctx, -30, -40, swingA, '#c4d8e8', 13);
    this.drawLeg(ctx, 18, -40, swingC, '#c9dceb', 13);

    // Schwanz.
    fillEllipse(ctx, -46, -49, 7.5, 5.5, '#eef7fd');

    // Koerper mit hellem Winterfell.
    const body = ctx.createLinearGradient(0, -70, 0, -18);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.45, '#f4fafe');
    body.addColorStop(1, '#cfe1ee');
    ctx.beginPath();
    ctx.ellipse(-4, -45, 40, 23, -0.04, 0, TAU);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,168,190,0.42)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Schulter und Hals.
    ctx.beginPath();
    ctx.moveTo(20, -63);
    ctx.bezierCurveTo(31, -76, 39, -80, 47, -73);
    ctx.lineTo(53, -50);
    ctx.bezierCurveTo(43, -48, 30, -44, 19, -36);
    ctx.closePath();
    ctx.fillStyle = '#f3faff';
    ctx.fill();

    // Helles Bauchfell und weiche Bauchschattierung.
    fillEllipse(ctx, 0, -34, 26, 12, 'rgba(255,255,255,0.55)');
    fillEllipse(ctx, 0, -25, 23, 6, 'rgba(150,180,204,0.16)');

    // Nahe Beine.
    this.drawLeg(ctx, -24, -40, swingB, '#e4f0f9', 14);
    this.drawLeg(ctx, 24, -40, swingD, '#eaf4fc', 15);

    // Ohr auf der abgewandten Seite.
    fillEllipse(ctx, 41, -79, 6, 6, '#eaf4fb');

    // Kopf und Schnauze.
    const headBob = Math.sin(this.phase * 1.1 + 0.6) * 1.2;
    fillEllipse(ctx, 48, -66 + headBob, 18, 15, '#fbfdff', -0.04);
    ctx.strokeStyle = 'rgba(140,168,190,0.26)';
    ctx.beginPath();
    ctx.ellipse(48, -66 + headBob, 18, 15, -0.04, 0, TAU);
    ctx.stroke();

    // Nahes Ohr mit weicher Innenseite.
    fillEllipse(ctx, 55, -80, 6, 6, '#f8fcff');
    fillEllipse(ctx, 55, -80, 3, 3, '#d9e8f2');

    // Schnauze.
    fillEllipse(ctx, 64, -59 + headBob, 12, 9, '#f6fbfe');
    fillEllipse(ctx, 64, -54 + headBob, 8, 4.5, 'rgba(205,225,240,0.55)');

    // Auge, Nase und Mund.
    fillEllipse(ctx, 55, -69 + headBob, 2.3, 2.6, '#2d333b');
    fillEllipse(ctx, 55.7, -69.9 + headBob, 0.8, 0.85, '#ffffff');
    fillEllipse(ctx, 75, -58 + headBob, 3.4, 2.7, '#252a30');
    ctx.beginPath();
    ctx.arc(69, -54 + headBob, 4.4, 0.15 * Math.PI, 0.8 * Math.PI);
    ctx.strokeStyle = 'rgba(80,98,114,0.65)';
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Fellzeichnung: ein paar weiche Striche an Rücken und Bauch.
    for (let i = 0; i < 5; i++) {
      const fx = -30 + i * 13;
      strokeLine(
        ctx,
        fx,
        -57 + i * 2.2,
        fx + 5,
        -52 + i * 2.2,
        1.2,
        'rgba(160,187,208,0.35)'
      );
    }

    ctx.restore();
  }

  drawLeg(ctx, hipX, topY, swing, color, width) {
    ctx.beginPath();
    ctx.moveTo(hipX, topY);
    ctx.quadraticCurveTo(hipX + swing * 0.35, -17, hipX + swing, -3);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke();
    fillEllipse(ctx, hipX + swing + 4, -2.4, width * 0.82, 4.8, color);
    fillEllipse(
      ctx,
      hipX + swing + 4,
      -1.3,
      width * 0.5,
      1.7,
      'rgba(150,178,200,0.38)'
    );
    for (let i = 0; i < 3; i++) {
      fillEllipse(
        ctx,
        hipX + swing + 9 + i * 2.4,
        -1.6,
        1.1,
        1.5,
        'rgba(120,146,166,0.4)'
      );
    }
  }

  drawCub(ctx, x, groundY, cub, time) {
    const bob = Math.sin(cub.phase * 2.2 + cub.wobble) * 1.2;
    const swingA = Math.sin(cub.phase) * 4.6;
    const swingB = Math.sin(cub.phase + Math.PI) * 4.6;
    const s = cub.scale;

    ctx.save();
    ctx.translate(x, groundY - cub.lift + bob);
    ctx.scale(this.dir * s, s);
    softShadow(ctx, 0, cub.lift / s, 34, 7, 0.18);

    // Beine.
    this.drawLeg(ctx, -24, -38, swingA, '#c7dbea', 10);
    this.drawLeg(ctx, 20, -38, swingB, '#dceaf5', 10);

    // Schwanz.
    fillEllipse(ctx, -43, -43, 6, 4.5, '#eef7fd');

    // Koerper.
    const body = ctx.createLinearGradient(0, -66, 0, -12);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.5, '#f5faff');
    body.addColorStop(1, '#cfe2ef');
    ctx.beginPath();
    ctx.ellipse(-2, -40, 39, 22, -0.02, 0, TAU);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,168,190,0.4)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Hals und Kopf.
    fillEllipse(ctx, 38, -62, 14, 12, '#fbfdff', -0.04);
    fillEllipse(ctx, 30, -70, 5, 5, '#e6f1f9');
    fillEllipse(ctx, 40, -72, 4.6, 4.6, '#eef7fd');
    fillEllipse(ctx, 49, -57, 9, 7, '#f6fbfe');
    fillEllipse(ctx, 57, -54, 2.4, 2, '#252a30');
    fillEllipse(ctx, 45, -63, 1.9, 2.1, '#2d333b');
    fillEllipse(ctx, 45.6, -63.7, 0.6, 0.65, '#ffffff');
    ctx.beginPath();
    ctx.arc(53, -51, 3, 0.15 * Math.PI, 0.8 * Math.PI);
    ctx.strokeStyle = 'rgba(80,98,114,0.6)';
    ctx.lineWidth = 1;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Schal: beim Jungen blau, beim Maedchen rosa.
    ctx.save();
    ctx.translate(30, -54);
    ctx.rotate(-0.12);
    fillEllipse(ctx, 0, 0, 12, 5.5, cub.scarf);
    fillEllipse(ctx, 0, -0.8, 11, 3.4, cub.scarfDark);
    fillPolygon(
      ctx,
      [
        [8, 3],
        [18, 7],
        [16, 11],
        [6, 6],
      ],
      cub.scarf
    );
    fillPolygon(
      ctx,
      [
        [5, 4],
        [13, 10],
        [10, 13],
        [3, 7],
      ],
      cub.scarfDark
    );
    ctx.restore();

    // Rosa Schleife fuer das Maedchen.
    if (cub.bow) {
      ctx.save();
      ctx.translate(31, -76);
      ctx.rotate(-0.15);
      fillPolygon(
        ctx,
        [
          [0, 0],
          [-11, -6],
          [-11, 6],
        ],
        '#f7b8c8'
      );
      fillPolygon(
        ctx,
        [
          [0, 0],
          [11, -6],
          [11, 6],
        ],
        '#f7b8c8'
      );
      fillEllipse(ctx, 0, 0, 3.4, 3.4, '#e98aa5');
      ctx.restore();
    }

    // Kleine Fellstriche.
    for (let i = 0; i < 3; i++) {
      strokeLine(
        ctx,
        -24 + i * 14,
        -52 + i * 2,
        -20 + i * 14,
        -48 + i * 2,
        1,
        'rgba(160,187,208,0.32)'
      );
    }

    // Verspielter Glitzer beim Huepfen.
    if (cub.lift > 1.5) {
      const twinkle = 0.4 + 0.3 * Math.sin(time * 6 + cub.phase);
      fillEllipse(
        ctx,
        -30,
        -30,
        1.6,
        1.6,
        `rgba(255,255,255,${twinkle})`
      );
      fillEllipse(
        ctx,
        12,
        -18,
        1.2,
        1.2,
        `rgba(255,255,255,${twinkle * 0.8})`
      );
    }

    ctx.restore();
  }
}
