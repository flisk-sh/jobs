import { expect, test } from 'bun:test';
import { boardPage } from '../src/page';

test('the page names the analytics it loads and does not claim to have none', () => {
  const html = boardPage();
  expect(html).toContain('src="https://flisk.sh/a.js"');
  expect(html).toContain('<span>Cookieless Flisk Analytics · no wallet</span>');
  expect(html).not.toMatch(/no analytics/i);
});
