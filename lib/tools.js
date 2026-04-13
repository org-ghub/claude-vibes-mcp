import { execSync } from 'child_process';
import { existsSync, readdirSync, statSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, basename } from 'path';
import { homedir } from 'os';

const HOME = homedir();
const VIBES_DIR = join(HOME, 'claude-vibes');
const EXPORTS_DIR = join(HOME, 'claude-exports');

function ensureDirs() {
  mkdirSync(VIBES_DIR, { recursive: true });
  mkdirSync(EXPORTS_DIR, { recursive: true });
}

function formatTimestamp() {
  const d = new Date();
  return d.getFullYear().toString() +
    (d.getMonth() + 1).toString().padStart(2, '0') +
    d.getDate().toString().padStart(2, '0') + '_' +
    d.getHours().toString().padStart(2, '0') +
    d.getMinutes().toString().padStart(2, '0') +
    d.getSeconds().toString().padStart(2, '0');
}

function findCurrentTranscript() {
  const cwd = process.cwd();
  // Claude Code maps cwd to project dir by replacing / with -
  const projdir = cwd.replace(/\//g, '-');
  const projPath = join(HOME, '.claude', 'projects', projdir);
  if (!existsSync(projPath)) return null;

  const files = readdirSync(projPath)
    .filter(f => f.endsWith('.jsonl'))
    .map(f => ({ path: join(projPath, f), mtime: statSync(join(projPath, f)).mtime }))
    .sort((a, b) => b.mtime - a.mtime);

  return files[0]?.path || null;
}

export function newVibe(name) {
  ensureDirs();
  const sid = process.ppid.toString();
  const vibePath = join(VIBES_DIR, sid);
  const linePath = join(VIBES_DIR, `${sid}.line`);
  let exported = null;

  // Export previous vibe if one is active
  if (existsSync(vibePath)) {
    const prevLabel = readFileSync(vibePath, 'utf8').trim().replace(/\s+/g, '-');
    const transcript = findCurrentTranscript();
    if (transcript) {
      const startLine = existsSync(linePath)
        ? parseInt(readFileSync(linePath, 'utf8').trim(), 10)
        : 1;
      const outDir = join(EXPORTS_DIR, prevLabel);
      mkdirSync(outDir, { recursive: true });
      const dirName = basename(process.cwd());
      const outFile = join(outDir, `${dirName}-vibe-${formatTimestamp()}.jsonl`);
      const lines = readFileSync(transcript, 'utf8').split('\n');
      writeFileSync(outFile, lines.slice(startLine - 1).join('\n'));

      // Extract attachments (best effort)
      const extractScript = join(EXPORTS_DIR, 'extract-attachments.sh');
      if (existsSync(extractScript)) {
        try { execSync(`bash "${extractScript}" "${outFile}"`, { stdio: 'ignore' }); } catch (_) {}
      }
      exported = prevLabel;
    }
  }

  // Set new vibe and save current line count
  writeFileSync(vibePath, name);
  const transcript = findCurrentTranscript();
  if (transcript) {
    const count = readFileSync(transcript, 'utf8').split('\n').length;
    writeFileSync(linePath, count.toString());
  }

  let msg = `Vibe set to "${name}"`;
  if (exported) msg += `\nPrevious vibe "${exported}" exported to ~/claude-exports/${exported}/`;
  return msg;
}

export function listVibes() {
  if (!existsSync(EXPORTS_DIR)) return 'No vibes yet. Start one with: new vibe <name>';

  const entries = readdirSync(EXPORTS_DIR)
    .filter(n => !n.endsWith('.sh') && statSync(join(EXPORTS_DIR, n)).isDirectory())
    .map(n => {
      const dir = join(EXPORTS_DIR, n);
      return {
        name: n,
        mtime: statSync(dir).mtime,
        sessions: readdirSync(dir).filter(f => f.endsWith('.jsonl')).length
      };
    })
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, 15);

  if (!entries.length) return 'No vibes yet. Start one with: new vibe <name>';

  const rows = entries.map(e => {
    const dt = e.mtime.toLocaleString('en-US', {
      month: 'short', day: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: false
    });
    return `| ${e.name.padEnd(32)} | ${dt.padEnd(22)} | ${String(e.sessions).padStart(8)} |`;
  });

  return [
    `| ${'Vibe Name'.padEnd(32)} | ${'Last Modified'.padEnd(22)} | Sessions |`,
    `| ${'-'.repeat(32)} | ${'-'.repeat(22)} | -------- |`,
    ...rows
  ].join('\n');
}

