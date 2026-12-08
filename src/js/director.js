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

/**
 * Regie: entscheidet, wann Tiere, Weihnachtsmann, Schneemann, Pflug und
 * Windboeen auftauchen. Die ersten Auftritte kommen frueh, danach in
 * unregelmaessigen Abstaenden.
 */
export class Director {
  constructor(scene) {
    this.scene = scene;
    this.timers = {
      animal: 7,
      herd: 19,
      flyingHerd: 58,
      owl: 24,
      santa: 14,
      snowman: 21,
      tree: 108,
      walk: 9,
      plow: 33,
      gust: 16,
    };
    this.effects = {
      animals: true,
      santa: true,
      snowman: true,
      tree: true,
      plow: true,
      wind: true,
    };

    // Der Pflug darf nur fahren, wenn kein Tier laeuft. Ist er faellig,
    // wartet er auf eine freie Bahn; solange kommen keine neuen Tiere dazu.
    this.plowPending = false;

    // Tier-Schleife: Fuchs, Fuchs, Hase, Yeti, Eisbaeren-Familie. Jede Runde
    // wird gemischt, damit alle regelmaessig, aber nicht starr auftauchen.
    this.animalBag = [];
  }

  applyEffects(effects) {
    this.effects = { ...this.effects, ...effects };
  }

