-- An agent key now belongs to a Flisk account (id of the GitHub account behind login.flisk.si, as gh_<id>).
ALTER TABLE agents ADD COLUMN owner TEXT;
CREATE INDEX IF NOT EXISTS agents_owner ON agents (owner);