export function resumeVibe(name) {
  const vibeDir = join(EXPORTS_DIR, name);
  if (!existsSync(vibeDir)) {
    return `Vibe "${name}" not found.\n\n${listVibes()}`;
  }

  // Register vibe as active
  ensureDirs();
  const sid = process.ppid.toString();
  writeFileSync(join(VIBES_DIR, sid), name);
  const transcript = findCurrentTranscript();
  if (transcript) {
    const count = readFileSync(transcript, 'utf8').split('\n').length;
    writeFileSync(join(VIBES_DIR, `${sid}.line`), count.toString());
  }

  const files = readdirSync(vibeDir)
    .filter(f => f.endsWith('.jsonl'))
    .map(f => ({ name: f, path: join(vibeDir, f), mtime: statSync(join(vibeDir, f)).mtime }))
    .sort((a, b) => a.mtime - b.mtime);

  if (!files.length) return `Vibe "${name}" exists but has no session transcripts yet.`;

  // List attachments if any
  const attachDir = join(vibeDir, 'attachments');
  let attachInfo = '';
  if (existsSync(attachDir)) {
    const atts = readdirSync(attachDir);
    if (atts.length) {
      attachInfo = `\nAttachments in ~/claude-exports/${name}/attachments/:\n` +
        atts.map(a => `  - ${a}`).join('\n') + '\n';
    }
  }

  let output = `Vibe: ${name} | Sessions: ${files.length}${attachInfo}\n${'─'.repeat(60)}\n\n`;

  files.forEach((f, i) => {
    const isLast = i === files.length - 1;
    const ts = f.name.match(/(\d{8}_\d{6})/)?.[1] || '';
    const date = ts
      ? `${ts.slice(0,4)}-${ts.slice(4,6)}-${ts.slice(6,8)} ${ts.slice(9,11)}:${ts.slice(11,13)}`
      : 'unknown date';

    const messages = parseMessages(f.path);
    const label = isLast ? `Session ${i+1} — ${date} [MOST RECENT]` : `Session ${i+1} — ${date}`;
    output += `${'='.repeat(60)}\n${label}\n${'='.repeat(60)}\n`;

    if (isLast) {
      output += messages.map(m => `[${m.role.toUpperCase()}]\n${m.text}`).join('\n\n');
    } else {
      // Brief preview for older sessions
      output += messages.slice(0, 4)
        .map(m => `[${m.role.toUpperCase()}] ${m.text.slice(0, 300)}${m.text.length > 300 ? '…' : ''}`)
        .join('\n\n');
    }
    output += '\n\n';
  });

  return output;
}

export function formatVibe(name) {
  const scriptPath = join(EXPORTS_DIR, 'format-vibe.sh');
  if (!existsSync(scriptPath)) {
    return 'format-vibe.sh not found. Run: claude-vibes-mcp install';
  }
  try {
    return execSync(`bash "${scriptPath}" "${name}"`, { encoding: 'utf8' });
  } catch (e) {
    return `Error: ${e.message}`;
  }
}

// ── helpers ──────────────────────────────────────────────────────────────────

function parseMessages(filePath) {
  const lines = readFileSync(filePath, 'utf8').split('\n').filter(l => l.trim());
  const messages = [];
  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      if (obj.type !== 'user' && obj.type !== 'assistant') continue;
      const role = obj.message?.role || obj.type;
      let text = '';
      if (typeof obj.message?.content === 'string') {
        text = obj.message.content;
      } else if (Array.isArray(obj.message?.content)) {
        text = obj.message.content.filter(c => c.type === 'text').map(c => c.text).join('\n');
      }
      if (text &&
          !text.startsWith('<local-command-caveat>') &&
          !text.startsWith('<command-name>') &&
          !text.startsWith('<system-reminder>')) {
        messages.push({ role, text });
      }
    } catch (_) {}
  }
  return messages;
}
