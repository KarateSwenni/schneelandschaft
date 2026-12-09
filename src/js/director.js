import { rand } from './utils.js';
import { Fox, Rabbit, Yeti } from './actors/animals.js';
import { ReindeerHerd } from './actors/reindeer.js';
import { Santa } from './actors/santa.js';
import { SnowmanBuilder } from './actors/snowman.js';
import { ChristmasTree } from './actors/tree.js';
import { KidsStroll } from './actors/kids.js';
import { Plow } from './actors/plow.js';
import { SnowOwl } from './actors/owl.js';
import { PolarBearFamily } from './actors/polarbears.js';
import { PenguinWalk, canHostPenguins } from './actors/penguin.js';

/**
 * Regie: entscheidet, wann Tiere, Weihnachtsmann, Schneemann, Pflug und
 * Windboeen auftauchen.
 *
 * Tiere und Menschen kommen strikt getrennt: Solange eine Tier- oder
 * Menschen-Szene laeuft, beginnt keine neue Szene. Danach folgt eine kurze
 * Pause, und die jeweils andere Gruppe ist an der Reihe. Der Pflug faehrt
 * nur in einer eigenen, freien Passage.
 */
export class Director {
  constructor(scene) {
    this.scene = scene;

    // Der Pflug reserviert sich eine Passage und wartet, bis die Bahn frei
    // ist. Solange fahren keine anderen Figuren.
    this.timers = {
      plow: 33,
      gust: 16,
    };
    this.plowPending = false;

    this.effects = {
      animals: true,
      santa: true,
      snowman: true,
      tree: true,
      plow: true,
      wind: true,
    };

    // Gemischte Tier-Schleife: Fuchs, Fuchs, Hase, Yeti, Eisbaeren-Familie.
    this.animalBag = [];

    // Auftritts-Rotation. Die Gruppen wechseln sich ab, die Szenen einer
    // Gruppe werden gemischt, damit nichts starr wirkt.
    this.animalActBag = [];
    this.humanActBag = [];
    this.nextGroup = Math.random() < 0.5 ? 'animal' : 'human';
    this.gap = rand(5, 9);
    this.wasBusy = false;
  }

  applyEffects(effects) {
    this.effects = { ...this.effects, ...effects };
  }

  update(dt) {
    this.updatePlow(dt);
    this.updateGust(dt);

    // Eine laufende Szene (oder der Pflug) hat Vorrang. Erst wenn alles
    // vorbei ist, beginnt nach einer kleinen Pause die naechste Szene.
    if (this.stageBusy()) {
      this.wasBusy = true;
      return;
    }

    if (this.wasBusy) {
      this.wasBusy = false;
      this.gap = rand(6, 14);
    }

    this.gap -= dt;
    if (this.gap > 0) return;

    const spawned = this.spawnNextAct();
    this.gap = spawned ? rand(6, 14) : rand(3, 6);
  }

  /** Laeuft gerade irgendeine Tier- oder Menschen-Szene? */
  stageBusy() {
    return (
      this.animalsActive() ||
      this.humansActive() ||
      this.plowPending ||
      this.plowActive()
    );
  }

  /** Tiere, die gerade auf dem Bildschirm zu sehen sind. */
  animalsActive() {
    return this.scene.actors.some(
      (a) =>
        a instanceof Fox ||
        a instanceof Rabbit ||
        a instanceof Yeti ||
        a instanceof PolarBearFamily ||
        a instanceof ReindeerHerd ||
        a instanceof SnowOwl ||
        a instanceof PenguinWalk
    );
  }

  /**
   * Menschen, die gerade zu sehen sind. Ein fertiger Schneemann und ein
   * geschmueckter Baum bleiben als Landschaft stehen und zaehlen nicht mehr
   * als Menschen-Szene.
   */
  humansActive() {
    return this.scene.actors.some((a) => {
      if (a instanceof SnowmanBuilder) return !a.danceDone;
      if (a instanceof ChristmasTree) return a.isActive();
      if (a instanceof KidsStroll) return a.isActive();
      if (a instanceof Santa) return true;
      return false;
    });
  }

  /** Naechste Szene der abwechselnden Gruppen starten. */
  spawnNextAct() {
    const animalsOn = this.effects.animals === true;
    const humansOn = this.humanActsEnabled();

    let group = this.nextGroup;
    if (group === 'animal' && !animalsOn) group = 'human';
    if (group === 'human' && !humansOn) group = 'animal';

    if (group === 'animal' && !animalsOn) return false;
    if (group === 'human' && !humansOn) return false;

    let actor =
      group === 'animal' ? this.nextAnimalAct() : this.nextHumanAct();

    if (!actor) {
      // Die gewaehlte Gruppe hat gerade nichts Passendes. Dann darf die
      // andere Gruppe einspringen, damit keine kuenstliche Leere entsteht.
      const other = group === 'animal' ? 'human' : 'animal';
      if (other === 'animal' && animalsOn) {
        actor = this.nextAnimalAct();
        if (actor) group = 'animal';
      } else if (other === 'human' && humansOn) {
        actor = this.nextHumanAct();
        if (actor) group = 'human';
      }
    }

    if (!actor) return false;

    this.nextGroup = group === 'animal' ? 'human' : 'animal';
    this.scene.addActor(actor);
    return true;
  }

  humanActsEnabled() {
    return this.effects.snowman || this.effects.tree || this.effects.santa;
  }

  nextAnimalAct() {
    if (!this.animalActBag.length) {
      this.animalActBag = [
        'animal',
        'animal',
        'herd',
        'flyingHerd',
        'owl',
        'penguin',
      ];
      this.shuffle(this.animalActBag);
    }

    while (this.animalActBag.length) {
      const kind = this.animalActBag.pop();
      const actor = this.createAnimalAct(kind);
      if (actor) return actor;
    }
    return null;
  }

