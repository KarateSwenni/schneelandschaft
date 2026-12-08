/**
 * Minimaler DOM/Canvas-Ersatz fuer den Smoke-Test ohne echtes Fenster.
 */
export function installFakeDom(width = 1920, height = 1080) {
  const noop = () => {};

  function makeCanvas(w = 320, h = 180) {
    const canvas = {
      width: w,
      height: h,
      style: {},
      getContext: () => context,
    };

    const gradient = { addColorStop: noop };

    const context = new Proxy(
      {},
      {
        get(target, prop) {
          if (prop === 'canvas') return canvas;
          if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
            return () => gradient;
          }
          if (prop === 'createPattern') return () => null;
          if (prop === 'measureText') return () => ({ width: 12 });
          if (prop === 'getImageData') {
            return (x, y, w2, h2) => ({
              data: new Uint8ClampedArray(Math.max(1, w2 * h2 * 4)),
              width: w2,
              height: h2,
            });
          }
          if (prop in target) return target[prop];
          return noop;
        },
        set(target, prop, value) {
          target[prop] = value;
          return true;
        },
      }
    );

    return canvas;
  }

  const mainCanvas = makeCanvas(width, height);

  globalThis.window = {
    innerWidth: width,
    innerHeight: height,
    devicePixelRatio: 1,
    addEventListener: noop,
    removeEventListener: noop,
    requestAnimationFrame: (cb) => setTimeout(() => cb(performance.now()), 0),
    cancelAnimationFrame: noop,
  };

  globalThis.document = {
    createElement: (tag) => (tag === 'canvas' ? makeCanvas() : { style: {} }),
    getElementById: () => mainCanvas,
    addEventListener: noop,
    removeEventListener: noop,
    hidden: false,
  };

  globalThis.devicePixelRatio = 1;
  globalThis.requestAnimationFrame = globalThis.window.requestAnimationFrame;

  return mainCanvas;
}
