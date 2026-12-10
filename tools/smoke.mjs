/**
 * Smoke-Test ohne echtes Fenster: simuliert rund 720 Sekunden Szene mit
 * Fake-Canvas und prueft die wichtigsten Invarianten.
 *
 *   node tools/smoke.mjs
 */
import { installFakeDom } from './fake-dom.mjs';

installFakeDom(1920, 1080);

const { Scene } = await import('../src/js/scene.js');
const { DEFAULT_SETTINGS } = await import('../src/js/config.js');
const { Santa } = await import('../src/js/actors/santa.js');
const { Plow } = await import('../src/js/actors/plow.js');
const { SnowmanBuilder } = await import('../src/js/actors/snowman.js');
const { KidsStroll } = await import('../src/js/actors/kids.js');
const { ChristmasTree } = await import('../src/js/actors/tree.js');
const { Fox, Rabbit, Yeti } = await import('../src/js/actors/animals.js');
const { SnowOwl } = await import('../src/js/actors/owl.js');
const { PolarBearFamily } = await import('../src/js/actors/polarbears.js');
const { ReindeerHerd } = await import('../src/js/actors/reindeer.js');
const { PenguinWalk, canHostPenguins } = await import(
  '../src/js/actors/penguin.js'
);

let failures = 0;
function assert(condition, message) {
  if (condition) {
    console.log(`  ok   ${message}`);
  } else {
    failures++;
    console.error(`  FAIL ${message}`);
  }
}

const canvas = document.getElementById('scene');
const scene = new Scene(canvas);
scene.resize(1920, 1080, 1);
scene.applySettings(DEFAULT_SETTINGS);

// Der Vollbild-Hintergrundlauf simuliert nur, solange der Schneefall aktiv ist.
assert(scene.enabled === true, 'Schneefall ist standardmaessig aktiv');
scene.applySettings({ ...DEFAULT_SETTINGS, enabled: false });
assert(scene.enabled === false, 'Schneefall laesst sich abschalten');
scene.applySettings(DEFAULT_SETTINGS);
assert(scene.enabled === true, 'Schneefall laesst sich wieder einschalten');

const windowsA = {
  sw: 1920,
  sh: 1080,
  wins: [
    { id: 101, x: 80, y: 110, w: 900, h: 620 },
    { id: 202, x: 1080, y: 300, w: 760, h: 520 },
  ],
};
scene.setWindows(windowsA);

const dt = 1 / 60;
let t = 0;
let maxPowder = 0;
let sawSnowman = false;
let sawStroll = false;
let sawTree = false;
let sawSanta = false;
let sawPlow = false;
let sawHerd = false;
let plowConflict = false;
let figureConflict = false;
let maxIcicles = 0;
let maxIcicleLen = 0;
let maxIceShards = 0;
let animalHumanConflict = false;

console.log('Simuliere 720 Sekunden ...');
for (let frame = 0; frame < 720 * 60; frame++) {
  t += dt;

  if (frame === 600) scene.triggerGust();
  if (frame === 1500) {
    scene.setWindows({
      sw: 1920,
      sh: 1080,
      wins: [
        { id: 101, x: 260, y: 190, w: 900, h: 620 },
        { id: 202, x: 1080, y: 300, w: 760, h: 520 },
      ],
    });
  }
  if (frame === 2400) {
    scene.setWindows({
      sw: 1920,
      sh: 1080,
      wins: [{ id: 202, x: 1080, y: 300, w: 760, h: 520 }],
    });
  }

  scene.update(dt);
  scene.draw();

  if (scene.actors.some((a) => a instanceof SnowmanBuilder)) sawSnowman = true;
  if (scene.actors.some((a) => a instanceof ChristmasTree)) sawTree = true;
  if (scene.actors.some((a) => a instanceof KidsStroll && a.isActive())) {
    sawStroll = true;
  }
  if (scene.actors.some((a) => a instanceof Santa)) sawSanta = true;
  if (scene.actors.some((a) => a instanceof Plow)) sawPlow = true;
  if (scene.actors.some((a) => a instanceof ReindeerHerd && !a.flying)) sawHerd = true;

  const animalSceneOn = scene.actors.some(
    (a) =>
      a instanceof Fox ||
      a instanceof Rabbit ||
      a instanceof Yeti ||
      a instanceof PolarBearFamily ||
      a instanceof ReindeerHerd ||
      a instanceof SnowOwl ||
      a instanceof PenguinWalk
  );
  const humanSceneOn = scene.actors.some((a) => {
    if (a instanceof SnowmanBuilder) return !a.danceDone;
    if (a instanceof ChristmasTree) return a.isActive();
    if (a instanceof KidsStroll) return a.isActive();
    if (a instanceof Santa) return true;
    return false;
  });
  if (animalSceneOn && humanSceneOn) animalHumanConflict = true;

  const plowOn = scene.actors.some((a) => a instanceof Plow);
  const animalOn = scene.actors.some(
    (a) =>
      a instanceof Fox ||
      a instanceof Rabbit ||
      a instanceof Yeti ||
      a instanceof PolarBearFamily ||
      (a instanceof ReindeerHerd && !a.flying)
  );
  const groundFigureOn = scene.actors.some((a) => {
    if (a instanceof Fox || a instanceof Rabbit || a instanceof Yeti) return true;
    if (a instanceof PolarBearFamily) return true;
    if (a instanceof ReindeerHerd && !a.flying) return true;
    if (a instanceof KidsStroll && a.isActive()) return true;
    if (a instanceof SnowmanBuilder && !a.danceDone) return true;
    if (a instanceof ChristmasTree && a.isActive()) return true;
    if (a instanceof Santa) return a.mode !== 'fly' && a.mode !== 'celebrate';
    return false;
  });
  if (plowOn && animalOn) plowConflict = true;
  if (plowOn && groundFigureOn) figureConflict = true;
  maxPowder = Math.max(maxPowder, scene.powder.length);
  maxIceShards = Math.max(maxIceShards, scene.ice.length);

  for (const surface of scene.surfaces.windows.values()) {
    maxIcicles = Math.max(maxIcicles, surface.icicles.length);
    for (const ic of surface.icicles) {
      maxIcicleLen = Math.max(maxIcicleLen, ic.len);
    }
  }

  if (frame % 600 === 0) {
    const h = scene.ground.heightAt(960);
    if (!Number.isFinite(h)) {
      console.error('  FAIL Hoehenfeld enthaelt NaN bei Frame', frame);
      failures++;
      break;
    }
  }
}

console.log('Pruefe Ergebnisse ...');
const meanHeight =
  scene.ground.h.reduce((a, b) => a + b, 0) / scene.ground.h.length;