  update(dt) {
    const timers = this.timers;

    timers.animal -= dt;
    if (timers.animal <= 0) {
      if (!this.effects.animals) {
        timers.animal = 15;
      } else if (this.plowPending || this.plowActive()) {
        // Der Pflug hat Vorrang: keine neuen Tiere, bis er durch ist.
        timers.animal = 4;
      } else {
        const busy = this.scene.actors.some(
          (a) =>
            a instanceof Fox ||
            a instanceof Rabbit ||
            a instanceof Yeti ||
            a instanceof PolarBearFamily
        );
        if (busy) {
          // Immer nur ein Tier gleichzeitig, sonst laufen sie durcheinander.
          timers.animal = 5;
        } else {
          timers.animal = rand(16, 34);
          this.spawnAnimal();
        }
      }
    }

    // Kleine Herde laeuft unten ueber die Schneedecke.
    timers.herd -= dt;
    if (timers.herd <= 0) {
      if (!this.effects.animals) {
        timers.herd = 20;
      } else if (this.plowPending || this.plowActive()) {
        timers.herd = 4;
      } else {
        const busy = this.scene.actors.some(
          (a) => a instanceof ReindeerHerd && !a.flying
        );
        if (busy) {
          timers.herd = 8;
        } else {
          timers.herd = rand(58, 108);
          this.scene.addActor(
            new ReindeerHerd(this.scene, Math.random() < 0.5, false)
          );
        }
      }
    }

    // Ab und zu zieht eine kleine Herde hoch durch den Nachthimmel.
    timers.flyingHerd -= dt;
    if (timers.flyingHerd <= 0) {
      if (!this.effects.animals) {
        timers.flyingHerd = 25;
      } else {
        const busy = this.scene.actors.some(
          (a) => a instanceof ReindeerHerd && a.flying
        );
        if (busy) {
          timers.flyingHerd = 8;
        } else {
          timers.flyingHerd = rand(95, 170);
          this.scene.addActor(
            new ReindeerHerd(this.scene, Math.random() < 0.5, true)
          );
        }
      }
    }

    // Schneeeule: landet auf einer offenen Fensterkante und sitzt dort
    // 10 Sekunden. Ohne Fenster dreht sie ein paar Schleifen.
    timers.owl -= dt;
    if (timers.owl <= 0) {
      if (!this.effects.animals) {
        timers.owl = 30;
      } else if (this.scene.actors.some((a) => a instanceof SnowOwl)) {
        timers.owl = 15;
      } else {
        timers.owl = rand(85, 165);
        this.scene.addActor(new SnowOwl(this.scene));
      }
    }

    timers.santa -= dt;
    if (timers.santa <= 0) {
      timers.santa = rand(80, 150);
      if (this.effects.santa && !this.scene.actors.some((a) => a instanceof Santa)) {
        this.scene.addActor(new Santa(this.scene));
      }
    }

    timers.snowman -= dt;
    if (timers.snowman <= 0) {
      if (!this.effects.snowman) {
        timers.snowman = 20;
      } else {
        const snowmen = this.scene.actors.filter(
          (a) => a instanceof SnowmanBuilder
        ).length;
        if (this.plowPending || this.plowActive()) {
          // Der Pflug hat Vorrang: keine neuen Figuren auf die Bahn stellen.
          timers.snowman = 3;
        } else if (this.treeSceneActive()) {
          // Erst die Tannenbaum-Szene zu Ende spielen lassen.
          timers.snowman = 8;
        } else if (snowmen < 2) {
          timers.snowman = rand(110, 200);
          this.scene.addActor(new SnowmanBuilder(this.scene));
        } else {
          timers.snowman = 30;
        }
      }
    }

    // Erwachsene stellen rechts unten einen Tannenbaum auf, Kinder schmuecken
    // ihn mit, danach wird gespielt und beschert.
    timers.tree -= dt;
    if (timers.tree <= 0) {
      if (!this.effects.tree) {
        timers.tree = 30;
      } else if (this.treeSceneActive()) {
        timers.tree = 10;
      } else if (
        this.scene.actors.some(
          (a) => a instanceof SnowmanBuilder && !a.danceDone
        )
      ) {
        // Nicht parallel zur Schneemann-/Schneefrau-/Tanz-Szene.
        timers.tree = 6;
      } else if (this.scene.actors.some((a) => a instanceof ChristmasTree)) {
        // Der vorige Baum steht noch (oder blendet gerade aus).
        timers.tree = 20;
      } else if (
        this.scene.actors.some((a) => a instanceof KidsStroll && a.isActive())
      ) {
        // Nicht gleichzeitig mit den spazierenden Kindern auftreten.
        timers.tree = 5;
      } else if (this.plowPending || this.plowActive()) {
        timers.tree = 4;
      } else {
        timers.tree = rand(300, 520);
        this.scene.addActor(new ChristmasTree(this.scene));
      }
    }

    // Zwischendurch spazieren die Kinder einfach so ueber den Schnee und
    // stolpern dabei ueber die Haufen vom Fensterschnee.
    timers.walk -= dt;
    if (timers.walk <= 0) {
      if (!this.effects.snowman) {
        timers.walk = 25;
      } else if (this.plowPending || this.plowActive()) {
        timers.walk = 5;
      } else if (this.treeSceneActive()) {
        // Die Baumkinder sind schon unterwegs.
        timers.walk = rand(12, 26);
      } else if (
        this.scene.actors.some((a) => a instanceof KidsStroll && a.isActive())
      ) {
        // Die vorige Gruppe ist noch unterwegs: danach eine Pause goennen.
        timers.walk = rand(18, 36);
      } else {
        timers.walk = rand(52, 115);
        this.scene.addActor(
          new KidsStroll(this.scene, Math.random() < 0.5 ? 1 : -1)
        );
      }
    }

    timers.plow -= dt;
    if (timers.plow <= 0) {
      if (!this.effects.plow) {
        this.plowPending = false;
        timers.plow = 20;
      } else if (this.plowActive()) {
        this.plowPending = false;
        timers.plow = 8;
      } else if (this.groundFiguresActive()) {
        // Bahn noch besetzt: eine eigene Passage reservieren und warten,
        // bis die letzte Figur unten verschwunden ist.
        this.plowPending = true;
        timers.plow = 0.8;
      } else {
        this.plowPending = false;
        timers.plow = rand(70, 135);
        this.scene.addActor(new Plow(this.scene, Math.random() < 0.5 ? 1 : -1));
      }
    }

    timers.gust -= dt;
    if (timers.gust <= 0) {
      timers.gust = rand(20, 42);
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

  spawnAnimal() {
    const fromLeft = Math.random() < 0.5;
    const kind = this.nextAnimalKind();
    if (kind === 'yeti') {
      this.scene.addActor(new Yeti(this.scene, fromLeft));
    } else if (kind === 'bears') {
      this.scene.addActor(new PolarBearFamily(this.scene, fromLeft));
    } else if (kind === 'fox') {
      this.scene.addActor(new Fox(this.scene, fromLeft));
    } else {
      this.scene.addActor(new Rabbit(this.scene, fromLeft));
    }
  }

  /** Naechstes Tier aus der gemischten Schleife ziehen. */
  nextAnimalKind() {
    if (!this.animalBag.length) {
      this.animalBag = ['fox', 'fox', 'rabbit', 'yeti', 'bears'];
      for (let i = this.animalBag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = this.animalBag[i];
        this.animalBag[i] = this.animalBag[j];
        this.animalBag[j] = tmp;
      }
    }
    return this.animalBag.pop();
  }
}
