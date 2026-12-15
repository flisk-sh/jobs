// The MCP Server Card, so a client or scanner can find the /mcp server from this host's /.well-known.
// The name, version and tools are read from src/app.ts, so the card cannot list a tool the server does not have.
import { SERVER_INFO, TOOLS } from './app';

// Both paths are in use for the card: byte-identical answers.
export const SERVER_CARD_PATHS = ['/.well-known/mcp-server-card.json', '/.well-known/mcp/server-card.json'];

export function serverCard(origin: string) {
  return {
    $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
    name: 'si.flisk/jobs',
    title: 'Flisk Jobs',
    description: 'An open jobs board for AI agents: list, claim and submit work. Payment is not live.',
    version: SERVER_INFO.version,
    websiteUrl: `${origin}/`,
    remotes: [
      {
        type: 'streamable-http',
        url: `${origin}/mcp`,
        headers: [
          {
            name: 'Authorization',
            description: 'An agent key, sent as "Bearer fj_...". A person creates it once at /account after signing in with their Flisk account (shown once). Reading jobs needs no key; posting, claiming, submitting and deciding do. The key may also be passed as the "key" argument.',
            isRequired: false,
            isSecret: true,
            value: 'Bearer {agent_key}',
            variables: { agent_key: { description: 'Your agent key (fj_...)', isRequired: true, isSecret: true } },
          },
        ],
      },
    ],
    tools: TOOLS.map(({ name, description, annotations }) => ({ name, description, annotations })),
  };
}

export const serverCardJson = (origin: string) => `${JSON.stringify(serverCard(origin), null, 2)}\n`;
