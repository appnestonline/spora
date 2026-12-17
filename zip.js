/**
 * Spora - minimal ZIP writer/reader (store + deflate), zero dependencies.
 * Used for the full backup (spora.db snapshot + photos) and the CSV export,
 * and by `node admin.js restore` to read a backup back.
 * No ZIP64: a single archive is capped at 4 GB (the backup says so if hit).
 */
'use strict';

const fs = require('node:fs');
const zlib = require('node:zlib');

const crc32 = zlib.crc32 || ((buf) => {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
});

function dosTime(d) { return ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff; }
function dosDate(d) { return (((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff; }

class ZipWriter {
  // write(buf) may return a promise (HTTP backpressure)
  constructor(write) {
    this.write = write;
    this.offset = 0;
    this.entries = [];
  }

  async add(name, data, { mtime = new Date(), compress = true } = {}) {
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data) >>> 0;
    let method = 0;
    let body = data;
    if (compress && data.length > 128) {
      const d = zlib.deflateRawSync(data, { level: 6 });
      if (d.length < data.length) { method = 8; body = d; }
    }
    if (this.offset + 30 + nameBuf.length + body.length > 0xfffffffe) throw new Error('Archive would exceed 4 GB - copy the data folder instead');
    if (this.entries.length >= 0xffff) throw new Error('Too many files for one archive');
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);             // version needed
    h.writeUInt16LE(0x0800, 6);         // UTF-8 names
    h.writeUInt16LE(method, 8);
    h.writeUInt16LE(dosTime(mtime), 10);
    h.writeUInt16LE(dosDate(mtime), 12);
    h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(body.length, 18);
    h.writeUInt32LE(data.length, 22);
    h.writeUInt16LE(nameBuf.length, 26);
    h.writeUInt16LE(0, 28);
    this.entries.push({ nameBuf, crc, method, csize: body.length, usize: data.length, offset: this.offset, t: dosTime(mtime), d: dosDate(mtime) });
    await this.write(h);
    await this.write(nameBuf);
    await this.write(body);
    this.offset += 30 + nameBuf.length + body.length;
  }

  async finish() {
    const start = this.offset;
    let size = 0;
    for (const e of this.entries) {
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0);
      c.writeUInt16LE(20, 4);           // made by
      c.writeUInt16LE(20, 6);           // needed
      c.writeUInt16LE(0x0800, 8);
      c.writeUInt16LE(e.method, 10);
      c.writeUInt16LE(e.t, 12);
      c.writeUInt16LE(e.d, 14);
      c.writeUInt32LE(e.crc, 16);
      c.writeUInt32LE(e.csize, 20);
      c.writeUInt32LE(e.usize, 24);
      c.writeUInt16LE(e.nameBuf.length, 28);
      c.writeUInt32LE(e.offset, 42);
      await this.write(c);
      await this.write(e.nameBuf);
      size += 46 + e.nameBuf.length;
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(this.entries.length, 8);
    end.writeUInt16LE(this.entries.length, 10);
    end.writeUInt32LE(size, 12);
    end.writeUInt32LE(start, 16);
    await this.write(end);
  }
}

// [{name, size, read()}] from a zip file on disk, without loading it whole
function readZip(file) {
  const fd = fs.openSync(file, 'r');
  const total = fs.fstatSync(fd).size;
  const tailLen = Math.min(total, 65557);
  const tail = Buffer.alloc(tailLen);
  fs.readSync(fd, tail, 0, tailLen, total - tailLen);
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) { fs.closeSync(fd); throw new Error('Not a zip file'); }
  const count = tail.readUInt16LE(eocd + 10);
  const cdSize = tail.readUInt32LE(eocd + 12);
  const cdOff = tail.readUInt32LE(eocd + 16);
  const cd = Buffer.alloc(cdSize);
  fs.readSync(fd, cd, 0, cdSize, cdOff);
  const out = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (cd.readUInt32LE(p) !== 0x02014b50) throw new Error('Corrupt zip directory');
    const method = cd.readUInt16LE(p + 10);
    const crc = cd.readUInt32LE(p + 16);
    const csize = cd.readUInt32LE(p + 20);
    const usize = cd.readUInt32LE(p + 24);
    const nlen = cd.readUInt16LE(p + 28);
    const xlen = cd.readUInt16LE(p + 30);
    const clen = cd.readUInt16LE(p + 32);
    const loff = cd.readUInt32LE(p + 42);
    const name = cd.toString('utf8', p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    out.push({
      name, size: usize,
      read() {
        const lh = Buffer.alloc(30);
        fs.readSync(fd, lh, 0, 30, loff);
        if (lh.readUInt32LE(0) !== 0x04034b50) throw new Error(`Corrupt entry ${name}`);
        const start = loff + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
        const raw = Buffer.alloc(csize);
        fs.readSync(fd, raw, 0, csize, start);
        const data = method === 8 ? zlib.inflateRawSync(raw) : method === 0 ? raw : null;
        if (!data) throw new Error(`${name}: unsupported compression ${method}`);
        if ((crc32(data) >>> 0) !== crc) throw new Error(`${name}: checksum mismatch`);
        return data;
      },
    });
  }
  out.close = () => fs.closeSync(fd);
  return out;
}

module.exports = { ZipWriter, readZip, crc32 };
