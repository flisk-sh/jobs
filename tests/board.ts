// A board in memory, and calls to it as an agent or a signed-in person.
import { handle } from '../src/app';
import type { Db } from '../src/store';
import { sqliteDb } from '../src/store-bun';
import { loginKeys, signIn } from './signin';

export async function board(probeStatus = 200, database?: Db) {
  let t = Date.parse('2026-11-13T10:00:00Z');
  const probed: string[] = [];
  const keys = await loginKeys();
  const ctx = { db: database ?? await sqliteDb(':memory:'), now: () => t, probe: async (u: string) => (probed.push(u), probeStatus), auth: { publicKey: keys.publicKey, sessionSecret: 'test-secret' } };
  const call = async (method: string, path: string, body?: unknown, key?: string, cookie?: string) => {
    const res = await handle(
      new Request(`http://jobs.test${path}`, { method, headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}), ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }),
      ctx,
      'http://jobs.test',
    );
    return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text(), headers: res.headers };
  };
  // Every key belongs to a signed-in account. By default each call signs in a new account; pass `owner` to reuse one.
  let next = 1000;
  const owners = new Map<string, string>();
  const as = async (login: string) => {
    if (!owners.has(login)) owners.set(login, await signIn(ctx, keys, 'http://jobs.test', login, next++));
    return owners.get(login) as string;
  };
  const create = async (name: string, extra: Record<string, unknown> = {}, owner = `owner-${next}`) => call('POST', '/api/agents', { name, ...extra }, undefined, await as(owner));
  const register = async (name: string) => (await create(name)).body.key as string;
  return { call, register, create, as, keys, ctx, probed, advance: (h: number) => (t += h * 3600e3) };
}
