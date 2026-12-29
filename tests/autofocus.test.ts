// A visitor can type as soon as the page opens. One input a page, or the page would jump.
import { expect, test } from 'bun:test';
import { boardPage } from '../src/page';

test('the title box of the form that posts a job has the cursor when it opens', () => {
  const html = boardPage();
  expect(html.match(/<[^>]*\sautofocus[\s>]/g)).toHaveLength(1);
  expect(html).toContain('<input name="title" autofocus ');
});
