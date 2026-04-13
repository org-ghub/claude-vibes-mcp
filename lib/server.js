import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { newVibe, listVibes, resumeVibe, formatVibe } from './tools.js';

const TOOLS = [
  {
    name: 'new_vibe',
    description: 'Start tracking a new vibe (topic). Exports the previous vibe transcript if one is active.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'The vibe/topic name (e.g. "bug-fix-auth", "feature-dashboard")' }
      },
      required: ['name']
    }
  },
  {
    name: 'list_vibes',
    description: 'List all vibes sorted by last modified date (newest first), top 15, with session count.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'resume_vibe',
    description: 'Resume a previous vibe — reads all session transcripts and returns a summary.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'The vibe name to resume' }
      },
      required: ['name']
    }
  },
  {
    name: 'format_vibe',
    description: 'Generate a single markdown summary document of all sessions for a vibe.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'The vibe name to format' }
      },
      required: ['name']
    }
  }
];

export async function start() {
  const server = new Server(
    { name: 'claude-vibes-mcp', version: '1.0.0' },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    try {
      let result;
      switch (name) {
        case 'new_vibe':    result = newVibe(args.name);    break;
        case 'list_vibes':  result = listVibes();           break;
        case 'resume_vibe': result = resumeVibe(args.name); break;
        case 'format_vibe': result = formatVibe(args.name); break;
        default: throw new Error(`Unknown tool: ${name}`);
      }
      return { content: [{ type: 'text', text: result }] };
    } catch (err) {
      return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
    }
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
