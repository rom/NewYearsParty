// Keeps the party running: if the server ever stops by accident, it is started again. The screens reconnect by themselves.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Exit code 0 is a normal stop, and 2 means that starting again would not help. */
export function keepRunning(args, { wait = 1000, log = console.log } = {}) {
  let child, stopping = false, quick = 0, wake;
  const stop = (sig) => { stopping = true; child?.kill(sig); wake?.(); };
  const done = (async () => {
    for (;;) {
      const t = Date.now(), code = await new Promise((ok) => { child = spawn(process.execPath, args, { stdio: 'inherit' }); child.on('error', () => ok(1)); child.on('exit', ok); });
      if (stopping || code === 0 || code === 2) return code ?? 0;
      quick = Date.now() - t < 10e3 ? quick + 1 : 0; const ms = Math.min(30, 2 ** quick) * wait;
      log(`\n  The server stopped unexpectedly. Starting it again in ${Math.round(ms / 1000)} s.\n`);
      args = args.filter((a) => a !== '--open'); // the show is already on the screen
      await new Promise((ok) => { wake = ok; setTimeout(ok, ms); }); if (stopping) return 0;
    }
  })();
  return { stop, done, get pid() { return child?.pid; } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const run = keepRunning([path.join(path.dirname(fileURLToPath(import.meta.url)), 'server.js'), ...process.argv.slice(2)]);
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => run.stop(s === 'SIGHUP' ? 'SIGTERM' : s));
  process.exit(await run.done);
}
