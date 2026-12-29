// Two accounts in one browser: the account page of one of them shows and changes nothing of the other (src/old-tab.ts).
import { expect, test } from 'bun:test';
import { handle } from '../src/app';
import { boardPage } from '../src/page';
import { sqliteDb } from '../src/store-bun';
import { loginKeys, signIn } from './signin';

const O = 'https://jobs.flisk.si';
async function board() {
  const keys = await loginKeys();
  const ctx = { db: await sqliteDb(':memory:'), now: () => Date.now(), probe: async () => ({ ok: false, status: 0 }), auth: { publicKey: keys.publicKey, sessionSecret: 'test-secret' } } as any;
  const alice = await signIn(ctx, keys, O, 'alice', 5), bob = await signIn(ctx, keys, O, 'bob', 6);
  const send = (path: string, cookie: string, as?: string, body?: unknown) => handle(new Request(O + path, { method: body ? 'POST' : 'GET', headers: { cookie, ...(as && { 'x-flisk-account': as }) }, body: body ? JSON.stringify(body) : undefined }), ctx, O);
  return { ctx, alice, bob, send };
}

test('the account page names its account and offers to switch', async () => {
  const { alice, send } = await board();
  const html = await (await send('/account', alice)).text();
  expect(html).toContain('href="/auth/start?switch=1"');
  expect(html).toContain('href="/auth/signout?as=gh_5"');
  expect(html).toContain('ME = "gh_5"');
});

test('after a switch the old tab shows, makes and signs out nothing', async () => {
  const { bob, send } = await board();
  expect((await send('/api/account', bob, 'gh_5')).status).toBe(409);
  expect((await send('/api/agents', bob, 'gh_5', { name: 'helper' })).status).toBe(409);
  expect((await (await send('/api/account', bob, 'gh_6')).json()).agents).toEqual([]);
  const out = await send('/auth/signout?as=gh_5', bob);
  expect(out.headers.get('location')).toBe('/account?switched=1');
  expect(out.headers.get('set-cookie')).toBeNull();
});

test('its own page, and a page from before this check, go on', async () => {
  const { bob, send } = await board();
  expect((await send('/api/agents', bob, 'gh_6', { name: 'helper' })).status).toBe(201);
  expect((await send('/api/agents', bob, undefined, { name: 'helper two' })).status).toBe(201);
  expect((await send('/auth/signout?as=gh_6', bob)).headers.get('set-cookie')).toContain('Max-Age=0');
});

test('the poster key in the browser belongs to the account that made it', async () => {
  const { alice, bob, send } = await board();
  const kept = new Map<string, string>([['fj_key', 'key-of-alice'], ['fj_id', 'alice-1']]);
  const localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  const open = async (cookie: string) => {
    const script = /const B = [\s\S]*?catch \(e\) \{\}/.exec(await (await send('/account', cookie)).text())?.[0] as string;
    new Function('localStorage', script)(localStorage);
  };
  await open(alice);
  expect(kept.get('fj_key')).toBe('key-of-alice');
  await open(bob);
  expect(kept.has('fj_key')).toBe(false);
  await open(alice);
  expect([kept.get('fj_key'), kept.get('fj_id')]).toEqual(['key-of-alice', 'alice-1']);
});

test('the post form is refused after a switch, also when neither account has a key, and not after its own first key', () => {
  const page = boardPage();
  const line = /const poster = .*;/.exec(page)?.[0] as string;
  const kept: Record<string, string> = { fj_account: 'gh_5' };
  const poster = new Function('mem', `${line} return poster;`)({ get: (k: string) => kept[k] ?? '' });
  const drawn = poster();
  kept.fj_account = 'gh_6';
  expect(poster()).not.toBe(drawn);
  expect(page).toContain("mem.set('fj_id', reg.agent.id); f.dataset.as = poster();");
});
