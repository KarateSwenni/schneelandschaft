import { clamp, easeInOutCubic, easeOutCubic, lerp, rand, TAU } from '../utils.js';
import { fillEllipse, fillPolygon, softShadow, sparkle } from '../draw.js';

// So lange bleibt die Eule auf der Fensterkante sitzen.
const PERCH_SECONDS = 10;

// Abstand zwischen Koerpermitte und Schneeoberflaeche beim Sitzen.
const PERCH_LIFT = 25;

/**
 * Schneeeule.
 *
 * Ist eine Fensterkante da, fliegt sie dorthin, laesst sich auf dem Schnee
 * nieder, sitzt 10 Sekunden und fliegt wieder davon. Ist kein Fenster
 * geoeffnet, dreht sie zwei bis drei Schleifen ueber dem Desktop und
 * verschwindet danach aus dem Bild.
 */
export class SnowOwl {
  constructor(scene) {
    this.scene = scene;
    this.layer = 'front';
    this.dead = false;

    this.phase = rand(0, 10);
    this.wingPhase = rand(0, TAU);
    this.vx = 0;
    this.vy = 0;
    this.bank = 0;
    this.dir = 1;

    this.blinkTimer = rand(1.6, 4.2);
    this.blink = 0;
    this.lookTimer = rand(1.2, 2.8);
    this.headTurn = 0;

    // Feine dunkle Federtupfen, damit die Eule nicht wie ein Schneeball wirkt.
    this.chestSpots = [];
    for (let i = 0; i < 9; i++) {
      this.chestSpots.push({
        x: rand(-8, 8),
        y: rand(-10, 15),
        r: rand(0.45, 1.1),
        a: rand(0.12, 0.32),
      });
    }

    this.landing = this.pickLanding();
    if (this.landing) {
      this.beginApproach();
    } else {
      this.beginLoopEntry();
    }
  }

  /** Sucht eine geeignete, moeglichst aktive Fensterkante. */
  pickLanding() {
    const windows = [];
    for (const surface of this.scene.surfaces.windows.values()) {
      if (!surface.alive || surface.kind !== 'window') continue;
      if (surface.width < 240) continue;
      if (surface.y < 70 || surface.y > this.scene.H * 0.82) continue;
      windows.push(surface);
    }
    if (!windows.length) return null;

    const activeId = Number(this.scene.surfaces.activeWindowId);
    let surface = windows.find((s) => Number(s.id) === activeId);
    if (!surface) surface = windows[Math.floor(Math.random() * windows.length)];

    const margin = Math.min(130, surface.width * 0.28);
    const x = rand(surface.x0 + margin, surface.x1 - margin);
    return { surface, x };
  }

  beginApproach() {
    const { surface, x } = this.landing;
    this.state = 'approach';
    this.stateTime = 0;
    this.dir = x < this.scene.W * 0.5 ? 1 : -1;
    this.startX = this.dir > 0 ? -90 : this.scene.W + 90;
    this.startY = surface.y - rand(100, 170);
    this.targetX = x;
    this.targetY = surface.topAt(x) - PERCH_LIFT;
    this.x = this.startX;
    this.y = this.startY;

    const dist = Math.hypot(this.targetX - this.startX, this.targetY - this.startY);
    this.approachDuration = clamp(dist / 260, 1.8, 4.2);
    this.wingPhase = 0;
  }

