'use strict';

/**
 * Erzeugt assets/schneeflocke.ico fuer die Desktop-Verknuepfung.
 *
 * Das ICO enthaelt PNG-Eintraege von 16 bis 256 Pixeln (Windows Vista und
 * neuer). Die Flocke wird einmal in 256 Pixeln gezeichnet und fuer die
 * kleineren Groessen heruntergerechnet, damit das Skript schnell bleibt.
 */

const fs = require('node:fs');
const path = require('node:path');
const { snowflakeIcon } = require('../icon.js');

const SIZES = [16, 24, 32, 48, 64, 128, 256];
const MASTER = 256;
const OUT = path.resolve(__dirname, '..', 'assets', 'schneeflocke.ico');

function decodePng(buffer) {
  // Nur das, was icon.js erzeugt: 8 Bit RGBA, Filter 0, ein IDAT-Block.
  let offset = 8;
  let width = 0;
  let height = 0;
  const idat = [];

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6) {
        throw new Error('Unerwartetes PNG-Format.');
      }
    } else if (type === 'IDAT') {
      idat.push(data);
    }
    offset += 12 + length;
  }

  const raw = require('node:zlib').inflateSync(Buffer.concat(idat));
  const stride = width * 4 + 1;
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    if (raw[y * stride] !== 0) throw new Error('PNG-Filter wird nicht unterstuetzt.');
    raw.copy(rgba, y * width * 4, y * stride + 1, (y + 1) * stride);
  }
  return { width, height, rgba };
}

function downsample(image, size) {
  const { width, height, rgba } = image;
  const out = Buffer.alloc(size * size * 4);
  const factor = width / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let count = 0;

      const x0 = Math.floor(x * factor);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * factor));
      const y0 = Math.floor(y * factor);
      const y1 = Math.max(y0 + 1, Math.floor((y + 1) * factor));

      for (let sy = y0; sy < y1 && sy < height; sy++) {
        for (let sx = x0; sx < x1 && sx < width; sx++) {
          const i = (sy * width + sx) * 4;
          const alpha = rgba[i + 3] / 255;
          r += rgba[i] * alpha;
          g += rgba[i + 1] * alpha;
          b += rgba[i + 2] * alpha;
          a += alpha;
          count++;
        }
      }

      const o = (y * size + x) * 4;
      if (a <= 0.002) continue;
      out[o] = Math.round(r / a);
      out[o + 1] = Math.round(g / a);
      out[o + 2] = Math.round(b / a);
      out[o + 3] = Math.round((a / count) * 255);
    }
  }
  return out;
}

function pngForSize(image, size) {
  const { encodePng } = require('../icon.js');
  return encodePng(size, size, downsample(image, size));
}

function buildIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  const directory = Buffer.alloc(images.length * 16);
  let offset = 6 + directory.length;

  images.forEach((image, index) => {
    const entry = index * 16;
    directory[entry] = image.size >= 256 ? 0 : image.size;
    directory[entry + 1] = image.size >= 256 ? 0 : image.size;
    directory[entry + 2] = 0;
    directory[entry + 3] = 0;
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(image.data.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += image.data.length;
  });

  return Buffer.concat([header, directory, ...images.map((image) => image.data)]);
}

const masterPng = snowflakeIcon(MASTER);
const master = decodePng(masterPng);
const images = SIZES.map((size) => ({ size, data: pngForSize(master, size) }));
const ico = buildIco(images);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, ico);

console.log(
  `  ${path.relative(process.cwd(), OUT)}: ${(ico.length / 1024).toFixed(1)} KB ` +
    `(${SIZES.join(', ')} px)`
);
