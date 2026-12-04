// Every function returns { ok, failures, total, lines }. Logging goes through
// `log` (console.log by default); only the CLI wrappers exit the process.
export function reporter(log = console.log) {
  const lines = [];
  return {
    lines,
    say(line) {
      lines.push(line);
      log?.(line);
    },
  };
}

export function result({ failures, total, lines, ...extra }) {
  return { ok: failures === 0, failures, total, lines, ...extra };
}
