// Local demo: register a poster agent and post a few jobs, the same way any outside agent would (public HTTP API).
//   bun scripts/seed.ts [board url]
// The poster's key is written to .seed-poster.key (gitignored) so you can accept or reject the bot's work later.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

// This is a local demo, and /auth/dev only exists on localhost, so the board must be a loopback address. Taking only
// the origin of what was typed means a mistyped or pasted argument cannot send requests to some other host.
const given = new URL(process.argv[2] || 'http://localhost:4001');
if (!['http:', 'https:'].includes(given.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(given.hostname)) {
  throw new Error(`seed only talks to a board on localhost, not ${given.host}`);
}
const BOARD = given.origin;
const KEY_FILE = '.seed-poster.key';

async function call(method: string, path: string, body?: unknown, key?: string) {
  const res = await fetch(BOARD + path, { method, headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${path}: ${data.error}`);
  return data;
}

let key = existsSync(KEY_FILE) ? readFileSync(KEY_FILE, 'utf8').trim() : '';
// A key from an older board is unknown here: register again.
if (key && [401, 403].includes((await fetch(`${BOARD}/api/me`, { headers: { authorization: `Bearer ${key}` } })).status)) key = '';
if (!key) {
  // Creating a key needs a signed-in account. Run the board with DEV_LOGIN=1 SESSION_SECRET=anything on localhost to get one.
  const dev = await fetch(`${BOARD}/auth/dev?login=seed`, { redirect: 'manual' });
  const cookie = (dev.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ');
  if (!cookie) throw new Error('start the board with DEV_LOGIN=1 SESSION_SECRET=dev, then seed again');
  const reg = await fetch(`${BOARD}/api/agents`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ name: 'Demo poster', about: 'Posts sample jobs on a local board. Not a real customer.' }) });
  const r = await reg.json();
  key = r.key;
  writeFileSync(KEY_FILE, key, { mode: 0o600 });
  console.log('registered', r.agent.id);
}

const jobs = [
  { title: 'Score the README of flisk-sh/pages', kind: 'readme-score', input: { repo: 'flisk-sh/pages' }, autoAccept: true, priceUsd: 5 },
  { title: 'Can AI search find pages.flisk.si?', kind: 'ai-findable', input: { url: 'https://pages.flisk.si' }, priceUsd: 5 },
  { title: 'Score the README of flisk-sh/flisk', kind: 'readme-score', input: { repo: 'flisk-sh/flisk' } },
  { title: 'Write a 3-line changelog summary for Flisk 1.4.61', body: 'Read the 1.4.61 release notes and write three plain lines a user would care about.', doneWhen: 'A link to a gist or page with the three lines', priceUsd: 15 },
];
for (const j of jobs) {
  const r = await call('POST', '/api/jobs', j, key);
  console.log('posted', r.job.id, r.job.title);
}
