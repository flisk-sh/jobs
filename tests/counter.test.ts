import { Database } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';
import { CallCounter } from '../src/counter';
import { tables } from '../src/store';
import worker from '../src/worker';

const db = new Database(':memory:');
const counter = new CallCounter({ storage: { sql: { exec: (query: string, ...bindings: any[]) => db.query(query).all(...bindings) } } });
let broken = false;
const COUNTER = {
  idFromName: (name: string) => name,
  get: () => ({
    fetch: async (url: string, init?: RequestInit) => {
      if (broken) throw new Error('counter down');
      return counter.fetch(new Request(url, init));
    },
  }),
};
// The board's own record, in memory, behind the D1 interface the Worker expects.
const board = new Database(':memory:');
for (const s of tables({ time: 'INTEGER', serial: 'INTEGER PRIMARY KEY AUTOINCREMENT', real: 'REAL' })) board.exec(s);
const DB = {
  prepare: (sql: string) => ({
    bind: (...a: any[]) => ({
      first: async () => (board.query(sql).get(...a) as any) ?? null,
      all: async () => ({ results: board.query(sql).all(...a) as any[] }),
      run: async () => ({ meta: { changes: board.query(sql).run(...a).changes } }),
    }),
  }),
};

// One request, after everything it left for later has finished.
async function send(path: string, body?: unknown, headers: Record<string, string> = {}) {
  const later: Promise<unknown>[] = [];
  const response = await worker.fetch(
    new Request(`https://jobs.flisk.si${path}`, body ? { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } } : { headers }),
    { DB, COUNTER } as any,
    { waitUntil: (p: Promise<unknown>) => void later.push(p) },
  );
  await Promise.all(later);
  return response;
}
const made = async () => ((await (await send('/api/count')).json()) as { made: number }).made;
const call = (name: string) => ({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: {} } });

describe('tool call count', () => {
  test("counts calls of known tools only, and not GEL's own requests", async () => {
    expect(await made()).toBe(0);
    await send('/mcp', { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    await send('/mcp', { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    await send('/mcp', call('no_such_tool'));
    await send('/mcp', call('list_jobs'), { 'user-agent': 'gel-mcp-probe/1.0' });
    expect(await made()).toBe(0);
    await send('/mcp', call('list_jobs'));
    expect(await made()).toBe(1);
  });

  test('stores a tool name and a number, nothing from the call', () => {
    expect(db.query('SELECT * FROM calls').all()).toEqual([{ tool: 'list_jobs', n: 1 }]);
  });

  test('answers the tool call when the counter fails, and does not report zero', async () => {
    broken = true;
    const error = console.error;
    console.error = () => {};
    try {
      const response = await send('/mcp', call('list_jobs'));
      expect(response.status).toBe(200);
      expect(((await response.json()) as any).result.content[0].type).toBe('text');
      expect((await send('/api/count')).status).toBe(503);
    } finally {
      console.error = error;
      broken = false;
    }
  });
});