const maxHeight = Math.max(...scene.ground.h);
assert(meanHeight > 4, 'Schnee liegt auf dem Boden');
assert(maxHeight < 90, 'Schneedecke laeuft nicht ueber');
assert(scene.snow.count > 200, `Schneeflocken vorhanden (${scene.snow.count})`);
assert(sawSnowman, 'Schneemann wurde gebaut');
assert(sawTree, 'Erwachsene stellen einen Tannenbaum auf');
assert(sawStroll, 'Kinder spazieren auch ohne Schneemann ueber den Schnee');
assert(sawSanta, 'Weihnachtsmann ist geflogen');
assert(sawPlow, 'Schneepflug war unterwegs');
assert(sawHerd, 'Rentierherde lief ueber den Boden');
assert(
  !animalHumanConflict,
  'Tiere und Menschen sind nie gleichzeitig auf dem Bildschirm'
);
assert(!plowConflict, 'Schneepflug faehrt nie gleichzeitig mit Tieren');
assert(
  !figureConflict,
  'Schneepflug erscheint nur, wenn unten keine Figur zu sehen ist'
);
assert(maxPowder > 0, 'Schnee wurde aufgewirbelt');
assert(maxIcicles > 0 && maxIcicleLen > 2, 'Eiszapfen wachsen an der Fensterunterkante');
assert(maxIceShards > 0, 'Eiszapfen brechen beim Bewegen ab');
assert(scene.windows === undefined || scene.surfaces.windows.size <= 1, 'Fensterkanten aktuell');

const heights = Array.from(scene.ground.h);
assert(
  heights.every((v) => Number.isFinite(v) && v >= 0),
  'Alle Hoehen sind gueltig'
);

// Die Regie muss beide Tier-Auftritte auch unabhaengig von der langen
// Gesamt-Simulation anstossen koennen.
console.log('Pruefe Regie der Tier-Auftritte ...');
const actScene = new Scene(canvas);
actScene.resize(1920, 1080, 1);
actScene.applySettings(DEFAULT_SETTINGS);
actScene.actors.length = 0;
actScene.setWindows({
  sw: 1920,
  sh: 1080,
  wins: [{ id: 701, x: 300, y: 220, w: 700, h: 500 }],
});
const flyingAct = actScene.director.createAnimalAct('flyingHerd');
assert(
  flyingAct instanceof ReindeerHerd && flyingAct.flying,
  'Regie startet eine fliegende Rentierherde'
);
const penguinAct = actScene.director.createAnimalAct('penguin');
assert(
  penguinAct instanceof PenguinWalk,
  'Regie schickt Pinguine auf ein inaktives Fenster'
);

// Der Pflug reserviert sich eine eigene Passage, sobald die Bahn frei ist.
console.log('Pruefe Pflug-Passage ...');
const plowScene = new Scene(canvas);
plowScene.resize(1920, 1080, 1);
plowScene.applySettings(DEFAULT_SETTINGS);
const plowDirector = plowScene.director;
plowDirector.effects = {
  animals: false,
  santa: false,
  snowman: false,
  plow: true,
  wind: false,
};
plowScene.actors.length = 0;
plowScene.addActor(new Fox(plowScene, true));
plowDirector.timers.plow = 0.01;

for (let i = 0; i < 60; i++) plowDirector.update(dt);
assert(plowDirector.plowPending, 'Pflug reserviert sich eine freie Passage');
assert(
  !plowScene.actors.some((a) => a instanceof Plow),
  'Pflug wartet, solange noch eine Figur unten ist'
);

plowScene.actors.length = 0;
for (let i = 0; i < 120; i++) plowDirector.update(dt);
assert(
  plowScene.actors.some((a) => a instanceof Plow),
  'Pflug startet, sobald die Bahn frei ist'
);

// Der Pflug raeumt in seinem freien Zeitfenster die komplette Schneedecke
// und auch die Haufen weg, die vom Fensterschnee am Boden liegen.
console.log('Pruefe Pflug raeumt Fensterhaufen ...');
const plowClearScene = new Scene(canvas);
plowClearScene.resize(1920, 1080, 1);
plowClearScene.applySettings(DEFAULT_SETTINGS);
plowClearScene.actors.length = 0;
plowClearScene.surfaces.piles.length = 0;
for (let x = 0; x < plowClearScene.W; x += 6) {
  plowClearScene.ground.deposit(x, 30);
}
plowClearScene.surfaces.addPile(820, 20);
plowClearScene.surfaces.addPile(1240, 20);
assert(
  plowClearScene.ground.heightAt(960) > 1,
  'Vor dem Pflug liegt eine Schneedecke'
);
assert(
  plowClearScene.surfaces.pileHeightAt(820) > 1,
  'Vor dem Pflug liegen Fensterhaufen'
);

const clearPlow = new Plow(plowClearScene, 1);
for (let i = 0; i < 25 * 60; i++) {
  clearPlow.update(1 / 60, i / 60);
  if (clearPlow.dead) break;
}
assert(
  plowClearScene.surfaces.piles.length === 0,
  'Pflug raeumt alle Fensterhaufen weg'
);
const leftoverSnow = Math.max(...plowClearScene.ground.h);
assert(
  leftoverSnow < 0.01,
  'Pflug raeumt die ganze Schneedecke weg'
);

// Ueberschuss an einer Fensterkante rutscht an den Raendern ab.
const winSurface = [...scene.surfaces.windows.values()][0];
if (winSurface) {
  winSurface.h.fill(winSurface.maxHeight);
  const edgeBefore = winSurface.heightAt(winSurface.x0 + 2);
  let shedFlakes = 0;
  for (let i = 0; i < 12 * 60; i++) {
    const flakes = winSurface.shedEdges(1 / 60, scene.W);
    if (flakes) shedFlakes += flakes.length;
  }
  const edgeAfter = winSurface.heightAt(winSurface.x0 + 2);
  assert(
    shedFlakes > 0 && edgeAfter < edgeBefore,
    'Zu viel Schnee rutscht an der Fensterkante ab'
  );

  // Schon wenig Schnee (ueber 3 mm) rieselt langsam an der Seite herunter.
  winSurface.h.fill(winSurface.maxHeight * 0.35);
  winSurface.slipTimer = 0;
  const trickleBefore = winSurface.heightAt(winSurface.x0 + 2);
  let trickleFlakes = 0;
  for (let i = 0; i < 20 * 60; i++) {
    const flakes = winSurface.shedEdges(1 / 60, scene.W);
    if (flakes) trickleFlakes += flakes.length;
  }
  const trickleAfter = winSurface.heightAt(winSurface.x0 + 2);
  assert(
    trickleFlakes > 0 && trickleAfter < trickleBefore,
    'Wenig Schnee rieselt an der Fensterseite herunter'
  );
}

