#!/usr/bin/env node
// A small static file server so the browser can load the ES modules.
// Node only, built-ins only. Usage: node tools/serve.js [port]
// The server binds to the IPv4 loopback address only, so the private
// checkout never leaves this machine, and it refuses hidden paths such
// as /.git and /.crew.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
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
};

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

  try {
    const data = await readFile(file);
    const type = contentType(path.extname(file));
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