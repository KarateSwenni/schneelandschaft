import {
  clamp,
  easeInOutCubic,
  easeOutCubic,
  lerp,
  pick,
  rand,
  TAU,
} from '../utils.js';
import {
  fillEllipse,
  fillPolygon,
  fillRoundRect,
  softShadow,
  sparkle,
  strokeLine,
} from '../draw.js';

/**
 * Weihnachtsmann mit Schlitten und drei Rentieren. Fliegt gelegentlich
 * mit gluehendem Rentier-Nase und Glitzerstreifen ueber den Bildschirm.
 */
export class Santa {
  constructor(scene) {
    this.scene = scene;
    this.layer = 'sky';
    this.dead = false;
    this.dir = Math.random() < 0.5 ? 1 : -1;
    this.scale = Math.max(0.72, Math.min(1.35, scene.H / 900));
    this.speed = (scene.W + 900) / rand(16, 21);
    this.x = this.dir > 0 ? -520 : scene.W + 520;
    this.baseY = scene.H * rand(0.1, 0.16);
    this.y = this.baseY;
    this.t = rand(0, 5);
    this.phase = rand(0, 10);
    this.sparkles = [];
    this.sparkleTimer = 0;

    // Reisezustand: fliegen -> Geschenke verlieren -> in der Luft stoppen ->
    // hinausspringen -> zu Fuss einsammeln -> hochschweben -> feiern -> weiter.
    this.mode = 'fly';
    this.willDrop = true;
    this.dropAt = rand(3.5, 8);
    this.dropped = false;
    this.gifts = [];
    this.carried = 0;
    this.gallopRate = 7;
    this.stopFromX = 0;
    this.stopX = 0;
    this.stopY = 0;
    this.hoverT = 0;
    this.jumpT = 0;
    this.jumpFromX = 0;
    this.jumpFromY = 0;
    this.jumpToX = 0;
    this.jumpToY = 0;
    this.ascendT = 0;
    this.ascendFromX = 0;
    this.ascendFromY = 0;
    this.santaX = 0;
    this.santaY = 0;
    this.returnX = 0;
    this.walkPhase = 0;
    this.walkDir = this.dir;
    this.stepTimer = 0;
    this.stepSide = 1;
    this.pickupPause = 0;

    // Nach dem Aufsteigen: Zuegel schwingen, "HoHoHo" und danach grinsen.
    this.celebrateT = 0;
    this.grin = false;

    // Das dritte Rentier hat einen ueber den Durst getrunken und lallt.
    this.slurLeft = 0;
    this.slurPhase = 0;
  }

  update(dt, time) {
    this.t += dt;

    if (this.mode === 'fly') this.updateFly(dt);
    else if (this.mode === 'hover') this.updateHover(dt);
    else if (this.mode === 'jump') this.updateJump(dt);
    else if (this.mode === 'walk') this.updateWalk(dt);
    else if (this.mode === 'ascend') this.updateAscend(dt);
    else if (this.mode === 'celebrate') this.updateCelebrate(dt);

    if (this.slurLeft > 0) {
      this.slurLeft = Math.max(0, this.slurLeft - dt);
      this.slurPhase += dt;
    }

    this.updateGifts(dt);
    this.updateSparkles(dt);
  }

  updateFly(dt) {
    this.x += this.dir * this.speed * dt;
    this.y = this.baseY + Math.sin(this.t * 1.05 + this.phase) * 9;
    this.gallopRate = 7;

    const inView = this.x > 220 && this.x < this.scene.W - 220;
    // Waehrend der Pflug seine freie Passage bekommt, wartet der
    // Weihnachtsmann mit dem Abstieg und dem Verteilen der Geschenke.
    const plowBusy =
      this.scene.director &&
      (this.scene.director.plowPending || this.scene.director.plowActive());
    if (
      !this.dropped &&
      this.willDrop &&
      this.t >= this.dropAt &&
      inView &&
      !plowBusy
    ) {
      this.dropGifts();
      this.startHover();
    }

    if (
      (this.dir > 0 && this.x > this.scene.W + 560) ||
      (this.dir < 0 && this.x < -560)
    ) {
      this.dead = true;
    }
  }

  /** Schlitten stoppt in der Luft; die Rentiere machen Pause. */
  startHover() {
    this.mode = 'hover';
    this.layer = 'ground';
    this.hoverT = 0;
    this.stopFromX = this.x;
    this.stopX = clamp(
      this.x + this.dir * rand(20, 55),
      140 * this.scale,
      this.scene.W - 140 * this.scale
    );
    this.stopY = this.y;
    this.gallopRate = 1.05;
  }

  updateHover(dt) {
    this.hoverT += dt;
    const k = easeInOutCubic(Math.min(1, this.hoverT / 0.7));
    this.x = lerp(this.stopFromX, this.stopX, k);
    this.y = this.stopY + Math.sin(this.t * 1.5) * 2.5;

    if (this.hoverT >= 0.9) this.startJump();
  }

  startJump() {
    this.mode = 'jump';
    this.jumpT = 0;
    this.jumpFromX = this.x + this.dir * 10 * this.scale;
    this.jumpFromY = this.y - 18 * this.scale;
    this.jumpToX = clamp(
      this.x - this.dir * rand(55, 105) * this.scale,
      40,
      this.scene.W - 40
    );
    this.jumpToY = this.scene.groundTop(this.jumpToX);
    this.santaX = this.jumpFromX;
    this.santaY = this.jumpFromY;
    this.walkDir = this.jumpToX >= this.jumpFromX ? 1 : -1;
  }