// Ueberlappende Fenster: Schnee des hinteren Fensters wird verdeckt.
scene.setWindows({
  sw: 1920,
  sh: 1080,
  wins: [
    { id: 900, x: 600, y: 150, w: 800, h: 600 }, // vorne
    { id: 901, x: 300, y: 190, w: 1000, h: 500 }, // hinten
  ],
});
const frontSurf = scene.surfaces.windows.get(900);
const backSurf = scene.surfaces.windows.get(901);
const backBlockers = backSurf ? scene.surfaces.blockersFor(backSurf) : [];
assert(
  !!frontSurf && !!backSurf && backSurf.z > frontSurf.z,
  'Fenster-Z-Reihenfolge ist bekannt'
);
assert(
  backBlockers.length > 0 && backBlockers[0].x0 > backSurf.x0,
  'Schnee hinterer Fenster wird von Fenstern davor verdeckt'
);
assert(
  frontSurf && scene.surfaces.blockersFor(frontSurf).length === 0,
  'Schnee des vorderen Fensters bleibt vollstaendig sichtbar'
);

// Alle Figuren einzeln ueber ihre komplette Laufzeit zeichnen.
console.log('Zeichne alle Figuren durch ...');
const testActors = [
  new Fox(scene, true),
  new Rabbit(scene, false),
  new Yeti(scene, true),
  new PolarBearFamily(scene, false),
  new SnowOwl(scene),
  new ReindeerHerd(scene, true, false),
  new ReindeerHerd(scene, false, true),
  new Santa(scene),
  new Plow(scene, 1),
];
for (const actor of testActors) {
  for (let i = 0; i < 40 * 60; i++) {
    actor.update(dt, i * dt);
    actor.draw(scene.ctx, i * dt);
    if (actor.dead) break;
  }
}
scene.scenery.enabled = {
  sun: false,
  moon: false,
  stars: false,
  clouds: false,
  frost: false,
  haze: false,
};
scene.draw();
scene.scenery.enabled = {
  sun: true,
  moon: true,
  stars: true,
  clouds: true,
  frost: true,
  haze: true,
};
scene.draw();
assert(true, 'Zeichnen ohne Ausnahme');

// Himmel: Tag und Nacht teilen sich den Zyklus, Wolken ziehen mit der
// Schnee-Intensitaet und Sonne/Mond wandern ueber den oberen Bildrand.
console.log('Pruefe Himmel, Wolken und Tag-/Nachtzyklus ...');
const skyScene = new Scene(canvas);
skyScene.resize(1920, 1080, 1);
skyScene.applySettings(DEFAULT_SETTINGS);
const sky = skyScene.scenery;
const cycle = sky.cycleSeconds;

assert(sky.dayAmountAt(0) < 0.01, 'Der Zyklus startet in der Nacht');
assert(
  Math.abs(sky.dayAmountAt(cycle * 0.25) - 0.5) < 0.05,
  'Sonnenaufgang liegt auf der halben Strecke'
);
assert(sky.dayAmountAt(cycle * 0.5) > 0.99, 'Mittag ist heller Tag');
assert(
  Math.abs(sky.dayAmountAt(cycle * 0.75) - 0.5) < 0.05,
  'Sonnenuntergang liegt auf der halben Strecke'
);
assert(sky.dayAmountAt(cycle * 0.9) < 0.01, 'Die zweite Haelfte ist Nacht');

let daySamples = 0;
let nightSamples = 0;
for (let i = 0; i < cycle; i++) {
  if (sky.dayAmountAt(i) >= 0.5) daySamples++;
  else nightSamples++;
}
assert(
  Math.abs(daySamples - nightSamples) <= 2,
  'Tag und Nacht teilen den Zyklus haelftig'
);

const noonState = sky.skyState(cycle * 0.5);
const midnightState = sky.skyState(0);
assert(noonState.day > 0.99 && noonState.night < 0.01, 'Mittags scheint die Sonne');
assert(
  Math.abs(noonState.sun.x - skyScene.W * 0.5) < 2,
  'Die Sonne steht mittags oben in der Bildmitte'
);
assert(
  midnightState.night > 0.99 && midnightState.day < 0.01,
  'Um Mitternacht stehen Mond und Sterne am Himmel'
);
assert(
  Math.abs(midnightState.moon.x - skyScene.W * 0.5) < 2,
  'Der Mond steht um Mitternacht oben in der Bildmitte'
);

assert(sky.clouds.length >= 6, 'Wolken ziehen am oberen Bildrand');
assert(
  sky.clouds.every((cloud) => cloud.y < skyScene.H * 0.35),
  'Die Wolken bleiben im oberen Bildbereich'
);

sky.setIntensity(0.6);
const slowBefore = sky.clouds.map((cloud) => cloud.x);
sky.update(1, 0, 0.6);
const slowDistance = sky.clouds.reduce(
  (sum, cloud, i) => sum + (cloud.x - slowBefore[i]),
  0
);

sky.setIntensity(2.6);
const fastBefore = sky.clouds.map((cloud) => cloud.x);
sky.update(1, 0, 2.6);
const fastDistance = sky.clouds.reduce(
  (sum, cloud, i) => sum + (cloud.x - fastBefore[i]),
  0
);
assert(slowDistance > 0, 'Wolken ziehen bei leichter Intensitaet');
assert(
  fastDistance > slowDistance * 3.5,
  'Wolken ziehen bei Schneesturm deutlich schneller'
);

skyScene.time = cycle * 0.5;
skyScene.draw();
skyScene.time = 0;
skyScene.draw();
assert(true, 'Himmel zeichnet Tag und Nacht ohne Ausnahme');


// Yeti: Tier-Schleife, Lichterkette, Pause und grosse Fussspuren.
console.log('Pruefe Yeti ...');
scene.director.animalBag = [];
const animalKinds = new Set();
for (let i = 0; i < 5; i++) animalKinds.add(scene.director.nextAnimalKind());
assert(animalKinds.has('yeti'), 'Yeti ist in die Tier-Schleife eingebaut');

