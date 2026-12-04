#!/usr/bin/env node
// skill-kit <print-check|shots|og|check> [args]
// The only place that exits the process.
const COMMANDS = {
  'print-check': './print-check.mjs',
  shots: './shots.mjs',
  og: './og.mjs',
  check: './check.mjs',
};

const [command, ...args] = process.argv.slice(2);
if (!COMMANDS[command]) {
  console.error(`usage: skill-kit <${Object.keys(COMMANDS).join('|')}> [args]`);
  process.exit(command ? 2 : 0);
}
try {
  const { main } = await import(COMMANDS[command]);
  process.exit(await main(args));
} catch (error) {
  console.error(error?.message ?? error);
  process.exit(1);
}