  updateJump(dt) {
    this.hoverSleigh();
    this.jumpT = Math.min(1, this.jumpT + dt / 1.1);
    const k = easeInOutCubic(this.jumpT);
    const fall = this.jumpT * this.jumpT;
    const hop = Math.sin(Math.PI * this.jumpT) * 26 * this.scale;

    this.santaX = lerp(this.jumpFromX, this.jumpToX, k);
    this.santaY = lerp(this.jumpFromY, this.jumpToY, fall) - hop;

    // Kleine Glitzerspur waehrend des Sprungs.
    if (Math.random() < dt * 18) {
      this.sparkles.push({
        x: this.santaX + rand(-12, 12),
        y: this.santaY + rand(-14, 10),
        vx: rand(-18, 18),
        vy: rand(-24, -4),
        life: 0,
        maxLife: rand(0.4, 0.9),
        size: rand(1.0, 2.4),
      });
    }

    if (this.jumpT >= 1) {
      this.mode = 'walk';
      this.santaX = this.jumpToX;
      this.santaY = this.jumpToY;
      this.returnX = clamp(
        this.x - this.dir * 34 * this.scale,
        30,
        this.scene.W - 30
      );
      this.walkPhase = 0;
      this.stepTimer = 0;

      this.scene.addPowder(
        this.santaX,
        this.santaY - 2,
        rand(-26, 26),
        rand(-38, -10),
        rand(1.0, 2.2),
        rand(0.4, 0.9)
      );
    }
  }

  hoverSleigh() {
    this.y = this.stopY + Math.sin(this.t * 1.5) * 2.5;
  }

  nearestGift() {
    let best = null;
    let bestD = Infinity;
    for (const g of this.gifts) {
      if (g.collected) continue;
      const d = Math.abs(g.x - this.santaX);
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
    return best;
  }

  updateWalk(dt) {
    this.hoverSleigh();

    // Nach jedem Geschenk kurz innehalten – gemuetlich einsammeln.
    if (this.pickupPause > 0) {
      this.pickupPause = Math.max(0, this.pickupPause - dt);
      this.walkPhase += dt * 2;
      return;
    }

    const gift = this.nearestGift();
    const targetX = gift ? gift.x : this.returnX;
    const dx = targetX - this.santaX;
    this.santaY = this.scene.groundTop(this.santaX);

    if (Math.abs(dx) > 2) {
      this.walkDir = dx > 0 ? 1 : -1;
      const speed = 42 * this.scale;
      const step = Math.min(Math.abs(dx), speed * dt);
      this.santaX += Math.sign(dx) * step;
      this.walkPhase += step * 0.16;
      this.santaY = this.scene.groundTop(this.santaX);

      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = 0.3;
        this.stepSide *= -1;
        this.scene.surfaces.addFootprint(
          this.scene.ground,
          this.santaX + this.stepSide * 4,
          0,
          0.85,
          'boot'
        );
      }
    }

    if (gift && gift.landed) {
      const reach = 16 * this.scale;
      if (Math.abs(gift.x - this.santaX) <= reach) this.collectGift(gift);
    }

    if (!this.nearestGift() && Math.abs(this.returnX - this.santaX) < 5) {
      this.startAscend();
    }
  }

  collectGift(gift) {
    gift.collected = true;
    this.carried++;
    this.pickupPause = rand(0.3, 0.55);
    this.scene.ground.dent(gift.x, 1.0, 9);
    this.scene.addPowder(
      gift.x,
      gift.y - 4,
      rand(-22, 22),
      rand(-52, -16),
      rand(1.0, 2.2),
      rand(0.4, 0.9)
    );
    for (let i = 0; i < 8; i++) {
      this.sparkles.push({
        x: gift.x + rand(-8, 8),
        y: gift.y - rand(6, 20),
        vx: rand(-30, 30),
        vy: rand(-40, 5),
        life: 0,
        maxLife: rand(0.6, 1.3),
        size: rand(1.4, 3.0),
      });
    }
  }

  /** Der Weihnachtsmann schwebt mit den Geschenken zum Schlitten hoch. */
  startAscend() {
    this.mode = 'ascend';
    this.ascendT = 0;
    this.ascendFromX = this.santaX;
    this.ascendFromY = this.santaY;
    this.gallopRate = 1.05;
  }

  updateAscend(dt) {
    this.hoverSleigh();
    // Etwas gemaechlicher zurueck zum Schlitten schweben.
    this.ascendT = Math.min(1, this.ascendT + dt / 2.6);
    const k = easeInOutCubic(this.ascendT);
    const seatX = this.x + this.dir * 8 * this.scale;
    const seatY = this.y - 18 * this.scale;
    const floatArc = Math.sin(Math.PI * k) * 20 * this.scale;
    this.walkDir = seatX >= this.santaX ? 1 : -1;

    this.santaX = lerp(this.ascendFromX, seatX, k);
    this.santaY = lerp(this.ascendFromY, seatY, k) - floatArc;

    if (Math.random() < dt * 26) {
      this.sparkles.push({
        x: this.santaX + rand(-16, 16),
        y: this.santaY + rand(-24, 12),
        vx: rand(-16, 16),
        vy: rand(-28, -6),
        life: 0,
        maxLife: rand(0.5, 1.1),
        size: rand(1.2, 2.8),
      });
    }

    if (this.ascendT >= 1) this.startCelebrate();
  }

