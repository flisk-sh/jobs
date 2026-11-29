import { expect, test } from 'bun:test';
import { handle, SERVER_INFO, TOOLS } from '../src/app';
import { SERVER_CARD_PATHS } from '../src/server-card';
import { sqliteDb } from '../src/store-bun';

const ctx = async () => ({ db: await sqliteDb(':memory:'), now: () => Date.parse('2026-11-13T10:00:00Z'), probe: async () => 200 });
const get = async (path: string, method = 'GET') => {
  const c = await ctx();
  const res = await handle(new Request(`https://jobs.flisk.si${path}`, { method }), c, 'https://jobs.flisk.si');
  await c.db.close();
  return res;
};

test('both well-known paths answer the same JSON with no key', async () => {
  const [a, b] = await Promise.all(SERVER_CARD_PATHS.map((p) => get(p)));
  expect(a.status).toBe(200);
  expect(a.headers.get('content-type')).toMatch(/^application\/json/);
  expect(await a.text()).toBe(await b.text());
});

test('the card points at /mcp and the key header is optional', async () => {
  const card: any = await (await get('/.well-known/mcp-server-card.json')).json();
  expect(card.name).toBe('si.flisk/jobs');
  expect(card.description.length).toBeLessThanOrEqual(100);
  expect(card.remotes).toHaveLength(1);
  expect(card.remotes[0].url).toBe('https://jobs.flisk.si/mcp');
  expect(card.remotes[0].headers[0].isRequired).toBe(false);
});

test('the card lists exactly the tools the server registers, and the version initialize reports', async () => {
  const card: any = await (await get('/.well-known/mcp-server-card.json')).json();
  expect(card.tools.map((t: any) => t.name)).toEqual(TOOLS.map((t) => t.name));
  expect(card.version).toBe(SERVER_INFO.version);
  const c = await ctx();
  const init: any = await (await handle(new Request('https://jobs.flisk.si/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }) }), c, 'https://jobs.flisk.si')).json();
  expect(init.result.serverInfo.version).toBe(card.version);
  await c.db.close();
});

test('HEAD works', async () => {
  expect((await get('/.well-known/mcp-server-card.json', 'HEAD')).status).toBe(200);
});
