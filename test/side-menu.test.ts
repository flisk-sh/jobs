import { expect, test } from 'bun:test';
import { accountPage } from '../src/account.ts';

test('only the signed-in account page asks for the Flisk side menu, and it can sign the person out', () => {
  const page = accountPage('/b', { id: '1', login: 'sample-user' } as never, true, false);
  const menu = JSON.parse(page.match(/window\.fliskMenu=(\{.*?\})<\/script>/)![1]);
  expect(menu.rows.map((r: { href: string }) => r.href)).toEqual(['/b/account', '/b/', '/b/agents', '/b/post']);
  expect(menu.account).toEqual({ name: 'sample-user', switchTo: '/b/auth/start?switch=1', signOut: '/b/auth/signout?as=1' });
  expect(accountPage('', null, true, false)).not.toContain('window.fliskMenu');
});
