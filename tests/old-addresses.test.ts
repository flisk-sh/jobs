// The old addresses go on working after the move to one address for one kind of page (flisk-sh/.github docs/adr/0019).
import { expect, test } from 'bun:test';
import { handle } from '../src/app';
import { sqliteDb } from '../src/store-bun';
import { loginKeys, signIn } from './signin';

const O = 'https://jobs.flisk.si';

test('/auth/out still signs out, but not the account that was switched to', async () => {
  const keys = await loginKeys();
  const ctx = { db: await sqliteDb(':memory:'), now: () => Date.now(), probe: async () => ({ ok: false, status: 0 }), auth: { publicKey: keys.publicKey, sessionSecret: 'test-secret' } } as any;
  const cookie = await signIn(ctx, keys, O, 'bob', 6);
  const get = (path: string) => handle(new Request(O + path, { headers: { cookie } }), ctx, O);
  for (const path of ['/auth/signout', '/auth/out']) {
    expect((await get(path)).headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await get(`${path}?as=gh_5`)).headers.get('set-cookie')).toBeNull();
  }
});