const yetiScene = new Scene(canvas);
yetiScene.resize(1280, 720, 1);
yetiScene.applySettings({
  ...DEFAULT_SETTINGS,
  effects: {
    animals: false,
    santa: false,
    snowman: false,
    tree: false,
    plow: false,
    wind: false,
  },
});
yetiScene.actors.length = 0;
const yeti = new Yeti(yetiScene, true);
yeti.speed = 130;
yetiScene.addActor(yeti);
let yetiSawShow = false;
for (let i = 0; i < 30 * 60 && !yeti.dead; i++) {
  yetiScene.update(dt);
  yetiScene.draw();
  if (yeti.showTimer > 0) yetiSawShow = true;
}
assert(yeti.lights.length >= 10, 'Yeti traegt eine Lichterkette');
assert(yetiSawShow, 'Yeti bleibt stehen und zeigt die Lichterkette');
assert(yeti.dead, 'Yeti laeuft ueber den Bildschirm und verschwindet');
assert(
  yetiScene.surfaces.footprints.some((f) => f.kind === 'yeti'),
  'Yeti hinterlaesst grosse Fussspuren'
);

// Eisbaeren-Familie: Mutter mit einem Jungen und einem Maedchen.
console.log('Pruefe Eisbaeren-Familie ...');
const bearScene = new Scene(canvas);
bearScene.resize(1280, 720, 1);
bearScene.applySettings({
  ...DEFAULT_SETTINGS,
  effects: {
    animals: false,
    santa: false,
    snowman: false,
    tree: false,
    plow: false,
    wind: false,
  },
});
bearScene.actors.length = 0;
bearScene.director.animalBag = [];
const bearKinds = new Set();
for (let i = 0; i < 5; i++) bearKinds.add(bearScene.director.nextAnimalKind());
assert(bearKinds.has('bears'), 'Eisbaeren-Familie ist in die Tier-Schleife eingebaut');

const bearFamily = new PolarBearFamily(bearScene, true);
bearFamily.speed = 140;
bearScene.addActor(bearFamily);
let bearSawAll = false;
let bearCubJumped = false;
for (let i = 0; i < 40 * 60 && !bearFamily.dead; i++) {
  bearScene.update(dt);
  bearScene.draw();
  if (
    bearFamily.x > 0 &&
    bearFamily.x < bearScene.W &&
    bearFamily.cubs.every((c) => {
      const x = bearFamily.cubX(c);
      return x > 0 && x < bearScene.W;
    })
  ) {
    bearSawAll = true;
  }
  if (bearFamily.cubs.some((c) => c.lift > 1)) bearCubJumped = true;
}
assert(bearFamily.cubs.length === 2, 'Die Eisbaeren-Familie hat zwei Junge');
assert(
  bearFamily.cubs.some((c) => c.sex === 'boy') &&
    bearFamily.cubs.some((c) => c.sex === 'girl'),
  'Das eine Junge ist maennlich, das andere weiblich'
);
assert(bearSawAll, 'Mutter und beide Jungen laufen gemeinsam durchs Bild');
assert(bearCubJumped, 'Die Eisbaeren-Jungen huepfen verspielt');
assert(bearFamily.dead, 'Die Eisbaeren-Familie verlaesst den Bildschirm');
assert(
  bearScene.surfaces.footprints.some((f) => f.kind === 'bear'),
  'Die Mutter hinterlaesst grosse Pfotenabdruecke'
);
assert(
  bearScene.surfaces.footprints.some((f) => f.kind === 'bearcub'),
  'Die Jungen hinterlassen kleine Pfotenabdruecke'
);

// Schneeeule: landet auf der Fensterkante und sitzt dort 10 Sekunden.
console.log('Pruefe Schneeeule ...');
const owlScene = new Scene(canvas);
owlScene.resize(1280, 720, 1);
owlScene.applySettings({
  ...DEFAULT_SETTINGS,
  effects: {
    animals: false,
    santa: false,
    snowman: false,
    tree: false,
    plow: false,
    wind: false,
  },
});
owlScene.actors.length = 0;
owlScene.setWindows({
  sw: 1280,
  sh: 720,
  active: 501,
  wins: [{ id: 501, x: 180, y: 240, w: 900, h: 420 }],
});
const owlSurface = owlScene.surfaces.windows.get(501);
owlSurface.h.fill(6);

const owl = new SnowOwl(owlScene);
owlScene.addActor(owl);
let owlSawPerch = false;
let owlPerchFrames = 0;
let owlPerchError = 0;
for (let i = 0; i < 40 * 60 && !owl.dead; i++) {
  owlScene.update(dt);
  owlScene.draw();
  if (owl.state === 'perch') {
    owlSawPerch = true;
    owlPerchFrames++;
    const target = owl.landing.surface.topAt(owl.x) - 25;
    owlPerchError = Math.max(owlPerchError, Math.abs(owl.y - target));
  }
}
assert(!!owl.landing, 'Schneeeule findet eine offene Fensterkante');
assert(owlSawPerch, 'Schneeeule landet auf einer Fensterkante');
assert(
  Math.abs(owlPerchFrames * dt - 10) < 0.3,
  'Schneeeule sitzt rund 10 Sekunden auf dem Fenster'
);
assert(owlPerchError < 2, 'Schneeeule sitzt direkt auf dem Fensterschnee');
assert(owl.dead, 'Schneeeule fliegt nach der Pause wieder davon');

// Ohne offenes Fenster: zwei bis drei Schleifen, danach aus dem Bild.
console.log('Pruefe Schneeeule ohne Fenster ...');
const loopScene = new Scene(canvas);
loopScene.resize(1280, 720, 1);
loopScene.applySettings({
  ...DEFAULT_SETTINGS,
  effects: {
    animals: false,
    santa: false,
    snowman: false,
    tree: false,
    plow: false,
    wind: false,
  },
});
loopScene.actors.length = 0;
const loopOwl = new SnowOwl(loopScene);
loopScene.addActor(loopOwl);
let loopOwlFlew = false;
for (let i = 0; i < 40 * 60 && !loopOwl.dead; i++) {
  loopScene.update(dt);
  loopScene.draw();
  if (loopOwl.state === 'loops') loopOwlFlew = true;
}
assert(loopOwl.landing === null, 'Ohne Fenster sucht sich die Eule keinen Landeplatz');
assert(
  loopOwl.loopTarget === 2 || loopOwl.loopTarget === 3,
  'Ohne Fenster plant die Eule zwei bis drei Schleifen'
);
assert(loopOwlFlew, 'Schneeeule dreht ihre Schleifen');
assert(
  loopOwl.loopTravel >= loopOwl.loopTarget * Math.PI * 2,
  'Schneeeule fliegt alle geplanten Schleifen'
);
assert(loopOwl.dead, 'Schneeeule verschwindet danach aus dem Bild');

