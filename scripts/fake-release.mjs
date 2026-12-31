// Plays GitHub for a test of the program's own update: one release, v9.9.9, made of the given file.
// Usage: node fake-release.mjs <file> <name after "we1ssmusic-9.9.9-">
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const [, , path, kind] = process.argv;
const file = readFileSync(path);
const name = `we1ssmusic-9.9.9-${kind}`;
const base = 'http://127.0.0.1:8765';
const sums = `${createHash('sha256').update(file).digest('hex')}  ${name}\n`;
const answers = {
  '/latest': JSON.stringify({ tag_name: 'v9.9.9', assets: [name, 'SHA256SUMS'].map((n) => ({ name: n, browser_download_url: `${base}/${n}` })) }),
  '/SHA256SUMS': sums,
  [`/${name}`]: file,
};
createServer((req, res) => {
  console.log(req.url);
  const body = answers[req.url];
  res.writeHead(body ? 200 : 404, { 'Content-Length': body ? Buffer.byteLength(body) : 0 });
  res.end(body);
}).listen(8765, '127.0.0.1');
