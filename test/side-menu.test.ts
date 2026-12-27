import { expect, test } from 'bun:test';
import { accountPage } from '../src/account.ts';

test('only the signed-in account page asks for the Flisk side menu', () => {
  expect(accountPage('', { id: '1', login: 'sample-user' } as never, true, false)).toContain('window.fliskMenu=');
  expect(accountPage('', null, true, false)).not.toContain('window.fliskMenu');
});