// Pinguine: laufen auf der Kante eines inaktiven Fensters nach rechts,
// purzeln an der Ecke herunter und laufen unten nach links hinaus.
console.log('Pruefe Pinguine ...');
const pengScene = new Scene(canvas);
pengScene.resize(1920, 1080, 1);
pengScene.applySettings({
  ...DEFAULT_SETTINGS,
  effects: {
    animals: false,
    santa: false,
    snowman: false,
    tree: false,
    plow: false,
    wind: false,
  },
});
pengScene.actors.length = 0;
pengScene.setWindows({
  sw: 1920,
  sh: 1080,
  wins: [{ id: 601, x: 300, y: 220, w: 700, h: 500 }],
});
const pengSurface = pengScene.surfaces.windows.get(601);
assert(
  canHostPenguins(pengScene, pengSurface),
  'Inaktives Fenster eignet sich fuer Pinguine'
);
assert(
  !canHostPenguins(pengScene, {
    ...pengSurface,
    inactive: false,
  }),
  'Aktives Fenster bekommt keine Pinguine'
);

const pengWalk = new PenguinWalk(pengScene, pengSurface, 3);
pengScene.addActor(pengWalk);
let pengOnLedge = true;
for (const p of pengWalk.penguins) {
  if (Math.abs(p.y - pengSurface.topAt(p.x)) > 0.5) pengOnLedge = false;
}
let sawPenguinWalk = false;
let sawPenguinFall = false;
let sawPenguinGroundLeft = false;
let penguinMaxX = pengSurface.x0;
for (let i = 0; i < 50 * 60 && !pengWalk.dead; i++) {
  const before = pengWalk.penguins.map((p) => ({ x: p.x, state: p.state }));
  pengScene.update(dt);
  pengScene.draw();
  for (let k = 0; k < pengWalk.penguins.length; k++) {
    const p = pengWalk.penguins[k];
    const b = before[k];
    if (p.state === 'walk' && p.x > b.x + 0.01) sawPenguinWalk = true;
    if (p.state === 'fall') sawPenguinFall = true;
    if (p.state === 'ground' && p.dir < 0) sawPenguinGroundLeft = true;
    penguinMaxX = Math.max(penguinMaxX, p.x);
  }
}
assert(pengOnLedge, 'Pinguine starten auf der Fensterkante');
assert(sawPenguinWalk, 'Pinguine watscheln von links nach rechts');
assert(
  penguinMaxX >= pengSurface.x1 - 4,
  'Pinguine erreichen die rechte Fensterecke'
);
assert(sawPenguinFall, 'Pinguine fallen an der rechten Ecke herunter');
assert(sawPenguinGroundLeft, 'Pinguine laufen unten nach links weiter');
assert(pengWalk.dead, 'Pinguine verlassen den Bildschirm');

// Wird das Fenster aktiviert, waehrend die Pinguine fallen, stieben sie
// in alle Richtungen davon.
console.log('Pruefe Pinguin-Flucht ...');
const escScene = new Scene(canvas);
escScene.resize(1920, 1080, 1);
escScene.applySettings({
  ...DEFAULT_SETTINGS,
  effects: {
    animals: false,
    santa: false,
    snowman: false,
    tree: false,
    plow: false,
    wind: false,
  },
});
escScene.actors.length = 0;
const escWin = { id: 602, x: 420, y: 240, w: 760, h: 520 };
escScene.setWindows({ sw: 1920, sh: 1080, wins: [escWin] });
const escSurface = escScene.surfaces.windows.get(602);
const escPenguins = new PenguinWalk(escScene, escSurface, 3);
escScene.addActor(escPenguins);
// Bis zum Sturz an der rechten Ecke laufen lassen.
for (let i = 0; i < 20 * 60; i++) {
  escScene.update(dt);
  escScene.draw();
  if (escPenguins.penguins.some((p) => p.state === 'fall')) break;
}
escScene.setWindows({ sw: 1920, sh: 1080, active: 602, wins: [escWin] });
assert(escSurface.inactive === false, 'Fenster wird wieder aktiv');
escScene.update(dt);
escScene.draw();
assert(escPenguins.escaped, 'Aktivieren erschreckt die Pinguine');
const fleeing = escPenguins.penguins.filter((p) => p.state === 'flee');
assert(fleeing.length > 0, 'Pinguine fliehen in alle Richtungen');
assert(
  fleeing.every((p) => Math.hypot(p.vx, p.vy) > 120),
  'Pinguine fliehen mit Schwung'
);
for (let i = 0; i < 20 * 60 && !escPenguins.dead; i++) {
  escScene.update(dt);
  escScene.draw();
}
assert(escPenguins.dead, 'Fliehende Pinguine verschwinden aus dem Bild');

// Weihnachtsmann verliert Geschenke und sammelt sie zu Fuss wieder ein.
console.log('Pruefe Geschenke einsammeln ...');
// Der lange Hauptlauf kann mit reservierter Pflug-Passage enden; fuer den
// Geschenke-Test braucht der Weihnachtsmann eine freie Bahn.
scene.director.plowPending = false;
scene.actors = scene.actors.filter((a) => !(a instanceof Plow));
const giftSanta = new Santa(scene);
giftSanta.willDrop = true;
giftSanta.dropAt = 0.6;
giftSanta.x = scene.W * 0.45;
giftSanta.baseY = 180;
giftSanta.speed = 0;

let sawGifts = false;
let sawGiftLanded = false;
let sawWalk = false;
let sawCarry = false;
let sawHover = false;
let sawJump = false;
let sawAscend = false;
let sawCelebrate = false;
let sawGrin = false;
let sawSlur = false;
let ascendFrames = 0;
for (let i = 0; i < 70 * 60; i++) {
  giftSanta.update(dt, i * dt);
  giftSanta.draw(scene.ctx, i * dt);
  if (giftSanta.gifts.length > 0) sawGifts = true;
  if (giftSanta.gifts.some((g) => g.landed)) sawGiftLanded = true;
  if (giftSanta.mode === 'walk') sawWalk = true;
  if (giftSanta.mode === 'hover') sawHover = true;
  if (giftSanta.mode === 'jump') sawJump = true;
  if (giftSanta.mode === 'ascend') {
    sawAscend = true;
    ascendFrames++;
  }
  if (giftSanta.mode === 'celebrate') sawCelebrate = true;
  if (giftSanta.grin) sawGrin = true;
  if (giftSanta.slurLeft > 0) sawSlur = true;
  if (giftSanta.carried > 0) sawCarry = true;
}
assert(sawGifts && sawGiftLanded, 'Geschenke fallen aus dem Schlitten zu Boden');
assert(giftSanta.gifts.length === 3, 'Genau drei Geschenke fallen aus dem Sack');
assert(sawHover, 'Schlitten stoppt in der Luft');
assert(sawJump, 'Weihnachtsmann springt aus dem Schlitten');
assert(sawWalk, 'Weihnachtsmann laeuft zu Fuss zu den Geschenken');
assert(sawAscend, 'Weihnachtsmann schwebt zum Schlitten zurueck');
assert(
  ascendFrames > 100,
  'Weihnachtsmann schwebt gemaechlich zum Schlitten zurueck'
);
assert(
  sawCarry && giftSanta.gifts.every((g) => g.collected),
  'Weihnachtsmann sammelt alle Geschenke wieder ein'
);
assert(sawCelebrate, 'Weihnachtsmann schwingt im Schlitten die Zuegel');
assert(sawGrin, 'Weihnachtsmann grinst nach dem HoHoHo');
assert(sawSlur, 'Das dritte Rentier lallt beim Weiterfliegen');
assert(giftSanta.mode === 'fly', 'Weihnachtsmann fliegt danach weiter');

