'use strict';

/**
 * Waehlt den Bildschirmbereich fuer das Overlay.
 *
 * Die Landschaft soll erst ueber der Taskleiste beginnen. Bei einer unten
 * liegenden Taskleiste ist das der Arbeitsbereich von Windows. Ist die
 * Taskleiste automatisch ausgeblendet, meldet Windows den Arbeitsbereich so
 * gross wie den Bildschirm - dann reicht die Landschaft bis zur unteren
 * Bildschirmkante.
 *
 * Taskleiste an der Seite oder oben: Dann bleibt das Fenster so gross wie der
 * Bildschirm, damit die Bildschirmkoordinaten der Fenster-Erkennung
 * unveraendert bleiben.
 *
 * @param {{bounds: {x:number,y:number,width:number,height:number},
 *          workArea: {x:number,y:number,width:number,height:number}}} display
 * @returns {{x:number,y:number,width:number,height:number}}
 */
function overlayBounds(display) {
  const bounds = display.bounds;
  const work = display.workArea;

  const taskbarAtBottom =
    work.x === bounds.x &&
    work.y === bounds.y &&
    work.width === bounds.width &&
    work.height < bounds.height;

  const b = taskbarAtBottom ? work : bounds;
  return { x: b.x, y: b.y, width: b.width, height: b.height };
}

module.exports = { overlayBounds };