  beginLoopEntry() {
    this.landing = null;
    this.state = 'loop-entry';
    this.stateTime = 0;

    this.loopCenterX =
      this.scene.W * 0.5 + rand(-this.scene.W * 0.06, this.scene.W * 0.06);
    this.loopCenterY = this.scene.H * rand(0.24, 0.36);
    this.loopRX = clamp(this.scene.W * rand(0.2, 0.27), 160, 430);
    this.loopRY = this.loopRX * rand(0.3, 0.42);
    this.loopTarget = Math.random() < 0.5 ? 2 : 3;
    this.loopDir = Math.random() < 0.5 ? 1 : -1;

    const fromLeft = Math.random() < 0.5;
    this.dir = fromLeft ? 1 : -1;
    this.startX = fromLeft ? -90 : this.scene.W + 90;
    this.startY = this.loopCenterY - this.loopRY - rand(40, 110);

    const top = this.loopPoint(-Math.PI / 2);
    this.targetX = top.x;
    this.targetY = top.y;

    this.x = this.startX;
    this.y = this.startY;
    this.wingPhase = 0;

    const dist = Math.hypot(this.targetX - this.startX, this.targetY - this.startY);
    this.approachDuration = clamp(dist / 300, 1.4, 3.0);
  }

  loopPoint(angle) {
    return {
      x: this.loopCenterX + Math.cos(angle) * this.loopRX,
      y: this.loopCenterY + Math.sin(angle) * this.loopRY,
    };
  }

  beginLeave() {
    if (this.state === 'leave') return;
    const wasPerched = this.state === 'perch';

    this.state = 'leave';
    this.stateTime = 0;
    this.leaveStartX = this.x;
    this.leaveStartY = this.y;
    const toLeft = this.x < this.scene.W * 0.5;
    this.leaveTargetX = toLeft ? -140 : this.scene.W + 140;
    this.leaveTargetY = -130;
    this.leaveDuration = clamp(
      Math.hypot(
        this.leaveTargetX - this.leaveStartX,
        this.leaveTargetY - this.leaveStartY
      ) / rand(320, 390),
      1.4,
      3.0
    );

    if (wasPerched) {
      this.stirUpSnow();
    }
  }

  stirUpSnow() {
    const y = this.y + PERCH_LIFT;
    for (let i = 0; i < 9; i++) {
      this.scene.addPowder(
        this.x + rand(-22, 22),
        y - rand(0, 4),
        rand(-50, 50),
        -rand(10, 50),
        rand(0.7, 1.7),
        rand(0.45, 0.95)
      );
    }
  }

  becomePerched() {
    const surface = this.landing.surface;
    this.state = 'perch';
    this.stateTime = 0;
    this.perchTimer = PERCH_SECONDS;
    this.x = this.landing.x;
    this.y = surface.topAt(this.x) - PERCH_LIFT;
    this.vx = 0;
    this.vy = 0;
    this.bank = 0;
    this.wingPhase = 0;
    this.lookTimer = rand(0.8, 1.8);
    this.stirUpSnow();
  }