  /** Zurueck im Schlitten: Zuegel schwingen, Rentiere laufen wieder an. */
  startCelebrate() {
    this.mode = 'celebrate';
    this.layer = 'sky';
    this.celebrateT = 0;
    this.gallopRate = 1.1;
    this.grin = true;
  }

  updateCelebrate(dt) {
    this.celebrateT += dt;
    const k = easeOutCubic(Math.min(1, this.celebrateT / 0.9));
    this.gallopRate = lerp(1.1, 7, k);
    this.x += this.dir * this.speed * 0.9 * dt;
    this.y = this.baseY + Math.sin(this.t * 1.05 + this.phase) * 9;

    if (this.celebrateT > 2.8) {
      this.mode = 'fly';
      this.gallopRate = 7;
      // Das dritte Rentier lallt noch ein Stueck beim Weiterfliegen.
      this.slurLeft = 9.5;
      this.slurPhase = 0;
    }
  }

  updateGifts(dt) {
    const ground = this.scene.ground;
    for (const g of this.gifts) {
      if (g.collected || g.landed) continue;

      g.vy += 820 * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.rot += g.spin * dt;
      g.x = clamp(g.x, 14, this.scene.W - 14);

      const top = this.scene.groundTop(g.x);
      if (g.y >= top) {
        g.y = top;
        g.landed = true;
        g.vy = 0;
        g.vx = 0;
        g.rot = rand(-0.3, 0.3);
        if (ground) ground.dent(g.x, 0.9, 10);
        this.scene.addPowder(
          g.x,
          top - 2,
          rand(-18, 18),
          rand(-34, -8),
          rand(0.9, 1.9),
          rand(0.35, 0.8)
        );
      }
    }
  }