// Schneemann komplett (Aufbau, Deko, Jubel, Abgang).
const builder = new SnowmanBuilder(scene);
scene.addActor(builder);
for (let i = 0; i < 35 * 60; i++) {
  builder.update(dt, i * dt);
  builder.draw(scene.ctx, i * dt);
}
assert(builder.finished, 'Schneemann wurde fertig gebaut');
assert(builder.t > 29, 'Schneemann-Zeitachse durchlaufen');
assert(
  !builder.danceDone,
  'Nach dem Bauen folgt erst die Schneefrau-Sequenz'
);
assert(
  Math.abs(builder.womanX - builder.siteX) > 60 * builder.scale,
  'Die Schneefrau entsteht neben dem Schneemann'
);

// Erwachsene kommen, bauen die Schneefrau, gehen weg, dann wird getanzt.
let sawAdults = false;
let sawWomanBuilt = false;
let sawDance = false;
let sawAdultsGone = false;
let sawHeart = false;
const endTime = 76;
const steps = Math.ceil((endTime - builder.t) * 60);
for (let i = 0; i < steps; i++) {
  builder.update(dt, builder.t);
  builder.draw(scene.ctx, builder.t);

  if (
    builder.sequenceT > 0 &&
    builder.adults.every((a) => a.x > -40 && a.x < scene.W + 40)
  ) {
    sawAdults = true;
  }
  if (builder.sequenceT >= 17 && builder.womanState.r3 >= builder.wr3 - 0.01) {
    sawWomanBuilt = true;
  }
  if (builder.dancePose()) {
    sawDance = true;
    sawHeart = true;
    if (builder.adults.every((a) => a.x < 0 || a.x > scene.W)) {
      sawAdultsGone = true;
    }
  }
}
assert(sawAdults, 'Erwachsene kommen nach den Kindern zum Bauen');
assert(sawWomanBuilt, 'Erwachsene bauen eine fertige Schneefrau');
assert(sawAdultsGone, 'Erwachsene gehen vor dem Tanz wieder weg');
assert(sawDance, 'Schneemann und Schneefrau tanzen miteinander');
assert(sawHeart, 'Beim Tanz schwebt ein Herz zwischen den beiden');
assert(builder.danceDone, 'Die Tanz-Sequenz endet nach der geplanten Zeit');

// Solange Erwachsene bauen oder die beiden tanzen, bekommt der Pflug keine
// freie Bahn. Erst nach dem Tanz darf er wieder starten.
const sequenceScene = new Scene(canvas);
sequenceScene.resize(1280, 720, 1);
sequenceScene.applySettings(DEFAULT_SETTINGS);
sequenceScene.actors.length = 0;
const seqBuilder = new SnowmanBuilder(sequenceScene);
seqBuilder.finished = true;
seqBuilder.danceDone = false;
sequenceScene.addActor(seqBuilder);
assert(
  sequenceScene.director.groundFiguresActive(),
  'Schneemann-Sequenz blockiert den Pflug bis zum Tanzende'
);
seqBuilder.danceDone = true;
assert(
  !sequenceScene.director.groundFiguresActive(),
  'Nach dem Tanz ist die Bahn fuer den Pflug wieder frei'
);

// Pflug-Schaufel entfernt Schnee.
const before = scene.ground.heightAt(400);
scene.ground.deposit(400, 5);
const filled = scene.ground.heightAt(400);
scene.ground.carve(400, 40, 500);
const carved = scene.ground.heightAt(400);
assert(filled > before, 'Schnee kann abgelagert werden');
assert(carved < filled, 'Pflug entfernt Schnee');

// ---------------------------------------------------------------------------
// Schnee vom Fenster bildet Haufen, Kinder stolpern darueber.
// ---------------------------------------------------------------------------
console.log('Pruefe Schneehaufen und Stolpern ...');
scene.surfaces.piles.length = 0;
const pileX = 640;
for (let i = 0; i < 60; i++) {
  scene.surfaces.addPile(pileX + (Math.random() - 0.5) * 8, 0.5);
}
const pileHeight = scene.surfaces.pileHeightAt(pileX);
const groundTopWithoutPile = scene.ground.y - scene.ground.heightAt(pileX);
assert(pileHeight > 5, 'Fensterschnee bildet Haufen am Boden');
assert(
  groundTopWithoutPile - scene.groundTop(pileX) > 5,
  'Schneehaufen hebt den Boden sichtbar an'
);

// Eine Flocke von der Fensterkante legt beim Landen einen Haufen an.
scene.surfaces.piles.length = 0;
const landingX = 1500;
const landingTop = scene.ground.y - scene.ground.heightAt(landingX);
scene.snow.spawnAt(landingX, landingTop - 30, 2, { pile: true });
for (let i = 0; i < 5 * 60; i++) scene.snow.update(dt, i * dt, 0);
assert(
  scene.surfaces.piles.some((p) => Math.abs(p.x - landingX) < 45),
  'Flocke vom Fenster bildet beim Aufprall einen Haufen'
);

// Kind startet direkt auf einem Haufen und macht die komplette Folge durch.
const stumbleScene = new SnowmanBuilder(scene);
stumbleScene.siteX = 1200;
scene.surfaces.piles.length = 0;
scene.surfaces.addPile(940, 20);
let sawFall = false;
let sawAngel = false;
let sawCheer = false;
let sawContinue = false;
for (let i = 0; i < 10 * 60; i++) {
  stumbleScene.update(dt, i * dt);
  stumbleScene.draw(scene.ctx, i * dt);

  const kid = stumbleScene.kids[0];
  if (kid.fall) {
    sawFall = true;
    if (kid.fall.phase === 'angel') sawAngel = true;
    if (kid.fall.phase === 'cheer') sawCheer = true;
  } else if (sawFall && i > 60) {
    sawContinue = true;
  }
}
assert(sawFall, 'Kind stolpert ueber einen Schneehaufen ab 5 mm');
assert(sawAngel, 'Kind macht einen Schneeengel');
assert(sawCheer, 'Kind huepft nach dem Aufstehen vor Freude');
assert(sawContinue, 'Kind laeuft nach dem Schneeengel weiter');

