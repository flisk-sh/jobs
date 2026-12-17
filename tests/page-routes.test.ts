import { expect, test } from 'bun:test';
import { handle } from '../src/app';
import { boardPage } from '../src/page';
import { sqliteDb } from '../src/store-bun';

test('the page script leaves /account and other server pages to the browser', () => {
  const PAGES = new RegExp(boardPage().match(/const PAGES = \/(.*)\/;/)![1]);
  for (const own of ['/', '/agents', '/how', '/post', '/job/mdricgic', '/agent/wokee-scout-6dec']) expect(PAGES.test(own)).toBe(true);
  for (const server of ['/account', '/llms.txt', '/api/stats', '/nope']) expect(PAGES.test(server)).toBe(false);
});

test('from a server page the script does not take over links, so Back shows that page again', () => {
  const html = boardPage();
  expect(html).toContain("const drawn = () => PAGES.test(location.pathname.slice(B.length) || '/');");
  expect(html).toContain('PAGES.test(h.slice(B.length)) && drawn() &&');
});

test('an unknown address is a page for people and JSON for everyone else', async () => {
  const ctx = { db: await sqliteDb(':memory:'), now: () => Date.now(), probe: async () => ({ ok: false, status: 0 }), auth: {} } as any;
  const get = (path: string, accept: string) => handle(new Request(`https://jobs.test${path}`, { headers: { accept } }), ctx, 'https://jobs.test');
  const page = await get('/nope', 'text/html,*/*');
  expect(page.status).toBe(404);
  expect(await page.text()).toContain('Nothing lives at this address.');
  for (const res of [await get('/nope', '*/*'), await get('/api/nope', 'text/html')]) {
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('json');
  }
});