  updateSparkles(dt) {
    this.sparkleTimer -= dt;
    if (this.sparkleTimer <= 0 && this.mode !== 'walk') {
      this.sparkleTimer = 0.045;
      this.sparkles.push({
        x: this.x - this.dir * 60 * this.scale + rand(-14, 14),
        y: this.y + rand(-16, 18) * this.scale,
        vx: -this.dir * rand(10, 40),
        vy: rand(-12, 10),
        life: 0,
        maxLife: rand(0.8, 1.7),
        size: rand(1.4, 3.4),
      });
    }

    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const p = this.sparkles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 6 * dt;
      if (p.life >= p.maxLife) this.sparkles.splice(i, 1);
    }
  }

  dropGifts() {
    this.dropped = true;
    const colors = ['#c8303c', '#2f8f5b', '#d9a520', '#3468b8'];
    const ribbons = ['#f5d97a', '#f7fafc', '#e8b84a', '#d33a44'];
    // Drei Geschenke purzeln aus dem Sack ueber der Lehne.
    const count = 3;

    for (let i = 0; i < count; i++) {
      const back = (34 + i * 18) * this.scale;
      this.gifts.push({
        x: this.x - this.dir * (back + rand(-6, 6)),
        y: this.y + rand(-4, 10) * this.scale,
        vx: -this.dir * rand(15, 55) + rand(-16, 16),
        vy: rand(-10, 30),
        rot: rand(0, TAU),
        spin: rand(-5, 5),
        size: rand(8, 12.5),
        color: pick(colors),
        ribbon: pick(ribbons),
        landed: false,
        collected: false,
      });
    }
  }

  draw(ctx, time) {
    // Glitzerstreifen (Weltkoordinaten, nicht gespiegelt)
    for (const p of this.sparkles) {
      const t = p.life / p.maxLife;
      sparkle(ctx, p.x, p.y, p.size * (1 - t * 0.4), (1 - t) * 0.9, '#ffe9c2');
    }

    const onBoard =
      this.mode === 'fly' ||
      this.mode === 'hover' ||
      this.mode === 'celebrate';

    if (onBoard) {
      // Zurueck im Schlitten: Zuegel schwingen, Rentiere laufen wieder an.
      const whip =
        this.mode === 'celebrate'
          ? Math.sin(this.celebrateT * 11) *
            clamp(this.celebrateT * 2.5, 0, 1)
          : 0;
      this.drawRig(ctx, time, this.x, this.y, this.gallopRate, true, whip);
    } else {
      // Der Schlitten schwebt ohne Fahrer in der Luft, die Rentiere legen
      // eine Pause ein, waehrend der Weihnachtsmann unten einsammelt.
      this.drawRig(ctx, time, this.x, this.y, 0.6, false);

      const airborne = this.mode === 'jump' || this.mode === 'ascend';
      let tilt = 0;
      if (this.mode === 'jump') {
        tilt = Math.sin(Math.PI * this.jumpT) * 0.26;
      } else if (this.mode === 'ascend') {
        tilt = -Math.sin(Math.PI * this.ascendT) * 0.2;
      }

      drawWalkingSanta(
        ctx,
        this.santaX,
        this.santaY,
        this.scale,
        this.walkDir,
        this.mode === 'walk' ? this.walkPhase : this.t * 2.2,
        this.carried,
        tilt,
        airborne
      );
    }

    this.drawGifts(ctx);

    // "HoHoHo!" direkt nach dem Zurueckkehren.
    if (
      this.mode === 'celebrate' &&
      this.celebrateT > 0.15 &&
      this.celebrateT < 2.1
    ) {
      const pop = clamp((this.celebrateT - 0.15) / 0.25, 0, 1);
      drawSpeechBubble(
        ctx,
        this.x + this.dir * 16 * this.scale,
        this.y - (94 + Math.sin(this.celebrateT * 8) * 2) * this.scale,
        'HoHoHo!',
        this.scale * (0.8 + 0.3 * pop),
        'rgba(255,250,242,0.95)',
        '#b8242f',
        '#5a1c1c'
      );
    }

    // Das dritte Rentier lallt noch beim Weiterfliegen.
    if (this.slurLeft > 0) {
      const cycle = 0.95;
      const idx = Math.floor(this.slurPhase / cycle);
      const local = (this.slurPhase % cycle) / cycle;
      const texts = ['Hicks!', 'Prost...', '*hicks*', 'Hicks!'];
      const rise = local * 14 * this.scale;
      const wob = Math.sin(this.slurPhase * 5.5) * 4 * this.scale;
      drawSpeechBubble(
        ctx,
        this.x + this.dir * 252 * this.scale + wob,
        this.y - 58 * this.scale - rise,
        texts[idx % texts.length],
        this.scale * 0.8,
        'rgba(255,255,255,0.9)',
        '#5a8a4a',
        '#2c4a24'
      );
    }
  }

  drawRig(ctx, time, x, y, gallopRate, withSanta, whip = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(this.dir * this.scale, this.scale);
    if (this.mode === 'fly') {
      ctx.rotate(Math.sin(this.t * 1.05 + this.phase + 0.7) * 0.018);
    }

    // Warmer Schein
    const glow = ctx.createRadialGradient(-20, -40, 10, -20, -40, 190);
    glow.addColorStop(0, 'rgba(255,198,130,0.13)');
    glow.addColorStop(0.5, 'rgba(255,190,130,0.05)');
    glow.addColorStop(1, 'rgba(255,190,130,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(-20, -40, 190, 0, TAU);
    ctx.fill();

    const gallop = this.t * gallopRate + this.phase;

    // Rentiere ziehen vor dem Schlitten (positive lokale X-Richtung).
    // Von hinten nach vorne gezeichnet, damit die Ueberlappung stimmt.
    // Ist der Weihnachtsmann unterwegs, gönnen sie sich eine Pause:
    // das erste am Schlitten raucht, das zweite sitzt und trinkt Kaffee,
    // das dritte (Leitrentier) trinkt Schnaps und lallt beim Weiterfliegen.
    const breakTime = !withSanta;
    const drunkHic =
      breakTime || this.slurLeft > 0 ? Math.sin(time * 10.5) * 1.1 : 0;

    drawReindeer(
      ctx,
      252,
      -18 + Math.sin(gallop + 0.4) * 3 + drunkHic,
      gallop + 1.6,
      true,
      breakTime ? { kind: 'bottle' } : null,
      time
    );
    drawReindeer(
      ctx,
      190,
      -16 + Math.sin(gallop + 1.2) * 3,
      gallop + 0.9,
      false,
      breakTime ? { kind: 'coffee', sit: true } : null,
      time
    );
    drawReindeer(
      ctx,
      128,
      -18 + Math.sin(gallop + 2.1) * 3,
      gallop,
      false,
      breakTime ? { kind: 'cigar' } : null,
      time
    );

    // Geschirr
    ctx.strokeStyle = 'rgba(120,40,44,0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(54, -28);
    ctx.quadraticCurveTo(95, -30, 122, -20);
    ctx.moveTo(54, -26);
    ctx.quadraticCurveTo(120, -26, 184, -18);
    ctx.moveTo(54, -24);
    ctx.quadraticCurveTo(150, -24, 246, -20);
    ctx.stroke();
    for (const gx of [70, 110, 150, 200, 240]) {
      fillEllipse(ctx, gx, -25 + Math.sin(gx * 0.1) * 2, 1.5, 1.5, '#f0c76a');
    }

    drawSleigh(ctx, time, this.t, withSanta, {
      whip,
      grin: this.grin || this.mode === 'celebrate',
      hoho: this.mode === 'celebrate' && this.celebrateT < 2.1,
    });

    ctx.restore();
  }

  drawGifts(ctx) {
    for (const g of this.gifts) {
      if (g.collected) continue;
      const half = (g.size * 1.15) / 2;
      ctx.save();
      ctx.translate(g.x, g.y - half);
      ctx.rotate(g.rot);
      drawGift(ctx, g.size, g.color, g.ribbon);
      ctx.restore();
    }
  }
}

