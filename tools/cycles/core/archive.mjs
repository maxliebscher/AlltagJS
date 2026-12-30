// Little-endian, independently compressed attribute blocks. A reader needs
// only JSON, an array of 32-bit numbers and a zlib decoder.
import { closeSync, mkdirSync, openSync, readSync, writeFileSync, writeSync } from 'node:fs';
import { endianness } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

export const blockSize = 8 * 1024 ** 2, fileSize = 64 * 1024 ** 2;
const types = { f32: Float32Array, u32: Uint32Array };
if (endianness() !== 'LE') throw new Error('The exporter requires a little-endian host');

export function archive(directory) {
  const buffers = [];
  let fd;
  mkdirSync(directory, { recursive: true });

  function close() {
    if (fd !== undefined) closeSync(fd);
    fd = undefined;
  }

  function store(data, width) {
    const type = data instanceof Float32Array ? 'f32' : 'u32';
    if (!(data instanceof types[type]) || !data.length || data.length % width) throw new Error('Invalid attribute');
    const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const blocks = [];
    for (let i = 0; i < bytes.length; i += blockSize) {
      const raw = bytes.subarray(i, i + blockSize);
      const packed = deflateSync(raw, { level: 1 });
      let file = buffers.at(-1);
      if (!file || file.bytes + packed.length > fileSize) {
        close();
        file = { file: `mesh-${String(buffers.length).padStart(3, '0')}.bin`, bytes: 0 };
        fd = openSync(join(directory, file.file), 'w');
        buffers.push(file);
      }
      blocks.push([buffers.length - 1, file.bytes, packed.length, raw.length, crc32(raw)]);
      let n = 0;
      while (n < packed.length) {
        const written = writeSync(fd, packed, n, packed.length - n);
        if (!written) throw new Error('Short geometry write');
        n += written;
      }
      file.bytes += n;
    }
    return { type, width, count: data.length / width, blocks };
  }

  return { buffers, store, close };
}

export function readAttribute(directory, buffers, attr, files) {
  const { count, width, type, blocks } = attr;
  if (!Object.hasOwn(types, type) || !Number.isSafeInteger(count) || count < 1 ||
      !Number.isInteger(width) || width < 1 || width > 16 || count * width * 4 > 512 * 1024 ** 2) {
    throw new Error('Invalid attribute descriptor');
  }
  const out = new types[type](count * width), dest = Buffer.from(out.buffer);
  let at = 0;
  for (const [index, offset, length, size, crc] of blocks) {
    const f = buffers[index];
    if (!f || !/^mesh-\d+\.bin$/.test(f.file) || ![offset, length, size].every(Number.isSafeInteger) ||
        length < 1 || length > fileSize || size < 1 || size > blockSize || offset < 0 ||
        offset + length > f.bytes || at + size > dest.length) throw new Error('Bad buffer range');
    const fd = files?.get(index) ?? openSync(join(directory, f.file), 'r');
    files?.set(index,fd);
    try {
      const compressed = Buffer.allocUnsafe(length);
      let n = 0;
      while (n < length) {
        const got = readSync(fd, compressed, n, length - n, offset + n);
        if (!got) throw new Error('Truncated buffer');
        n += got;
      }
      const raw = inflateSync(compressed, { maxOutputLength: size });
      if (raw.length !== size || crc32(raw) !== crc) throw new Error('Damaged geometry block');
      raw.copy(dest, at);
      at += size;
    } finally { if (!files) closeSync(fd); }
  }
  if (at !== dest.length) throw new Error('Incomplete attribute');
  return out;
}

// Three.js generators produce RGBA DataTextures in memory. Keep the
// original bytes, repeat and colour space. PNG row zero is the top row.
export function writeTexture(directory, name, texture) {
  const { width, height, data } = texture.image;
  if (!(data instanceof Uint8Array) || data.length !== width * height * 4) {
    throw new Error(`Expected an RGBA8 data texture for ${name}`);
  }
  const row = width * 4, pixels = Buffer.alloc(height * (row + 1));
  for (let y = 0; y < height; y++) {
    const start = row * (texture.flipY ? y : height - y - 1);
    pixels.set(data.subarray(start, start + row), y * (row + 1) + 1);
  }
  const chunk = (id, body) => {
    const b = Buffer.alloc(body.length + 12);
    b.writeUInt32BE(body.length);
    b.write(id, 4);
    b.set(body, 8);
    b.writeUInt32BE(crc32(b.subarray(4, -4)), b.length - 4);
    return b;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const file = name + '.png';
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(pixels, { level: 3 })), chunk('IEND', Buffer.alloc(0))]);
  writeFileSync(join(directory, file), png);
  return { file, width, height, crc32: crc32(png), repeat: texture.repeat.toArray(),
    offset: texture.offset.toArray(), colorSpace: texture.colorSpace || 'data' };
}
