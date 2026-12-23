import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { handle } from '../src/app';
import { sqliteDb } from '../src/store-bun';

// Flisk Sans is the one typeface of every Flisk site (flisk-sh/flisk-themes, docs/adr/0001): one shared stylesheet, no font file in this repo.
const SHEET = '<link rel="stylesheet" href="https://flisk.si/assets/fonts/flisk-sans.css?v=1">';

test('every page kind links the shared stylesheet, names Flisk Sans, and the policy lets it and its fonts in', async () => {
  const ctx = { db: await sqliteDb(':memory:'), now: () => Date.now(), probe: async () => ({ ok: false, status: 0 }), auth: {} } as any;
  for (const path of ['/', '/how', '/nope', '/account']) {
    const res = await handle(new Request(`https://jobs.test${path}`, { headers: { accept: 'text/html' } }), ctx, 'https://jobs.test');
    const html = await res.text();
    expect(html).toContain(SHEET);
    expect(html).toContain('"Flisk Sans"');
    const csp = res.headers.get('content-security-policy') ?? '';
    expect(csp).toMatch(/style-src [^;]*https:\/\/flisk\.si/);
    expect(csp).toMatch(/font-src [^;]*https:\/\/raw\.githubusercontent\.com/);
    // The shared bar still draws its own fonts from flisk.si until it moves to Flisk Sans.
    expect(csp).toMatch(/font-src [^;]*https:\/\/flisk\.si/);
  }
});

test('the privacy page says Flisk Sans loads from GitHub', () => {
  for (const f of ['../PRIVACY.md', '../public/privacy/index.html']) {
    const t = readFileSync(new URL(f, import.meta.url), 'utf8');
    expect(t).toContain('Flisk Sans');
    expect(t).toContain('raw.githubusercontent.com');
    expect(t).toContain('GitHub receives your IP address');
  }
});
