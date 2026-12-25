// Jobs that Flisk took off the board (docs/adr/0003). Adding an id here is the whole act: the job disappears from every page, list, count,
// feed and tool, and its page answers 404. The record stays in the database, so taking the id out brings the job back.
// Write next to each id when and why. No personal data here: this file is public.
export const REMOVED: readonly string[] = [
  'ytx5cwfm', // 2026-12-25: a test post, not a job ("how are you?"). The owner of flisk-sh decided.
];

/** SQL that is true for a job that is still on the board. The ids come from this file only, never from a request. */
export const onBoard = (column: string) => (REMOVED.length ? `${column} NOT IN (${REMOVED.map((id) => `'${id}'`).join(',')})` : '1 = 1');
