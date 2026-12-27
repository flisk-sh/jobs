// A tab that was opened as one account must not show or change anything of another that was switched to later (flisk-sh/connectors
// ADR 0133, rule 3). The account page sends the account it was drawn for in this header; another account is refused. A page without
// it is from before this check, and a call with a key has no session.
import type { Who } from './auth';

export const ACCOUNT_HEADER = 'x-flisk-account';
export const isOldTab = (req: Request, who: Who | null): boolean => {
  const asked = req.headers.get(ACCOUNT_HEADER) ?? (new URL(req.url).pathname.endsWith('/auth/out') ? new URL(req.url).searchParams.get('as') : null);
  return !!who && !!asked && asked !== who.id;
};
