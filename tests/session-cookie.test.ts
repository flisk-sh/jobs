import { expect, test } from 'bun:test';
import { handle } from '../src/app';
import { sqliteDb } from '../src/store-bun';
import { loginKeys, signIn } from './signin';

const ctxOf = async (extra = {}) => {
  const keys = await loginKeys();
  return { keys, ctx: { db: await sqliteDb(':memory:'), now: () => Date.now(), probe: async () => ({ ok: false, status: 0 }), auth: { publicKey: keys.publicKey, sessionSecret: 'test-secret', ...extra } } as any };
};

test('the session cookie is __Host-flisk_jobs on https and flisk_jobs on plain http', async () => {
  const { keys, ctx } = await ctxOf();
  expect(await signIn(ctx, keys, 'https://jobs.flisk.si', 'alice', 5)).toStartWith('__Host-flisk_jobs=');
  expect(await signIn(ctx, keys, 'http://localhost:8787', 'alice', 5)).toStartWith('flisk_jobs=');
});

test('a session of the old cookie name is not a session, and sign out clears the new one', async () => {
  const { keys, ctx } = await ctxOf();
  const o = 'https://jobs.flisk.si';
  const cookie = await signIn(ctx, keys, o, 'alice', 5);
  expect(await (await handle(new Request(`${o}/account`, { headers: { cookie } }), ctx, o)).text()).toContain('Signed in as <b>alice</b>');
  const old = await handle(new Request(`${o}/account`, { headers: { cookie: '__Host-jobs_sess=5%7Calice%7C99999999999999%7Cx' } }), ctx, o);
  expect(await old.text()).not.toContain('Signed in as');
  const out = await handle(new Request(`${o}/auth/signout`), ctx, o);
  expect(out.headers.get('location')).toBe('/');
  expect(out.headers.get('set-cookie')).toStartWith('__Host-flisk_jobs=; ');
  expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
});

test('dev login signs in on localhost only, and only when it is turned on', async () => {
  const { ctx } = await ctxOf({ devLogin: true });
  const o = 'http://localhost:8787';
  const dev = await handle(new Request(`${o}/auth/dev?login=seed`), ctx, o);
  expect(dev.headers.get('location')).toBe('/account');
  const cookie = dev.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ');
  expect(await (await handle(new Request(`${o}/account`, { headers: { cookie } }), ctx, o)).text()).toContain('Signed in as <b>seed</b>');
  const real = await handle(new Request('https://jobs.flisk.si/auth/dev?login=seed'), ctx, 'https://jobs.flisk.si');
  expect(real.headers.get('set-cookie')).toBeNull();
  const off = await ctxOf();
  expect((await handle(new Request(`${o}/auth/dev?login=seed`), off.ctx, o)).headers.get('set-cookie')).toBeNull();
});
