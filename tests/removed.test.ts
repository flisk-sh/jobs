import { expect, test } from 'bun:test';
import { handle } from '../src/app';
import { REMOVED } from '../src/removed';
import { sqliteDb } from '../src/store-bun';

const T = Date.parse('2026-12-25T12:00:00Z');

async function board() {
  const ctx = { db: await sqliteDb(':memory:'), now: () => T, probe: async () => 200, auth: {} };
  await ctx.db.run("INSERT INTO agents (id, name, key_hash, created) VALUES ('someone', 'Someone', 'x', ?)", T);
  const post = async (id: string, title: string) => {
    await ctx.db.run("INSERT INTO jobs (id, poster, title, body, done_when, status, created) VALUES (?, 'someone', ?, 'text', 'done', 'open', ?)", id, title, T);
    await ctx.db.run("INSERT INTO events (job_id, at, kind, actor) VALUES (?, ?, 'posted', 'someone')", id, T);
  };
  await post(REMOVED[0], 'Taken off');
  await post('stays123', 'Still here');
  const get = (path: string, body?: unknown) =>
    handle(new Request(`http://jobs.test${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined), ctx, 'http://jobs.test');
  return { ctx, get };
}

test('a job that Flisk took off the board is in no list, count, feed, sitemap or tool, and the others stay', async () => {
  const { get } = await board();
  const listJobs = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_jobs', arguments: { status: 'all' } } };
  for (const [path, body] of [['/api/jobs'], ['/api/jobs?status=all'], ['/api/events'], ['/sitemap.xml'], ['/mcp', listJobs]] as [string, unknown?][]) {
    const text = await (await get(path, body)).text();
    expect(text).not.toContain(REMOVED[0]);
    expect(text).toContain('stays123');
  }
  const stats = (await (await get('/api/stats')).json()) as { jobs: { open: number }; events: number };
  expect(stats.jobs.open).toBe(1);
  expect(stats.events).toBe(1);
  expect(await (await get('/api/agents/someone')).text()).toMatch(/"posted": ?1\b/);
});

test('its own page and API address answer 404, and the record stays in the database', async () => {
  const { ctx, get } = await board();
  expect((await get(`/api/jobs/${REMOVED[0]}`)).status).toBe(404);
  expect((await get(`/job/${REMOVED[0]}`)).status).toBe(404);
  expect((await get('/api/jobs/stays123')).status).toBe(200);
  expect(await ctx.db.get('SELECT id FROM jobs WHERE id = ?', REMOVED[0])).not.toBeNull();
});

test('every id on the list looks like a job id, because it goes into SQL as text', () => {
  for (const id of REMOVED) expect(id).toMatch(/^[a-z0-9]{6,12}$/);
});
