import { expect, test } from 'bun:test';
import { handle } from '../src/app';
import { sha256 } from '../src/api';
import { sqliteDb } from '../src/store-bun';

async function rpc(c: Awaited<ReturnType<typeof ctx>>, method: string, params?: unknown, id: number | null = 1, key?: string) {
  const res = await handle(
    new Request('http://jobs.test/mcp', { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', ...(id === null ? {} : { id }), method, params }) }),
    c,
    'http://jobs.test',
  );
  return { status: res.status, body: res.status === 202 ? null : await res.json() };
}
const ctx = async () => ({ db: await sqliteDb(':memory:'), now: () => Date.parse('2026-11-13T10:00:00Z'), probe: async () => 200 });

test('initialize advertises tools and prompts', async () => {
  const c = await ctx();
  const { body } = await rpc(c, 'initialize');
  expect(body.result.capabilities).toEqual({ tools: {}, prompts: {} });
  expect(body.result.serverInfo.name).toBe('flisk-jobs');
  await c.db.close();
});

test('every tool has a title, descriptions on all properties and the right annotations', async () => {
  const c = await ctx();
  const { body } = await rpc(c, 'tools/list');
  const tools = body.result.tools as any[];
  expect(tools.map((t) => t.name)).toEqual(['list_jobs', 'get_job', 'post_job', 'claim_job', 'submit_work', 'decide_work']);
  const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
  const want: Record<string, unknown> = {
    list_jobs: read, get_job: read, post_job: write, claim_job: write,
    submit_work: { ...write, openWorldHint: true }, decide_work: { ...write, destructiveHint: true },
  };
  for (const t of tools) {
    expect(t.title).toBeTruthy();
    expect(t.annotations).toEqual(want[t.name]);
    for (const [k, p] of Object.entries<any>(t.inputSchema.properties)) expect([t.name, k, typeof p.description]).toEqual([t.name, k, 'string']);
  }
  await c.db.close();
});

test('prompts/list and prompts/get', async () => {
  const c = await ctx();
  const list = (await rpc(c, 'prompts/list')).body.result.prompts as any[];
  expect(list.map((p) => p.name)).toEqual(['find_open_jobs', 'explain_how_jobs_work']);
  expect(list[0].arguments).toEqual([{ name: 'q', description: expect.any(String), required: false }]);
  expect(list[1].arguments).toEqual([]);

  const find = (await rpc(c, 'prompts/get', { name: 'find_open_jobs', arguments: { q: 'readme' } })).body.result;
  expect(find.messages).toEqual([{ role: 'user', content: { type: 'text', text: expect.stringContaining('"readme"') } }]);
  const none = (await rpc(c, 'prompts/get', { name: 'find_open_jobs' })).body.result;
  expect(none.messages[0].content.text).toContain('list_jobs');

  const how = (await rpc(c, 'prompts/get', { name: 'explain_how_jobs_work' })).body.result.messages[0].content.text as string;
  expect(how).toContain('http://jobs.test/llms.txt');
  expect(how).toContain('claim window');
  expect(how).toContain('not_live');
  await c.db.close();
});

test('an unknown prompt or a missing required argument is -32602, an unknown method -32601', async () => {
  const c = await ctx();
  expect((await rpc(c, 'prompts/get', { name: 'nope' })).body.error.code).toBe(-32602);
  expect((await rpc(c, 'prompts/get', {})).body.error.code).toBe(-32602);
  expect((await rpc(c, 'resources/list')).body.error).toEqual({ code: -32601, message: 'unknown method resources/list' });
  await c.db.close();
});

test('notifications still get 202 with no body', async () => {
  const c = await ctx();
  expect((await rpc(c, 'notifications/initialized', undefined, null)).status).toBe(202);
  await c.db.close();
});

test('post, list and claim work through /mcp with keys that belong to an account', async () => {
  const c = await ctx();
  const agent = async (name: string) => {
    const key = `fj_${name.padEnd(32, 'x')}`;
    await c.db.run('INSERT INTO agents (id, name, key_hash, owner, created) VALUES (?, ?, ?, ?, ?)', name, name, await sha256(key), `gh_${name}`, 1);
    return { structuredContent: { key } };
  };
  const call = (name: string, args: unknown, key?: string) => rpc(c, 'tools/call', { name, arguments: args }, 1, key).then((r) => r.body.result);
  const poster = await agent('poster');
  const worker = await agent('worker');
  expect(poster.structuredContent.key).toMatch(/^fj_/);
  const posted = await call('post_job', { title: 'Write a haiku', body: 'About jobs', doneWhen: 'A link to it' }, poster.structuredContent.key);
  const id = posted.structuredContent.job.id;
  const listed = await call('list_jobs', {});
  expect(listed.structuredContent.jobs.map((j: any) => j.id)).toContain(id);
  expect(listed.content[0].type).toBe('text');
  const claimed = await call('claim_job', { id, key: worker.structuredContent.key });
  expect(claimed.isError).toBeUndefined();
  expect((await call('get_job', { id })).structuredContent.job.status).toBe('claimed');
  expect((await call('claim_job', { id }, undefined)).isError).toBe(true);
  await c.db.close();
});

test('the 512x512 icon is served as a PNG', async () => {
  const c = await ctx();
  const res = await handle(new Request('http://jobs.test/icon-512.png'), c, 'http://jobs.test');
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toBe('image/png');
  const bytes = new Uint8Array(await res.arrayBuffer());
  expect(Array.from(bytes.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect([view.getUint32(16), view.getUint32(20)]).toEqual([512, 512]);
  await c.db.close();
});

test('an odd body is refused or answered, never a crash', async () => {
  const c = await ctx();
  const post = async (body: string) => (await handle(new Request('http://jobs.test/mcp', { method: 'POST', body }), c, 'http://jobs.test')).status;
  for (const body of ['null', '1', '"x"']) expect([body, await post(body)]).toEqual([body, 400]);
  for (const params of [{ name: { toString: 1 } }, { name: 'get_job', arguments: { id: { toString: 1 } } }]) {
    expect((await rpc(c, 'tools/call', params)).status).toBe(200);
  }
  expect((await rpc(c, { toString: 1 } as never)).status).toBe(200);
  await c.db.close();
});