  update(dt, time) {
    this.phase += dt;
    this.updateFace(dt);

    if (this.state === 'approach' || this.state === 'loop-entry') {
      this.stateTime += dt;
      const p = clamp(this.stateTime / this.approachDuration, 0, 1);
      const e = easeInOutCubic(p);
      const prevX = this.x;
      const prevY = this.y;

      this.x = lerp(this.startX, this.targetX, e);
      this.y =
        lerp(this.startY, this.targetY, e) - Math.sin(Math.PI * e) * 46;

      this.trackVelocity(prevX, prevY, dt);
      this.wingPhase += dt * 15;
      this.bank = clamp(this.vx * 0.0016, -0.3, 0.3);

      if (p >= 1) {
        if (this.state === 'approach') {
          this.becomePerched();
        } else {
          this.state = 'loops';
          this.loopAngle = -Math.PI / 2;
          this.loopTravel = 0;
          this.loopSpeed = TAU / rand(2.9, 3.7);
          this.x = this.targetX;
          this.y = this.targetY;
        }
      }
      return;
    }

    if (this.state === 'perch') {
      const surface = this.landing.surface;
      if (!surface.alive) {
        this.beginLeave();
        return;
      }

      if (this.x < surface.x0 + 18) this.x = surface.x0 + 18;
      if (this.x > surface.x1 - 18) this.x = surface.x1 - 18;
      const targetY = surface.topAt(this.x) - PERCH_LIFT;
      this.y += (targetY - this.y) * Math.min(1, dt * 7);

      this.perchTimer -= dt;
      this.phase += dt * 1.4;
      this.wingPhase += dt * 1.6;

      if (this.perchTimer <= 0) this.beginLeave();
      return;
    }

    if (this.state === 'loops') {
      const prevX = this.x;
      const prevY = this.y;

      this.loopAngle += this.loopDir * this.loopSpeed * dt;
      this.loopTravel += this.loopSpeed * dt;

      const p = this.loopPoint(this.loopAngle);
      this.x = p.x;
      this.y = p.y + Math.sin(this.phase * 1.7) * 4;
      this.trackVelocity(prevX, prevY, dt);

      this.wingPhase += dt * 3.4;
      this.bank = clamp(this.vx * 0.0013, -0.3, 0.3);

      if (this.loopTravel >= this.loopTarget * TAU) this.beginLeave();
      return;
    }

    if (this.state === 'leave') {
      this.stateTime += dt;
      const p = clamp(this.stateTime / this.leaveDuration, 0, 1);
      const e = easeOutCubic(p);
      const prevX = this.x;
      const prevY = this.y;

      this.x = lerp(this.leaveStartX, this.leaveTargetX, e);
      this.y =
        lerp(this.leaveStartY, this.leaveTargetY, e) - Math.sin(Math.PI * e) * 28;

      this.trackVelocity(prevX, prevY, dt);
      this.wingPhase += dt * 16;
      this.bank = clamp(this.vx * 0.0016, -0.32, 0.32);

      if (p >= 1) this.dead = true;
    }
  }

  trackVelocity(prevX, prevY, dt) {
    if (dt <= 0) return;
    this.vx = (this.x - prevX) / dt;
    this.vy = (this.y - prevY) / dt;
    if (Math.abs(this.vx) > 4) this.dir = this.vx > 0 ? 1 : -1;
  }

  updateFace(dt) {
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blink = 1;
      this.blinkTimer = rand(2.4, 5.4);
    }
    this.blink = Math.max(0, this.blink - dt * 5.5);

