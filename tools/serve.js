#!/usr/bin/env node
// A small static file server so the browser can load the ES modules.
// Node only, built-ins only. Usage: node tools/serve.js [port]
// The server binds to the IPv4 loopback address only, so the private
// checkout never leaves this machine, and it refuses hidden paths such
// as /.git and /.crew. Video files (.mp4, .webm) are streamed and honour
// single HTTP byte ranges so the browser can seek and fall back between
// the two container formats.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// The only address this server listens on: IPv4 loopback.
const HOST = '127.0.0.1';

const rawPort = process.argv[2];
const port = rawPort === undefined ? 8080 : Number(rawPort);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`bad port: ${rawPort}`);
  process.exit(1);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

// The extensions this server treats as video: they get Accept-Ranges, byte
// range support and streaming, because they are the big files and the ones
// the browser needs to seek inside.
const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm']);

// The content type for a file extension, the dot included; the case does not
// matter. An extension this server knows nothing about gets the generic
// binary type.
export function contentType(ext) {
  return TYPES[ext.toLowerCase()] ?? 'application/octet-stream';
}

// True when the pathname addresses a hidden file or directory: any path
// segment that starts with a dot. /.git/config and /.crew are hidden;
// /index.html and /src/film.js are not.
export function isHiddenPath(pathname) {
  return pathname.split('/').some((segment) => segment.startsWith('.'));
}

// Parses a single RFC 7233 byte range against a known file size. The end
// byte in a range is inclusive. Returns:
//   { start, end }        a range this server can serve, both inclusive;
//   false                 a well-formed range that cannot be satisfied, so
//                         the answer is 416;
//   null                  no usable range (absent, malformed, or a multi-range
//                         request this server does not honour), so the whole
//                         file is served with 200.
export function parseByteRange(header, size) {
  if (typeof header !== 'string') return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const first = match[1];
  const second = match[2];
  // "bytes=-" names no range at all.
  if (first === '' && second === '') return null;
  // An empty file satisfies no range.
  if (size <= 0) return false;
  if (first === '') {
    // Suffix range: the last n bytes. "bytes=-0" is not a range.
    const n = Number(second);
    if (n === 0) return null;
    return { start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(first);
  if (second === '') {
    // Open-ended range: from the first byte to the end.
    if (start >= size) return false;
    return { start, end: size - 1 };
  }
  // Closed range: first to last, clamped to the file.
  const end = Number(second);
  if (start > end) return null;
  if (start >= size) return false;
  return { start, end: Math.min(end, size - 1) };
}

// Streams a file, or the inclusive byte range [start, end] of it, into the
// response. Bigger files are never read into memory whole; the response only
// needs write() and end(), so a test double can drive it too.
async function streamFile(file, res, start, end) {
  const stream =
    start === undefined ? createReadStream(file) : createReadStream(file, { start, end });
  for await (const chunk of stream) {
    res.write(chunk);
  }
  res.end();
}

// The request handler, exported so tests can drive it without a socket.
export async function handleRequest(req, res) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('bad request');
    return;
  }
  if (pathname === '/') pathname = '/index.html';

  // Refuse hidden files and directories outright.
  if (isHiddenPath(pathname)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('forbidden');
    return;
  }

  // Refuse anything that resolves outside the project folder.
  const file = path.resolve(root, '.' + pathname);
  if (file !== root && !file.startsWith(root + path.sep)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('forbidden');
    return;
  }

  // A bare request double may carry neither; both then read as GET with no
  // headers, which is the ordinary case.
  const method = typeof req.method === 'string' ? req.method.toUpperCase() : 'GET';
  const headers = req.headers && typeof req.headers === 'object' ? req.headers : {};
  const ext = path.extname(file);
  const type = contentType(ext);
  const isVideo = VIDEO_EXTENSIONS.has(ext.toLowerCase());

  // HEAD reports the same headers a GET would, but never a payload.
  if (method === 'HEAD') {
    let size;
    try {
      const info = await stat(file);
      if (!info.isFile()) throw new Error('not a file');
      size = info.size;
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end();
      return;
    }
    const head = { 'content-type': type, 'content-length': size };
    if (isVideo) head['accept-ranges'] = 'bytes';
    res.writeHead(200, head);
    res.end();
    return;
  }

  if (isVideo) {
    let size;
    try {
      const info = await stat(file);
      if (!info.isFile()) throw new Error('not a file');
      size = info.size;
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('not found');
      return;
    }
    // Node lower-cases incoming header names; a double may not, so both are
    // checked.
    const range = parseByteRange(headers.range ?? headers.Range, size);
    if (range === false) {
      // The range cannot be met: say so and name the whole size.
      res.writeHead(416, {
        'content-type': type,
        'content-range': `bytes */${size}`,
      });
      res.end();
      return;
    }
    if (range) {
      res.writeHead(206, {
        'content-type': type,
        'content-length': range.end - range.start + 1,
        'content-range': `bytes ${range.start}-${range.end}/${size}`,
        'accept-ranges': 'bytes',
      });
      await streamFile(file, res, range.start, range.end);
      return;
    }
    res.writeHead(200, {
      'content-type': type,
      'content-length': size,
      'accept-ranges': 'bytes',
    });
    await streamFile(file, res);
    return;
  }

  // Everything else is small and stays buffered, exactly as before.
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': type });
    res.end(data);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  }
}

const server = createServer((req, res) => {
  handleRequest(req, res);
});

// Running this file is what starts the server; importing it starts nothing.
if (typeof process.argv[1] === 'string' && process.argv[1].endsWith('serve.js')) {
  server.listen(port, HOST, () => {
    console.log(`serving ${root} at http://${HOST}:${port}/`);
  });
}