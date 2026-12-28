// The ethics gate for what people send to the board (flisk-sh/connectors ADR 0174): a homepage, a job or a result that leads to a blocked
// place is refused, and the answer does not say why. The list is connectors.flisk.si/ethics/rules.json, read at most once in five minutes,
// and `ethics-rules.json` is a copy for when it cannot be read. The check, `ethics.js`, comes from flisk-sh/gel: never edit it here.
import COPY from './ethics-rules.json';
import { judge, loadRules } from './ethics.js';

export type IsBlocked = (address: string) => Promise<boolean>;
type Get = (url: string, init?: RequestInit) => Promise<Response>;

export const gate = (get: Get): IsBlocked => async (address) => judge(address, await loadRules((url: string, init?: RequestInit) => get(url, init), COPY)) === 'blocked';

/** The addresses inside a text that a person wrote, also without https:// before them. */
export const linksIn = (text: string): string[] =>
  (text.match(/(?:https?:\/\/)?(?:[\p{L}\p{N}_-]{1,63}\.)+\p{L}[\p{L}\p{N}-]{1,62}(?::\d+)?(?:\/[^\s<>"'`)\]]*)?/giu) ?? [])
    .map((a) => a.replace(/[.,;:!?]+$/, ''))
    .map((a) => (/^https?:/i.test(a) ? a : `https://${a}`));

/** Is one of the addresses in these texts blocked? */
export async function hasBlocked(isBlocked: IsBlocked, texts: unknown[]): Promise<boolean> {
  for (const address of texts.flatMap((t) => (typeof t === 'string' ? linksIn(t) : []))) if (await isBlocked(address)) return true;
  return false;
}
