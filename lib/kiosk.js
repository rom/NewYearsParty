// Opens the show full screen in a Chromium browser that is allowed to play sound without a click.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export function browsers(platform = process.platform, env = process.env) {
  if (platform === 'darwin') return ['Google Chrome', 'Microsoft Edge', 'Chromium', 'Brave Browser'].map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`);
  if (platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean);
    return ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'].flatMap((b) => roots.map((r) => `${r}\\${b}`));
  }
  return ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser'].flatMap((b) => (env.PATH || '').split(':').filter(Boolean).map((d) => path.join(d, b)));
}
export function openKiosk(url, profile) {
  const exe = process.env.BROWSER_PATH || browsers().find((f) => fs.existsSync(f));
  if (!exe) return console.log(`  No Chrome, Edge or Chromium found. Open ${url} in a browser yourself.\n`);
  // a profile of its own, so that the flags apply even when the browser is already open
  const p = spawn(exe, ['--kiosk', '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`, url], { stdio: 'ignore', detached: true });
  p.on('error', (e) => console.log(`  Could not start the browser (${e.message}). Open ${url} yourself.\n`)); p.unref();
  console.log('  Opened full screen. Leave with Alt+F4 (Windows, Linux) or Cmd+Q (Mac).\n');
}
