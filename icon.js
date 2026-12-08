'use strict';

/**
 * Erzeugt zur Laufzeit ein kleines Schneeflocken-PNG fuer das Tray-Icon.
 * So muss keine Binaerdatei mitgeliefert werden.
 */

const zlib = require('node:zlib');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([length, typeAndData, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // Bittiefe
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // Filter: none
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function buildSegments(n) {
  const cx = n / 2;
  const cy = n / 2;
  const radius = n * 0.4;
  const segments = [];

  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3 - Math.PI / 2;
    const ex = cx + Math.cos(angle) * radius;
    const ey = cy + Math.sin(angle) * radius;
    segments.push([cx, cy, ex, ey]);

    for (const t of [0.52, 0.78]) {
      const bx = cx + Math.cos(angle) * radius * t;
      const by = cy + Math.sin(angle) * radius * t;
      for (const side of [-1, 1]) {
        const branchAngle = angle + side * (Math.PI / 3.1);
        const length = radius * (0.30 - t * 0.11);
        segments.push([
          bx,
          by,
          bx + Math.cos(branchAngle) * length,
          by + Math.sin(branchAngle) * length,
        ]);
      }
    }
  }
  return segments;
}

/**
 * @param {number} size Kantenlaenge in Pixeln
 * @returns {Buffer} PNG-Daten
 */
function snowflakeIcon(size = 32) {
  const ss = 4;
  const n = size * ss;
  const segments = buildSegments(n);

  const outline = new Float32Array(n * n);
  const core = new Float32Array(n * n);
  const outlineHalf = n * 0.052;
  const coreHalf = n * 0.042;

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let dmin = 1e9;
      for (let s = 0; s < segments.length; s++) {
        const seg = segments[s];
        const d = distToSegment(x + 0.5, y + 0.5, seg[0], seg[1], seg[2], seg[3]);
        if (d < dmin) dmin = d;
      }
      const i = y * n + x;
      outline[i] = Math.max(0, Math.min(1, outlineHalf + 0.5 - dmin));
      core[i] = Math.max(0, Math.min(1, coreHalf + 0.5 - dmin));
    }
  }

  // 4x4-Supersampling herunterrechnen und zusammensetzen.
  const out = Buffer.alloc(size * size * 4);
  const samples = ss * ss;
  const outlineColor = [0x1b, 0x35, 0x50];
  const coreColor = [0xff, 0xff, 0xff];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let ao = 0;
      let ac = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const i = (y * ss + sy) * n + (x * ss + sx);
          ao += outline[i];
          ac += core[i];
        }
      }
      ao /= samples;
      ac /= samples;

      // Kern (weiss) liegt ueber der dunklen Kontur.
      const alpha = ac + ao * (1 - ac);
      const o = (y * size + x) * 4;
      if (alpha <= 0.003) {
        out[o] = 0;
        out[o + 1] = 0;
        out[o + 2] = 0;
        out[o + 3] = 0;
        continue;
      }
      const inv = 1 / alpha;
      out[o] = Math.round((coreColor[0] * ac + outlineColor[0] * ao * (1 - ac)) * inv);
      out[o + 1] = Math.round((coreColor[1] * ac + outlineColor[1] * ao * (1 - ac)) * inv);
      out[o + 2] = Math.round((coreColor[2] * ac + outlineColor[2] * ao * (1 - ac)) * inv);
      out[o + 3] = Math.round(alpha * 255);
    }
  }

  return encodePng(size, size, out);
}

module.exports = { snowflakeIcon, encodePng };
