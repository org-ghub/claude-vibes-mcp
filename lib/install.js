import { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, chmodSync } from 'fs';
import { join, dirname } from 'path';
import { homedir } from 'os';
import { fileURLToPath } from 'url';

const HOME = homedir();
const CLAUDE_DIR = join(HOME, '.claude');
const EXPORTS_DIR = join(HOME, 'claude-exports');
const VIBES_DIR = join(HOME, 'claude-vibes');
const SETTINGS_PATH = join(CLAUDE_DIR, 'settings.json');
const CLAUDE_MD_PATH = join(CLAUDE_DIR, 'CLAUDE.md');
const PKG_SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts');

const PRECOMPACT_COMMAND =
  'input=$(cat); transcript=$(echo "$input" | jq -r \'.transcript_path\'); cwd=$(echo "$input" | jq -r \'.cwd\'); dirname=$(basename "$cwd"); sid=$PPID; label=\'\'; if [ -f ~/claude-vibes/$sid ]; then label=$(cat ~/claude-vibes/$sid | tr \' \' \'-\'); fi; startline=1; if [ -f ~/claude-vibes/${sid}.line ]; then startline=$(cat ~/claude-vibes/${sid}.line); fi; ts=$(date +%Y%m%d_%H%M%S); if [ -n "$label" ]; then mkdir -p ~/claude-exports/"$label" && outfile=~/claude-exports/"$label"/${dirname}-precompact-${ts}.jsonl; else mkdir -p ~/claude-exports && outfile=~/claude-exports/${dirname}-precompact-${ts}.jsonl; fi; tail -n +$startline "$transcript" > "$outfile"; ~/claude-exports/extract-attachments.sh "$outfile"; wc -l < "$transcript" | tr -d \' \' > ~/claude-vibes/${sid}.line';

const SESSION_END_COMMAND =
  'input=$(cat); transcript=$(echo "$input" | jq -r \'.transcript_path\'); cwd=$(echo "$input" | jq -r \'.cwd\'); dirname=$(basename "$cwd"); sid=$PPID; label=\'\'; if [ -f ~/claude-vibes/$sid ]; then label=$(cat ~/claude-vibes/$sid | tr \' \' \'-\'); fi; startline=1; if [ -f ~/claude-vibes/${sid}.line ]; then startline=$(cat ~/claude-vibes/${sid}.line); fi; ts=$(date +%Y%m%d_%H%M%S); if [ -n "$label" ]; then mkdir -p ~/claude-exports/"$label" && outfile=~/claude-exports/"$label"/${dirname}-session-${ts}.jsonl; else mkdir -p ~/claude-exports && outfile=~/claude-exports/${dirname}-session-${ts}.jsonl; fi; tail -n +$startline "$transcript" > "$outfile"; ~/claude-exports/extract-attachments.sh "$outfile"; rm -f ~/claude-vibes/$sid ~/claude-vibes/${sid}.line';

const CLAUDE_MD_BLOCK = `
## Claude Vibes (claude-vibes-mcp)

- When I say "new vibe [name]", call the \`new_vibe\` MCP tool with the given name.
- When I say "list vibes", call the \`list_vibes\` MCP tool and display the result as a markdown table (top 15, sorted by last modified desc, with session count).
- When I say "resume vibe [name]", call the \`resume_vibe\` MCP tool with the given name, then summarize the session history and say you are ready to continue.
- When I say "format vibe [name]", call the \`format_vibe\` MCP tool with the given name.
`;

export function run() {
  console.log('Installing claude-vibes-mcp...\n');

  // 1. Create directories
  mkdirSync(VIBES_DIR, { recursive: true });
  mkdirSync(EXPORTS_DIR, { recursive: true });
  mkdirSync(CLAUDE_DIR, { recursive: true });
  console.log('✓ Directories created: ~/claude-vibes, ~/claude-exports');

  // 2. Copy shell scripts
  for (const script of ['extract-attachments.sh', 'format-transcript.sh', 'format-vibe.sh']) {
    const dest = join(EXPORTS_DIR, script);
    copyFileSync(join(PKG_SCRIPTS, script), dest);
    chmodSync(dest, 0o755);
  }
  console.log('✓ Scripts copied to ~/claude-exports/');

  // 3. Patch settings.json
  patchSettings();

  // 4. Patch CLAUDE.md
  patchClaudeMd();

  console.log('\nInstallation complete.');
  console.log('\nRestart Claude Code to activate. Then try: new vibe my-topic');
}

function patchSettings() {
  let settings = {};
  if (existsSync(SETTINGS_PATH)) {
    try { settings = JSON.parse(readFileSync(SETTINGS_PATH, 'utf8')); } catch (_) {}
  }

  // Add hooks if not already present
  if (!settings.hooks) settings.hooks = {};

  if (!hookAlreadyPresent(settings.hooks.PreCompact)) {
    settings.hooks.PreCompact = [{ hooks: [{ type: 'command', command: PRECOMPACT_COMMAND }] }];
    console.log('✓ Added PreCompact hook to settings.json');
  } else {
    console.log('  PreCompact hook already present, skipping');
  }

  if (!hookAlreadyPresent(settings.hooks.SessionEnd)) {
    settings.hooks.SessionEnd = [{ hooks: [{ type: 'command', command: SESSION_END_COMMAND }] }];
    console.log('✓ Added SessionEnd hook to settings.json');
  } else {
    console.log('  SessionEnd hook already present, skipping');
  }

  // Add mcpServers entry if not present
  if (!settings.mcpServers) settings.mcpServers = {};
  if (!settings.mcpServers.vibes) {
    settings.mcpServers.vibes = { command: 'npx', args: ['claude-vibes-mcp'] };
    console.log('✓ Added mcpServers.vibes to settings.json');
  } else {
    console.log('  mcpServers.vibes already present, skipping');
  }

  writeFileSync(SETTINGS_PATH, JSON.stringify(settings, null, 2) + '\n');
}

function patchClaudeMd() {
  let content = existsSync(CLAUDE_MD_PATH) ? readFileSync(CLAUDE_MD_PATH, 'utf8') : '';
  if (content.includes('claude-vibes-mcp')) {
    console.log('  CLAUDE.md vibe instructions already present, skipping');
    return;
  }
  writeFileSync(CLAUDE_MD_PATH, content + CLAUDE_MD_BLOCK);
  console.log('✓ Appended vibe instructions to ~/.claude/CLAUDE.md');
}

function hookAlreadyPresent(hookArray) {
  if (!Array.isArray(hookArray)) return false;
  return hookArray.some(group =>
    Array.isArray(group.hooks) &&
    group.hooks.some(h => typeof h.command === 'string' && h.command.includes('claude-vibes'))
  );
}