    this.lookTimer -= dt;
    if (this.lookTimer <= 0) {
      this.lookTimer = rand(1.6, 3.8);
      this.headTurn = rand(-0.16, 0.16);
    } else {
      this.headTurn *= 1 - Math.min(1, dt * 2.5);
    }
  }

  draw(ctx, time) {
    const perched = this.state === 'perch';
    const bob = perched ? Math.sin(this.phase * 2.2) * 1.2 : 0;

    ctx.save();
    ctx.translate(this.x, this.y + bob);
    if (perched) {
      this.drawPerched(ctx, time);
    } else {
      ctx.rotate(this.bank);
      this.drawFlying(ctx, time);
    }
    ctx.restore();
  }

  drawFlying(ctx, time) {
    const flap = Math.sin(this.wingPhase);
    const wingLift = flap * 15;

    // Schwanz hinter dem Koerper.
    fillPolygon(
      ctx,
      [
        [-8, 12],
        [-4, 30],
        [3, 30],
        [9, 12],
      ],
      '#d5e6f3'
    );
    fillPolygon(
      ctx,
      [
        [-3, 13],
        [0, 27],
        [2, 27],
        [4, 13],
      ],
      'rgba(120,146,168,0.35)'
    );

    // Beide Fluegel, leicht nach hinten gestellt.
    this.drawWing(ctx, 1, wingLift);
    this.drawWing(ctx, -1, wingLift);

    // Koerper mit hellem Bauchgefieder.
    const body = ctx.createLinearGradient(0, -18, 0, 24);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.55, '#edf6fd');
    body.addColorStop(1, '#cfe2f1');
    ctx.beginPath();
    ctx.ellipse(0, 2, 13, 18, 0, 0, TAU);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,178,200,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Federtupfen auf der Brust.
    for (const spot of this.chestSpots) {
      fillEllipse(
        ctx,
        spot.x,
        spot.y,
        spot.r,
        spot.r * 1.3,
        `rgba(96,120,142,${spot.a})`
      );
    }

    // Kleine, angezogene Fuesse.
    fillEllipse(ctx, -4, 18, 2.4, 2, '#c9d9e6');
    fillEllipse(ctx, 4, 18, 2.4, 2, '#c9d9e6');

    this.drawHead(ctx, -17, 11.5, true);

    // Frostiger Glitzerstreifen hinter den Fluegeln.
    const twinkle = 0.35 + 0.35 * Math.sin(time * 5 + this.phase);
    sparkle(ctx, -34, 6, 3.2, twinkle, 'rgba(222,242,255,0.95)');
    sparkle(ctx, -27, -12, 2.2, twinkle * 0.7, 'rgba(222,242,255,0.9)');
  }

  drawWing(ctx, side, lift) {
    const points = [
      [side * 7, -10],
      [side * 22, -18 - lift * 0.9],
      [side * 40, -17 - lift * 1.15],
      [side * 50, -5 - lift * 1.3],
      [side * 47, 6 - lift * 0.55],
      [side * 28, 6],
      [side * 8, 1],
    ];
    fillPolygon(ctx, points, side > 0 ? '#f4fafe' : '#e8f2fa');
    fillEllipse(
      ctx,
      side * 45,
      -3 - lift * 1.05,
      6,
      4.5,
      side > 0 ? '#f4fafe' : '#e8f2fa',
      side * 0.35
    );

    // Dunkle Bänder an den Fluegelspitzen.
    for (let i = 0; i < 3; i++) {
      const t = 0.55 + i * 0.13;
      const x = side * 50 * t;
      const y = -6 - lift * (0.35 + t * 0.55) + i * 2.5;
      fillEllipse(ctx, x, y, 3.4, 1.4, 'rgba(92,112,130,0.4)', side * 0.3);
    }

    // Ein paar Schwungfedern.
    for (let i = 0; i < 3; i++) {
      const y = -2 - lift * 0.25 + i * 3;
      ctx.beginPath();
      ctx.moveTo(side * 20, y);
      ctx.lineTo(side * 40, y - 3 - lift * 0.35);
      ctx.strokeStyle = 'rgba(150,176,197,0.4)';
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }

  drawHead(ctx, y, radius, flying) {
    ctx.save();
    ctx.translate(0, y);
    ctx.rotate(this.headTurn * (flying ? 0.6 : 1));

    // Federohren.
    fillPolygon(
      ctx,
      [
        [-radius * 0.75, -radius * 0.5],
        [-radius * 0.98, -radius * 1.25],
        [-radius * 0.22, -radius * 0.78],
      ],
      '#e9f3fb'
    );
    fillPolygon(
      ctx,
      [
        [radius * 0.75, -radius * 0.5],
        [radius * 0.98, -radius * 1.25],
        [radius * 0.22, -radius * 0.78],
      ],
      '#e9f3fb'
    );

    // Kopf und helle Gesichtsscheiben.
    fillEllipse(ctx, 0, 0, radius, radius * 0.94, '#f9fcff');

    // Gesichtsscheiben.
    fillEllipse(
      ctx,
      -radius * 0.36,
      radius * 0.06,
      radius * 0.44,
      radius * 0.5,
      'rgba(255,255,255,0.92)'
    );
    fillEllipse(
      ctx,
      radius * 0.36,
      radius * 0.06,
      radius * 0.44,
      radius * 0.5,
      'rgba(255,255,255,0.92)'
    );

    // Gelbe Augen mit schwarzer Pupille, die beim Blinzeln zufallen.
    const open = Math.max(0.12, 1 - this.blink * 0.92);
    for (const side of [-1, 1]) {
      const ex = side * radius * 0.34;
      const ey = -radius * 0.02;
      fillEllipse(
        ctx,
        ex,
        ey,
        radius * 0.25,
        radius * 0.27 * open,
        '#ffcd3c'
      );
      fillEllipse(
        ctx,
        ex,
        ey,
        radius * 0.14,
        radius * 0.18 * open,
        '#20242a'
      );
      if (open > 0.5) {
        fillEllipse(
          ctx,
          ex - radius * 0.06,
          ey - radius * 0.07,
          radius * 0.05,
          radius * 0.06,
          'rgba(255,255,255,0.95)'
        );
      }
    }

    // Schnabel.
    fillPolygon(
      ctx,
      [
        [-radius * 0.14, radius * 0.24],
        [radius * 0.14, radius * 0.24],
        [0, radius * 0.58],
      ],
      '#3c4650'
    );
    fillPolygon(
      ctx,
      [
        [-radius * 0.07, radius * 0.3],
        [radius * 0.05, radius * 0.3],
        [0, radius * 0.48],
      ],
      '#7d8b98'
    );

    ctx.restore();
  }

  drawPerched(ctx, time) {
    // Weicher Schatten auf der Schneekante.
    softShadow(ctx, 0, PERCH_LIFT, 24, 6, 0.2);

    // Schwanz.
    fillPolygon(
      ctx,
      [
        [-9, 6],
        [-7, 30],
        [7, 30],
        [9, 6],
      ],
      '#e2eef8'
    );
    for (let i = 0; i < 3; i++) {
      fillEllipse(
        ctx,
        -4 + i * 4,
        23,
        1.4,
        5,
        'rgba(120,146,168,0.28)'
      );
    }

    // Koerper.
    const body = ctx.createLinearGradient(0, -20, 0, 22);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.5, '#f0f8fe');
    body.addColorStop(1, '#c9dded');
    ctx.beginPath();
    ctx.ellipse(0, -2, 14, 20, 0, 0, TAU);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = 'rgba(146,175,198,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Angelegte Fluegel.
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * 9, -1);
      ctx.rotate(side * 0.1);
      fillEllipse(ctx, 0, 0, 5.2, 16, side > 0 ? '#e6f1fa' : '#dceaf6');
      ctx.strokeStyle = 'rgba(146,175,198,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.2, 16, 0, 0, TAU);
      ctx.stroke();
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(-1.5, -8 + i * 6);
        ctx.lineTo(1.5, -5 + i * 6);
        ctx.strokeStyle = 'rgba(120,146,168,0.25)';
        ctx.stroke();
      }
      ctx.restore();
    }

    // Brustgefieder.
    for (const spot of this.chestSpots) {
      fillEllipse(
        ctx,
        spot.x * 0.8,
        spot.y * 0.9 - 2,
        spot.r,
        spot.r * 1.3,
        `rgba(96,120,142,${spot.a})`
      );
    }

    // Fuesse mit Zehen, die auf dem Schnee sitzen.
    for (const side of [-1, 1]) {
      const fx = side * 5.5;
      fillEllipse(ctx, fx, 22, 2.6, 2.1, '#c9d9e6');
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(fx + (i - 1) * 1.4, 23);
        ctx.lineTo(fx + (i - 1) * 2.6, 26);
        ctx.strokeStyle = '#9db3c6';
        ctx.lineWidth = 1.1;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }

    this.drawHead(ctx, -20, 12, false);

    // Ab und zu ein glitzernder Eiskristall im Fell.
    const glint = 0.25 + 0.25 * Math.sin(time * 2.2 + this.phase);
    sparkle(ctx, -13, -6, 2.4, glint, 'rgba(220,240,255,0.9)');
    sparkle(ctx, 10, 8, 2, glint * 0.8, 'rgba(220,240,255,0.85)');
  }
}