  createAnimalAct(kind) {
    if (!this.effects.animals) return null;

    if (kind === 'penguin') {
      const surface = this.pickPenguinSurface();
      return surface ? new PenguinWalk(this.scene, surface) : null;
    }
    if (kind === 'animal') {
      return this.makeAnimal(this.nextAnimalKind());
    }
    if (kind === 'herd') {
      return new ReindeerHerd(this.scene, Math.random() < 0.5, false);
    }
    if (kind === 'flyingHerd') {
      return new ReindeerHerd(this.scene, Math.random() < 0.5, true);
    }
    if (kind === 'owl') {
      return new SnowOwl(this.scene);
    }
    return null;
  }

  nextHumanAct() {
    if (!this.humanActBag.length) {
      this.humanActBag = ['snowman', 'tree', 'kids', 'santa'];
      this.shuffle(this.humanActBag);
    }

    while (this.humanActBag.length) {
      const kind = this.humanActBag.pop();
      const actor = this.createHumanAct(kind);
      if (actor) return actor;
    }
    return null;
  }

  createHumanAct(kind) {
    if (kind === 'snowman') {
      if (!this.effects.snowman) return null;
      const snowmen = this.scene.actors.filter(
        (a) => a instanceof SnowmanBuilder
      ).length;
      return snowmen < 2 ? new SnowmanBuilder(this.scene) : null;
    }
    if (kind === 'tree') {
      if (!this.effects.tree) return null;
      if (this.scene.actors.some((a) => a instanceof ChristmasTree)) return null;
      return new ChristmasTree(this.scene);
    }
    if (kind === 'kids') {
      // Die Spaziergaenge gehoeren zu den Menschen-Szenen und werden wie
      // bisher ueber den Schneemann-Schalter gesteuert.
      if (!this.effects.snowman) return null;
      return new KidsStroll(this.scene, Math.random() < 0.5 ? 1 : -1);
    }
    if (kind === 'santa') {
      if (!this.effects.santa) return null;
      return new Santa(this.scene);
    }
    return null;
  }

  pickPenguinSurface() {
    const candidates = [];
    for (const surface of this.scene.surfaces.windows.values()) {
      if (canHostPenguins(this.scene, surface)) candidates.push(surface);
    }
    if (!candidates.length) return null;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  updatePlow(dt) {
    this.timers.plow -= dt;
    if (this.timers.plow > 0) return;

    if (!this.effects.plow) {
      this.plowPending = false;
      this.timers.plow = 20;
      return;
    }
    if (this.plowActive()) {
      this.plowPending = false;
      this.timers.plow = 8;
      return;
    }
    if (this.animalsActive() || this.humansActive()) {
      // Bahn noch besetzt: eine eigene Passage reservieren und warten,
      // bis die letzte Figur aus dem Bild verschwunden ist.
      this.plowPending = true;
      this.timers.plow = 0.8;
      return;
    }

    this.plowPending = false;
    this.timers.plow = rand(70, 135);
    this.scene.addActor(new Plow(this.scene, Math.random() < 0.5 ? 1 : -1));
  }

  updateGust(dt) {
    this.timers.gust -= dt;
    if (this.timers.gust <= 0) {
      this.timers.gust = rand(20, 42);
      if (this.effects.wind) this.scene.triggerGust();
    }
  }

  /** Laeuft gerade ein Schneepflug? */
  plowActive() {
    return this.scene.actors.some((a) => a instanceof Plow);
  }

  /** Stehen oder laufen gerade Menschen am Tannenbaum? */
  treeSceneActive() {
    return this.scene.actors.some(
      (a) => a instanceof ChristmasTree && a.isActive()
    );
  }

  /**
   * Steht oder laeuft unten im Bild gerade eine Figur, die der Pflug nicht
   * ueberfahren soll? Ein Schneemann zaehlt mit, solange die Kinder bauen,
   * die Erwachsenen die Schneefrau bauen oder die beiden tanzen. Danach
   * bleibt er als Landschaft stehen und blockiert den Pflug nicht mehr.
   */
  groundFiguresActive() {
    return this.scene.actors.some((a) => {
      if (a instanceof Fox || a instanceof Rabbit || a instanceof Yeti) return true;
      if (a instanceof PolarBearFamily) return true;
      if (a instanceof ReindeerHerd && !a.flying) return true;
      if (a instanceof PenguinWalk) return true;
      if (a instanceof KidsStroll && a.isActive()) return true;
      if (a instanceof SnowmanBuilder && !a.danceDone) return true;
      if (a instanceof ChristmasTree && a.isActive()) return true;
      if (a instanceof Santa) {
        // Nur Flug und Jubel im Schlitten sind ausserhalb des Bodens.
        return a.mode !== 'fly' && a.mode !== 'celebrate';
      }
      return false;
    });
  }

  makeAnimal(kind) {
    const fromLeft = Math.random() < 0.5;
    if (kind === 'yeti') return new Yeti(this.scene, fromLeft);
    if (kind === 'bears') return new PolarBearFamily(this.scene, fromLeft);
    if (kind === 'fox') return new Fox(this.scene, fromLeft);
    return new Rabbit(this.scene, fromLeft);
  }

  spawnAnimal() {
    this.scene.addActor(this.makeAnimal(this.nextAnimalKind()));
  }

  /** Naechstes Tier aus der gemischten Schleife ziehen. */
  nextAnimalKind() {
    if (!this.animalBag.length) {
      this.animalBag = ['fox', 'fox', 'rabbit', 'yeti', 'bears'];
      this.shuffle(this.animalBag);
    }
    return this.animalBag.pop();
  }

  shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
  }
}