export function drawReindeer(ctx, x, y, phase, lead, pose = null, time = 0) {
  ctx.save();
  ctx.translate(x, y);

  // Beim Kaffeetrinken setzt sich das Rentier in der Luft auf.
  if (pose && pose.sit) {
    ctx.translate(0, 2);
    ctx.rotate(-0.44);
  }

  const idle = !!pose;
  const legColor = '#40281c';
  const legAmp = idle ? 0.9 : 9;
  for (let i = 0; i < 4; i++) {
    const swing = Math.sin(phase + i * 1.35) * legAmp;
    const hipX = -13 + i * 8.5;
    ctx.beginPath();
    ctx.moveTo(hipX, 3);
    ctx.quadraticCurveTo(hipX + swing * 0.35, 12, hipX + swing, 23);
    ctx.strokeStyle = i % 2 === 0 ? legColor : '#533523';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Koerper
  ctx.beginPath();
  ctx.ellipse(0, 0, 21, 9.5, -0.07, 0, TAU);
  ctx.fillStyle = '#5a3a28';
  ctx.fill();

  // Hals
  ctx.beginPath();
  ctx.moveTo(11, -4);
  ctx.quadraticCurveTo(21, -12, 25, -25);
  ctx.lineTo(34, -23);
  ctx.quadraticCurveTo(29, -9, 21, 1);
  ctx.closePath();
  ctx.fillStyle = '#5a3a28';
  ctx.fill();

  // Kopf
  fillEllipse(ctx, 30, -26, 8, 5.6, '#5a3a28', -0.32);
  fillEllipse(ctx, 36, -24, 3.6, 2.4, '#4a2e20', -0.3);
  fillEllipse(ctx, 33, -28, 1.3, 1.3, '#150e0a');

  // Ohren
  fillPolygon(ctx, [[25, -30], [21.5, -38], [29, -33]], '#4a2e20');
  fillPolygon(ctx, [[31, -31], [30, -39], [35, -33]], '#4a2e20');

  // Geweih
  ctx.strokeStyle = '#3a2418';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(25, -31);
  ctx.quadraticCurveTo(20, -41, 14, -46);
  ctx.moveTo(21, -38);
  ctx.lineTo(15, -40);
  ctx.moveTo(18, -42);
  ctx.lineTo(20, -49);
  ctx.moveTo(30, -32);
  ctx.quadraticCurveTo(33, -42, 30, -49);
  ctx.moveTo(31, -41);
  ctx.lineTo(37, -44);
  ctx.stroke();

  // Schwanz
  fillEllipse(ctx, -21, -2, 4, 3.2, '#4a2e20');

  if (lead) {
    const noseGlow = ctx.createRadialGradient(39, -22, 0, 39, -22, 9);
    noseGlow.addColorStop(0, 'rgba(255,120,105,0.85)');
    noseGlow.addColorStop(0.5, 'rgba(255,90,80,0.35)');
    noseGlow.addColorStop(1, 'rgba(255,90,80,0)');
    ctx.fillStyle = noseGlow;
    ctx.beginPath();
    ctx.arc(39, -22, 9, 0, TAU);
    ctx.fill();
    fillEllipse(ctx, 39, -22, 2.3, 2.3, '#ff7566');
  }

  if (pose) drawReindeerBreak(ctx, time, pose);

  ctx.restore();
}

/** Pausen-Requisiten: Zigarre, Kaffee oder Schnapsflasche. */
function drawReindeerBreak(ctx, time, pose) {
  if (!pose) return;
  const puff = time * 2.1;

  if (pose.kind === 'cigar') {
    drawCigar(ctx, puff);
  } else if (pose.kind === 'coffee') {
    drawCoffee(ctx, puff, pose.sit);
  } else if (pose.kind === 'bottle') {
    drawSchnapps(ctx, puff);
  }
}

/** Kaffeetasse mit Henkel und Dampf. */
function drawCoffee(ctx, puff, sit) {
  ctx.save();
  ctx.translate(30, sit ? -30 : -32);
  ctx.rotate(-0.16);
  fillRoundRect(ctx, -4.2, -1.8, 8.4, 7, 1.8, '#f7fafc');
  ctx.fillStyle = '#c8303c';
  ctx.fillRect(-4.2, 0.6, 8.4, 2.1);
  ctx.fillStyle = '#8a5a34';
  fillEllipse(ctx, 0, -1.6, 3.2, 1.4, '#7a4a28');

  ctx.strokeStyle = '#eef4f8';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(4.4, 1.7, 2.4, -1.25, 1.25);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1.1;
  for (let s = 0; s < 2; s++) {
    const t = (puff + s * 1.4) % 2.4;
    ctx.globalAlpha = 0.55 * (1 - t / 2.4);
    ctx.beginPath();
    ctx.moveTo(-1 + s * 2.6, -4 - t * 6);
    ctx.quadraticCurveTo(
      -3.5 + s * 2.6 + Math.sin(t * 3 + s) * 1.6,
      -8 - t * 6,
      0 + s * 2.6,
      -12 - t * 6
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/** Zigarre mit gluehender Spitze und aufsteigendem Rauch. */
function drawCigar(ctx, puff) {
  ctx.save();
  ctx.translate(37, -23);
  ctx.rotate(-0.2);
  fillRoundRect(ctx, 0, -1.3, 9.5, 2.7, 1.2, '#5a3a28');
  fillRoundRect(ctx, 7.2, -1.5, 3, 3.2, 1.4, '#e8b84a');
  fillEllipse(ctx, 9.9, 0, 1.6, 1.6, '#ff8a45');

  ctx.fillStyle = 'rgba(230,235,240,0.42)';
  for (let s = 0; s < 3; s++) {
    const t = (puff * 0.85 + s * 0.9) % 2.7;
    const r = 1.2 + t * 1.5;
    ctx.beginPath();
    ctx.arc(10 + Math.sin(t * 2.2 + s) * 2.4, -4 - t * 7, r, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** Schnapsflasche am Mund, rote Wangen und ein Hickser. */
function drawSchnapps(ctx, puff) {
  // Waagerecht angesetzt, Flaschenkoerper zeigt schraeg nach oben.
  ctx.save();
  ctx.translate(34, -24);
  ctx.rotate(-0.5 + Math.sin(puff * 1.7) * 0.05);

  fillRoundRect(ctx, 0, -1.5, 5, 3, 1.1, '#3d6b3a');
  fillRoundRect(ctx, 4.5, -2.7, 2.2, 5.4, 0.9, '#2f5a2f');
  fillRoundRect(ctx, 6.4, -4.4, 10, 8.8, 2.4, '#4f8a46');
  fillRoundRect(ctx, 8.6, -3.3, 5.2, 6.6, 1.2, '#f0e6c8');
  fillRoundRect(ctx, 9.4, -2.4, 1.2, 4.8, 0.5, '#b0474a');
  fillRoundRect(ctx, 11.2, -1.6, 1, 3.2, 0.4, '#b0474a');
  fillEllipse(ctx, 15.6, -3.2, 1.1, 3.2, 'rgba(255,255,255,0.3)');
  ctx.restore();

  // Rote Wangen und ein kleiner Hicks-Stern.
  fillEllipse(ctx, 33, -28.5, 2.4, 1.5, 'rgba(230,120,120,0.5)');
  ctx.fillStyle = 'rgba(255,220,140,0.9)';
  ctx.beginPath();
  ctx.arc(41, -31 - Math.sin(puff * 2.4) * 1.5, 1.3, 0, TAU);
  ctx.fill();
}

function drawSleigh(ctx, time, t, withSanta = true, extras = {}) {
  const whip = extras.whip || 0;
  const grin = !!extras.grin;
  const hoho = !!extras.hoho;

  // Kufen
  ctx.strokeStyle = '#c9d8e6';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-74, 6);
  ctx.lineTo(46, 6);
  ctx.quadraticCurveTo(70, 6, 72, -12);
  ctx.quadraticCurveTo(72, -22, 62, -20);
  ctx.stroke();

  ctx.strokeStyle = '#8fa6bb';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-60, 2);
  ctx.lineTo(42, 2);
  ctx.stroke();

  // Wagenkasten
  const body = ctx.createLinearGradient(0, -62, 0, -6);
  body.addColorStop(0, '#c8303c');
  body.addColorStop(0.6, '#a51f2b');
  body.addColorStop(1, '#7e1620');
  ctx.beginPath();
  ctx.moveTo(-60, -8);
  ctx.bezierCurveTo(-64, -40, -44, -60, -12, -61);
  ctx.lineTo(36, -61);
  ctx.bezierCurveTo(58, -61, 64, -44, 58, -28);
  ctx.lineTo(52, -8);
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();

  // Goldene Zierlinien
  ctx.strokeStyle = '#f0c76a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-52, -50);
  ctx.bezierCurveTo(-38, -60, 10, -60, 40, -50);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,214,140,0.55)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-46, -20);
  ctx.quadraticCurveTo(-10, -30, 40, -22);
  ctx.stroke();

  // Lehne
  ctx.beginPath();
  ctx.moveTo(-60, -10);
  ctx.quadraticCurveTo(-70, -34, -54, -48);
  ctx.strokeStyle = '#7e1620';
  ctx.lineWidth = 5;
  ctx.stroke();

  // Laterne
  const lantern = ctx.createRadialGradient(56, -38, 0, 56, -38, 20);
  lantern.addColorStop(0, 'rgba(255,220,150,0.8)');
  lantern.addColorStop(0.35, 'rgba(255,200,120,0.25)');
  lantern.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = lantern;
  ctx.beginPath();
  ctx.arc(56, -38, 20, 0, TAU);
  ctx.fill();
  fillEllipse(ctx, 56, -38, 3, 4, '#ffd98a');

  // Sack im Fond, hinter dem Weihnachtsmann
  ctx.beginPath();
  ctx.ellipse(-36, -42, 16, 19, -0.22, 0, TAU);
  ctx.fillStyle = '#8a5a34';
  ctx.fill();
  ctx.strokeStyle = 'rgba(80,45,20,0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  fillEllipse(ctx, -30, -58, 5, 3.2, '#b07a48', -0.3);
  fillEllipse(ctx, -31, -59, 1.9, 1.3, '#6d4526');

  // Geschenke lugen oben aus dem Sack.
  ctx.save();
  ctx.translate(-43, -63);
  ctx.rotate(-0.3);
  drawGift(ctx, 5.6, '#2f8f5b', '#f5d97a');
  ctx.restore();

  ctx.save();
  ctx.translate(-33, -65);
  ctx.rotate(0.24);
  drawGift(ctx, 5, '#3468b8', '#f7fafc');
  ctx.restore();

  ctx.save();
  ctx.translate(-39, -68);
  ctx.rotate(0.06);
  drawGift(ctx, 4.2, '#d9a520', '#d33a44');
  ctx.restore();

  if (withSanta) {
    // Weihnachtsmann
    const wave = Math.sin(time * 3.2) * 0.35;

  // Beine
  fillEllipse(ctx, 4, -12, 5, 8, '#2c2f3a', -0.1);
  fillEllipse(ctx, 16, -12, 5, 8, '#2c2f3a', 0.1);

  // Mantel
  const coat = ctx.createLinearGradient(0, -56, 0, -12);
  coat.addColorStop(0, '#d33a44');
  coat.addColorStop(1, '#9c1b27');
  ctx.beginPath();
  ctx.ellipse(10, -32, 15, 19, 0, 0, TAU);
  ctx.fillStyle = coat;
  ctx.fill();

  // Guertel
  ctx.fillStyle = '#2b2b33';
  ctx.fillRect(0, -34, 21, 5);
  fillEllipse(ctx, 10, -31.5, 2.6, 2.6, '#f0c76a');

  // Arm mit Zuegeln (schwingt, wenn der Weihnachtsmann wieder anfeuert).
  const handX = 36 + whip * 3;
  const handY = -30 - whip * 10;
  ctx.strokeStyle = '#a51f2b';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(16, -40);
  ctx.quadraticCurveTo(28 + whip * 2, -38 - whip * 4, handX, handY);
  ctx.stroke();

  // Kleine Bewegungsstriche an der Hand.
  if (Math.abs(whip) > 0.3) {
    ctx.strokeStyle = `rgba(240,199,106,${0.3 + Math.abs(whip) * 0.45})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(handX + 5, handY - 7);
    ctx.lineTo(handX + 9, handY - 12);
    ctx.moveTo(handX + 9, handY - 3);
    ctx.lineTo(handX + 14, handY - 6);
    ctx.stroke();
  }

  // Winksender Arm
  ctx.save();
  ctx.translate(-2, -42);
  ctx.rotate(-0.5 + wave);
  ctx.strokeStyle = '#b8242f';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-8, -18);
  ctx.stroke();
  fillEllipse(ctx, -9, -20, 4, 4, '#f3c9a4');
  ctx.restore();

  // Kopf
  fillEllipse(ctx, 11, -59, 8, 8.4, '#f3c9a4');
  // Bart
  ctx.beginPath();
  ctx.moveTo(4, -58);
  ctx.quadraticCurveTo(2, -44, 11, -41);
  ctx.quadraticCurveTo(20, -44, 18, -58);
  ctx.quadraticCurveTo(11, -53, 4, -58);
  ctx.closePath();
  ctx.fillStyle = '#f7fafc';
  ctx.fill();
  // Augen und Nase
  fillEllipse(ctx, 8, -62, 1.1, 1.2, '#2a1a12');
  fillEllipse(ctx, 14.5, -62, 1.1, 1.2, '#2a1a12');
  fillEllipse(ctx, 11.5, -58.5, 2, 1.7, '#e0a082');
  fillEllipse(ctx, 6.4, -58.5, 2.2, 1.3, 'rgba(230,140,140,0.45)');

  if (hoho) {
    // Lachender, offener Mund waehrend "HoHoHo!".
    fillEllipse(ctx, 11.5, -55.1, 3.2, 2.6, '#5a2418');
    fillEllipse(ctx, 11.5, -54.1, 2.2, 1, '#f7fafc');
  } else if (grin) {
    // Zufriedenes Grinsen nach dem Anfeuern.
    ctx.beginPath();
    ctx.arc(11.5, -56.4, 3.8, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.strokeStyle = '#6b3326';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  // Muetze
  ctx.beginPath();
  ctx.moveTo(3, -66);
  ctx.quadraticCurveTo(4, -82, 18, -80);
  ctx.quadraticCurveTo(24, -80, 22, -70);
  ctx.closePath();
  ctx.fillStyle = '#c8303c';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(2, -66);
  ctx.quadraticCurveTo(11, -69, 21, -67);
  ctx.stroke();
  fillEllipse(ctx, 22, -81, 3.4, 3.4, '#ffffff');

  // Zuegel in der Hand des schwingenden Arms
  ctx.strokeStyle = 'rgba(120,40,44,0.8)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(handX, handY);
  ctx.quadraticCurveTo(handX - 44, -20 + whip * 4, -54, -28);
  ctx.stroke();
  } else {
    // Leine liegt am Schlitten an, waehrend der Weihnachtsmann zu Fuss ist.
    ctx.strokeStyle = 'rgba(120,40,44,0.55)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(54, -28);
    ctx.lineTo(-54, -28);
    ctx.stroke();
  }
}

/**
 * Der Weihnachtsmann zu Fuss. Der Ursprung liegt zwischen den Fuessen,
 * die Figur ist etwa 60 Einheiten hoch (wird mit `scale` skaliert).
 */
function drawWalkingSanta(ctx, x, feetY, scale, dir, phase, carried, tilt = 0, airborne = false) {
  const swing = airborne ? Math.sin(phase) * 0.45 : Math.sin(phase);
  const bob = airborne ? 0 : Math.abs(Math.sin(phase)) * 1.8;

  ctx.save();
  ctx.translate(x, feetY);
  ctx.scale(dir * scale, scale);
  if (tilt) ctx.rotate(tilt);

  if (!airborne) softShadow(ctx, 0, 0.5, 22, 4.5, 0.22);

  ctx.save();
  ctx.translate(0, -bob);

  // Beine mit Schritten
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#2c2f3a';
  ctx.lineWidth = 5.6;
  ctx.beginPath();
  ctx.moveTo(-2, -18);
  ctx.lineTo(-3 + swing * 6, -1);
  ctx.moveTo(3, -18);
  ctx.lineTo(5 - swing * 6, -1);
  ctx.stroke();
  fillEllipse(ctx, -3 + swing * 6, -1, 4.4, 2.6, '#23262e');
  fillEllipse(ctx, 5 - swing * 6, -1, 4.4, 2.6, '#23262e');

  // Hinterer Arm schwingt mit
  ctx.strokeStyle = '#a51f2b';
  ctx.lineWidth = 5.4;
  ctx.beginPath();
  ctx.moveTo(-7, -41);
  ctx.quadraticCurveTo(-12 - swing * 3, -35, -10 - swing * 6, -27);
  ctx.stroke();
  fillEllipse(ctx, -10 - swing * 6, -26, 3.4, 3.4, '#e7b48f');

  // Mantel
  const coat = ctx.createLinearGradient(0, -48, 0, -10);
  coat.addColorStop(0, '#d33a44');
  coat.addColorStop(1, '#9c1b27');
  ctx.beginPath();
  ctx.ellipse(0, -31, 13.5, 18, 0, 0, TAU);
  ctx.fillStyle = coat;
  ctx.fill();

  // Weisser Fellbesatz am Saum
  ctx.beginPath();
  ctx.ellipse(0, -14.5, 13.2, 4.4, 0, 0, Math.PI);
  ctx.fillStyle = '#f7fafc';
  ctx.fill();

  // Guertel
  ctx.fillStyle = '#2b2b33';
  ctx.fillRect(-13, -33, 26, 5);
  fillEllipse(ctx, 0, -30.5, 2.7, 2.7, '#f0c76a');

  // Vorderer Arm haelt die eingesammelten Geschenke
  ctx.strokeStyle = '#b8242f';
  ctx.lineWidth = 5.4;
  ctx.beginPath();
  ctx.moveTo(8, -41);
  ctx.quadraticCurveTo(15, -35, 15, -27);
  ctx.stroke();
  fillEllipse(ctx, 15, -26, 3.6, 3.6, '#e7b48f');

  if (carried > 0) {
    const colors = ['#2f8f5b', '#c8303c', '#d9a520'];
    const n = Math.min(3, carried);
    for (let i = 0; i < n; i++) {
      ctx.save();
      ctx.translate(18, -25 - i * 9);
      ctx.rotate(i % 2 === 0 ? -0.12 : 0.13);
      drawGift(ctx, 6.0, colors[i], '#f7fafc');
      ctx.restore();
    }
  }

  // Kopf
  fillEllipse(ctx, 4, -50, 7.6, 8, '#f3c9a4');

  // Bart
  ctx.beginPath();
  ctx.moveTo(-2, -50);
  ctx.quadraticCurveTo(-6, -39, 4, -36);
  ctx.quadraticCurveTo(13, -39, 12, -50);
  ctx.quadraticCurveTo(5, -45, -2, -50);
  ctx.closePath();
  ctx.fillStyle = '#f7fafc';
  ctx.fill();

  // Augen und Nase
  fillEllipse(ctx, 2, -53, 1.1, 1.2, '#2a1a12');
  fillEllipse(ctx, 8, -53, 1.1, 1.2, '#2a1a12');
  fillEllipse(ctx, 5, -49.5, 1.9, 1.6, '#e0a082');
  fillEllipse(ctx, 0.5, -49.5, 2, 1.2, 'rgba(230,140,140,0.4)');

  // Muetze
  ctx.beginPath();
  ctx.moveTo(-3, -56);
  ctx.quadraticCurveTo(-2, -71, 12, -69);
  ctx.quadraticCurveTo(19, -69, 16, -59);
  ctx.closePath();
  ctx.fillStyle = '#c8303c';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(-4, -56);
  ctx.quadraticCurveTo(5, -59, 16, -57);
  ctx.stroke();
  fillEllipse(ctx, 16, -70, 3.2, 3.2, '#ffffff');

  ctx.restore();
  ctx.restore();
}

/** Kleine Sprechblase mit Text, z. B. fuer "HoHoHo!" oder Hickser. */
function drawSpeechBubble(ctx, x, y, text, scale, fill, stroke, textColor) {
  const fs = 13 * scale;
  ctx.save();
  ctx.font = `700 ${fs}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const w = Math.max(36 * scale, text.length * fs * 0.62 + 12 * scale);
  const h = Math.max(22 * scale, fs * 1.7);
  const r = h * 0.45;
  const lw = Math.max(1, 1.5 * scale);

  fillRoundRect(
    ctx,
    x - w / 2 - lw,
    y - h / 2 - lw,
    w + lw * 2,
    h + lw * 2,
    r + lw,
    stroke
  );
  fillRoundRect(ctx, x - w / 2, y - h / 2, w, h, r, fill);

  // Schwanz nach unten.
  fillPolygon(
    ctx,
    [
      [x - 5 * scale, y + h / 2 - 1],
      [x + 6 * scale, y + h / 2 - 1],
      [x - 1 * scale, y + h / 2 + 7 * scale],
    ],
    fill
  );

  ctx.fillStyle = textColor;
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

/** Kleines verpacktes Geschenk mit Band und Schleife, um (0,0) zentriert. */
function drawGift(ctx, size, color, ribbon) {
  const w = size * 1.35;
  const h = size * 1.15;

  fillRoundRect(ctx, -w / 2, -h / 2, w, h, 1.5, color);

  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(-w / 2, -h / 2, w, 2.2);

  ctx.fillStyle = ribbon;
  const rw = Math.max(1.1, w * 0.2);
  const rh = Math.max(1.1, h * 0.2);
  ctx.fillRect(-rw / 2, -h / 2, rw, h);
  ctx.fillRect(-w / 2, -rh / 2, w, rh);

  ctx.beginPath();
  ctx.ellipse(-2.6, -h / 2 - 0.6, 3.1, 2.1, -0.5, 0, TAU);
  ctx.ellipse(2.6, -h / 2 - 0.6, 3.1, 2.1, 0.5, 0, TAU);
  ctx.fillStyle = ribbon;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -h / 2 - 0.2, 1.4, 0, TAU);
  ctx.fill();
}
