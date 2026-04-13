#!/usr/bin/env node
const cmd = process.argv[2];

if (cmd === 'install') {
  const { run } = await import('./lib/install.js');
  run();
} else {
  const { start } = await import('./lib/server.js');
  start();
}