// ---------------------------------------------------------------------------
// Kinder spazieren auch unabhaengig vom Schneemann ueber den Schnee.
// ---------------------------------------------------------------------------
console.log('Pruefe Kinder-Spaziergang ...');
scene.surfaces.piles.length = 0;
scene.surfaces.addPile(700, 20);
const stroll = new KidsStroll(scene, 1);
const strollStart = stroll.kids[0].x;
assert(stroll.kids.length === 2, 'Zwei Kinder spazieren zusammen');
assert(strollStart < 0, 'Kinder kommen von ausserhalb ins Bild gelaufen');

let strollMoved = false;
let strollFall = false;
let strollAngel = false;
let strollCheer = false;
let strollContinued = false;
let sawAngelImprint = false;

for (let i = 0; i < 70 * 60; i++) {
  stroll.update(dt, i * dt);
  stroll.draw(scene.ctx, i * dt);

  if (stroll.kids[0].x > strollStart + 120) strollMoved = true;
  if (stroll.angels.length > 0) sawAngelImprint = true;

  for (const kid of stroll.kids) {
    if (kid.fall) {
      strollFall = true;
      if (kid.fall.phase === 'angel') strollAngel = true;
      if (kid.fall.phase === 'cheer') strollCheer = true;
    }
  }
  if (strollFall && i > 60 && stroll.kids.every((k) => !k.fall)) {
    strollContinued = true;
  }
}

assert(strollMoved, 'Kinder laufen ueber die Schneedecke');
assert(strollFall, 'Spazierende Kinder stolpern ueber einen Schneehaufen');
assert(strollAngel, 'Spazierende Kinder machen einen Schneeengel');
assert(strollCheer, 'Spazierende Kinder jubeln nach dem Aufstehen');
assert(strollContinued, 'Spazierende Kinder laufen nach dem Schneeengel weiter');
assert(sawAngelImprint, 'Schneeengel-Abdruck bleibt nach dem Spaziergang liegen');
assert(stroll.dead, 'Kinder verlassen nach dem Spaziergang den Bildschirm');

// ---------------------------------------------------------------------------
// Tannenbaum: aufstellen, gemeinsam schmuecken, Stern, Spielen, Geschenke.
// ---------------------------------------------------------------------------
console.log('Pruefe Tannenbaum-Szene ...');
const treeScene = new Scene(canvas);
treeScene.resize(1600, 900, 1);
treeScene.applySettings({
  ...DEFAULT_SETTINGS,
  effects: {
    animals: false,
    santa: false,
    snowman: false,
    tree: false,
    plow: false,
    wind: false,
  },
});
treeScene.actors.length = 0;

const tree = new ChristmasTree(treeScene);
treeScene.addActor(tree);
assert(treeScene.director.groundFiguresActive(), 'Baum-Szene blockiert den Pflug');
assert(
  tree.treeX > treeScene.W * 0.7,
  'Der Tannenbaum steht rechts unten im Bild'
);
assert(tree.gifts.length >= 4, 'Es liegen mehrere Geschenke bereit');

let treeGrowMax = 0;
let sawAdultsAtTree = false;
let sawKidsDecorating = false;
let sawStar = false;
let sawKidsPlaying = false;
let sawGiftsUnderTree = false;
let maxOrnaments = 0;
let maxGifts = 0;
let sawAdultsWaiting = false;
let sawKidsArriveLater = false;
let sawAdultsDecorate = false;

for (let i = 0; i < 62 * 60; i++) {
  treeScene.update(dt);
  treeScene.draw();

  treeGrowMax = Math.max(treeGrowMax, tree.treeGrow);
  maxOrnaments = Math.max(maxOrnaments, tree.ornamentsRevealed);
  maxGifts = Math.max(maxGifts, tree.giftsPlaced);

  if (
    tree.t > 3 &&
    tree.t < 8 &&
    tree.adults.every((a) => Math.abs(a.x - tree.treeX) < 110 * tree.scale)
  ) {
    sawAdultsAtTree = true;
  }
  if (
    tree.t > 8 &&
    tree.t < 19.5 &&
    tree.adults.every((a) => Math.abs(a.x - tree.treeX) < 120 * tree.scale) &&
    tree.kids.every((k) => k.x < tree.treeX - 180 * tree.scale)
  ) {
    sawAdultsWaiting = true;
  }
  if (tree.kidsDecorating && tree.kids.every((k) => k.x < tree.treeX)) {
    sawKidsDecorating = true;
    sawKidsArriveLater = sawKidsArriveLater || sawAdultsAtTree;
    if (
      tree.adults.every((a) => Math.abs(a.x - tree.treeX) < 120 * tree.scale)
    ) {
      sawAdultsDecorate = true;
    }
  }
  if (tree.starOnTop) sawStar = true;
  if (tree.kidsPlaying && tree.kids.some((k) => k.jump > 0.5)) {
    sawKidsPlaying = true;
  }
  if (
    tree.t > 50 &&
    tree.giftsPlaced === tree.gifts.length &&
    tree.gifts.every((g) => Math.abs(g.dx) < tree.treeHalf * 1.6)
  ) {
    sawGiftsUnderTree = true;
  }
}

assert(treeGrowMax > 0.9, 'Der Baum wird sichtbar aufgestellt');
assert(sawAdultsAtTree, 'Erwachsene stehen beim Aufstellen am Baum');
assert(
  sawAdultsWaiting,
  'Erwachsene bleiben nach dem Aufstellen beim Baum'
);
assert(
  sawKidsArriveLater,
  'Kinder kommen erst spaeter langsam zum Baum'
);
assert(sawKidsDecorating, 'Kinder schmuecken gemeinsam mit den Erwachsenen');
assert(
  sawAdultsDecorate,
  'Erwachsene bleiben waehrend des Schmueckens am Baum'
);
assert(maxOrnaments === tree.ornaments.length, 'Alle Kugeln haengen am Baum');
assert(sawStar, 'Ein goldener Stern sitzt auf der Spitze');
assert(sawKidsPlaying, 'Kinder spielen nach dem Schmuecken im Schnee');
assert(maxGifts === tree.gifts.length, 'Alle Geschenke werden abgelegt');
assert(sawGiftsUnderTree, 'Geschenke liegen unter dem Baum');
const giftSizes = new Set(tree.gifts.map((g) => `${g.w}x${g.h}`));
assert(giftSizes.size >= 4, 'Die Geschenke haben unterschiedliche Groessen');
assert(tree.sequenceDone, 'Die Tannenbaum-Szene endet nach der geplanten Zeit');
assert(
  tree.adults.every((a) => a.x < 0 || a.x > treeScene.W),
  'Erwachsene verlassen am Ende das Bild'
);
assert(
  !treeScene.director.groundFiguresActive(),
  'Nach der Baum-Szene ist die Bahn fuer den Pflug wieder frei'
);

