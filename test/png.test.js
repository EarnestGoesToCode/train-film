import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { createBuffer, setPixel } from '../src/buffer.js';
import { encodePNG } from '../src/png.js';

// An independent CRC-32 implementation, so the test does not trust src/png.js.
function crc32(buf) {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  let c = 0xffffffff;
  for (const byte of buf) {
    c = table[(c ^ byte) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

test('encodePNG writes a valid PNG that decodes back to the same pixels', () => {
  const colours = [
    [10, 20, 30],
    [40, 50, 60],
    [70, 80, 90],
    [100, 110, 120],
    [130, 140, 150],
    [160, 170, 180],
  ];
  const buf = createBuffer(3, 2);
  colours.forEach(([r, g, b], i) => {
    setPixel(buf, i % 3, Math.floor(i / 3), r, g, b, 255);
  });

  const png = encodePNG(buf);

  // 8-byte PNG signature
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);

  // Walk the chunks, re-computing every CRC.
  const chunks = [];
  let offset = 8;
  while (offset < png.length) {
    const len = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString('ascii');
    const data = png.subarray(offset + 8, offset + 8 + len);
    const crc = png.readUInt32BE(offset + 8 + len);
    assert.equal(
      crc,
      crc32(png.subarray(offset + 4, offset + 8 + len)),
      `CRC mismatch for chunk ${type}`
    );
    chunks.push({ type, data });
    offset += 12 + len;
  }
  assert.deepEqual(chunks.map((c) => c.type), ['IHDR', 'IDAT', 'IEND']);
  assert.equal(chunks[2].data.length, 0);

  // IHDR: 3x2, 8-bit, colour type 6 (RGBA), no interlace
  const ihdr = chunks[0].data;
  assert.equal(ihdr.length, 13);
  assert.equal(ihdr.readUInt32BE(0), 3);
  assert.equal(ihdr.readUInt32BE(4), 2);
  assert.equal(ihdr[8], 8);
  assert.equal(ihdr[9], 6);
  assert.equal(ihdr[10], 0);
  assert.equal(ihdr[11], 0);
  assert.equal(ihdr[12], 0);

  // IDAT: inflate and check every scanline and pixel byte
  const raw = inflateSync(chunks[1].data);
  const stride = 3 * 4 + 1;
  assert.equal(raw.length, stride * 2);
  for (let y = 0; y < 2; y++) {
    assert.equal(raw[y * stride], 0, `filter byte of row ${y} must be 0`);
    for (let x = 0; x < 3; x++) {
      const i = y * stride + 1 + x * 4;
      const [r, g, b] = colours[y * 3 + x];
      assert.deepEqual([...raw.subarray(i, i + 4)], [r, g, b, 255]);
    }
  }
});