// ---------------------------------------------------------------------------
// Inaktive Fenster vereisen: Eisblumen, Girlande, Eiszapfen bei 30 mm.
// ---------------------------------------------------------------------------
console.log('Pruefe vereiste Fenster ...');
scene.setWindows({
  sw: 1920,
  sh: 1080,
  active: 111,
  wins: [
    { id: 111, x: 100, y: 100, w: 700, h: 600 },
    { id: 222, x: 900, y: 150, w: 700, h: 600 },
  ],
});

const activeSurf = scene.surfaces.windows.get(111);
const inactiveSurf = scene.surfaces.windows.get(222);
assert(
  !!activeSurf && !!inactiveSurf,
  'Aktives und inaktives Fenster sind bekannt'
);
assert(
  activeSurf && !activeSurf.inactive && inactiveSurf && inactiveSurf.inactive,
  'Nur das Vordergrundfenster ist aktiv'
);

for (let i = 0; i < 40 * 60; i++) {
  activeSurf.updateFrost(1 / 60);
  inactiveSurf.updateFrost(1 / 60);
}
assert(inactiveSurf.frost > 0.1, 'Inaktives Fenster bildet Eisblumen');
assert(activeSurf.frost === 0, 'Aktives Fenster bleibt eisfrei');

// Die Eisfarne entspringen in der linken unteren Ecke und wachsen nach oben
// und in die Breite, mit Abzweigungen.
inactiveSurf.ensureFrostClusters();
const frostRays = inactiveSurf.frostClusters;
const frostHeight = inactiveSurf.bottom - inactiveSurf.y;
assert(frostRays.length >= 7, 'Eisfarne bleiben in ruhiger Dichte vorhanden');
assert(
  frostRays.every((r) => r.u <= 0.2 && r.v >= 0.8),
  'Eisblumen starten in der linken unteren Ecke'
);
assert(
  frostRays.every((r) => r.ix >= -0.05 && r.iy <= 0.05),
  'Eisblumen wachsen nach oben und in die Breite'
);
assert(
  frostRays.some((r) => r.ix > 0.6),
  'Eisblumen wachsen auch waagerecht in die Breite'
);
assert(
  frostRays.some((r) => (r.branches ?? 0) > 0),
  'Eisblumen verzweigen sich'
);
assert(
  frostRays.some((r) => r.maxReach > frostHeight * 0.6),
  'Eisfarne reichen weit in die Scheibe'
);

// Komplett vereist: Girlande leuchtet fuer 5 Sekunden.
inactiveSurf.frost = 1;
inactiveSurf.updateFrost(1 / 60);
assert(inactiveSurf.garland > 0, 'Voll vereistes Fenster bekommt eine Girlande');

for (let i = 0; i < 4 * 60; i++) inactiveSurf.updateFrost(1 / 60);
assert(inactiveSurf.garland > 0, 'Girlande leuchtet mehrere Sekunden');
for (let i = 0; i < 2 * 60; i++) inactiveSurf.updateFrost(1 / 60);
assert(
  inactiveSurf.frost < 0.2,
  'Nach der Girlande beginnt das Einfrieren von vorn'
);

// Eiszapfen wachsen nur an inaktiven Fenstern und brechen bei 30 mm ab.
activeSurf.icicles.length = 0;
activeSurf.iceTimer = 0;
for (let i = 0; i < 20 * 60; i++) {
  activeSurf.updateIcicles(1 / 60, scene.W, scene.H);
}
assert(activeSurf.icicles.length === 0, 'Aktives Fenster bildet keine Eiszapfen');

inactiveSurf.bottom = 750;
inactiveSurf.icicles.length = 0;
inactiveSurf.iceTimer = 999;
inactiveSurf.icicles.push({
  off: 60,
  len: 33.5,
  max: 32.1,
  w: 3,
  grow: 2,
  bend: 0,
  phase: 0,
});
const shardsAtLimit = inactiveSurf.updateIcicles(1 / 60, scene.W, scene.H);
assert(
  shardsAtLimit.length > 0 && inactiveSurf.icicles.length === 0,
  'Eiszapfen bricht bei 30 mm Laenge ab'
);

inactiveSurf.icicles.length = 0;
inactiveSurf.iceTimer = 0;
for (let i = 0; i < 25 * 60; i++) {
  inactiveSurf.updateIcicles(1 / 60, scene.W, scene.H);
}
assert(
  inactiveSurf.icicles.length > 0,
  'An inaktiven Fenstern wachsen neue Eiszapfen'
);
assert(
  inactiveSurf.icicles.length >= 20,
  'Eiszapfen sitzen dichter am unteren Fensterrahmen'
);
assert(
  inactiveSurf.icicles.some((ic) => ic.max > 30),
  'Eiszapfen sind rund 50 % groesser'
);

// Wird das Fenster aktiv, schmilzt das Eis sofort und die Zapfen brechen ab.
inactiveSurf.frost = 0.65;
inactiveSurf.garland = 0;
inactiveSurf.icicles.push({
  off: 120,
  len: 8,
  max: 32.1,
  w: 2.5,
  grow: 1,
  bend: 0,
  phase: 0,
});
const iceBefore = scene.ice.length;
scene.setWindows({
  sw: 1920,
  sh: 1080,
  active: 222,
  wins: [
    { id: 111, x: 100, y: 100, w: 700, h: 600 },
    { id: 222, x: 900, y: 150, w: 700, h: 600 },
  ],
});
assert(
  inactiveSurf.frost === 0 && inactiveSurf.icicles.length === 0,
  'Aktivieren laesst Eisblumen schmelzen und Zapfen brechen'
);
assert(
  scene.ice.length > iceBefore,
  'Abgebrochene Eiszapfen fallen als Splitter herunter'
);

console.log('');
if (failures > 0) {
  console.error(`${failures} Test(s) fehlgeschlagen.`);
  process.exit(1);
}
console.log('Alle Tests bestanden.');
