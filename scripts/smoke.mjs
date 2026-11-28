// Local end-to-end smoke test: starts the game server and Vite, plays through the Vite proxy
// like a phone would, then stops both. Run: node scripts/smoke.mjs
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { io } from '../server/node_modules/socket.io-client/build/esm/index.js';

const root = new URL('..', import.meta.url).pathname;
const children = [
  spawn('node', ['--import', 'tsx', 'src/main.ts'], { cwd: `${root}server`, env: { ...process.env, QUIZ_PASSCODE: 'smoke', PORT: '8080' } }),
  spawn('pnpm', ['exec', 'vite', '--port', '5173', '--strictPort'], { cwd: `${root}client` }),
];
const stop = () => children.forEach((c) => c.kill('SIGTERM'));

try {
  const url = 'http://localhost:5173';
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(url)).ok) break;
    } catch {}
    await wait(250);
  }
  const page = await (await fetch(url)).text();
  console.log('page title:', page.match(/<title>(.*)<\/title>/)?.[1]);

  const mk = () => io(url, { transports: ['websocket'], extraHeaders: { origin: url } });
  const host = mk();
  const guest = mk();
  let guestView;
  guest.on('state', (v) => (guestView = v));
  const created = await host.timeout(5000).emitWithAck('join', { name: 'Влад', passcode: 'smoke' });
  console.log('create room:', created.ok, created.code);
  console.log('guest join:', (await guest.timeout(5000).emitWithAck('join', { name: 'Брат', code: created.code })).ok);
  console.log('start game:', (await host.timeout(5000).emitWithAck('action', { type: 'startGame' })).ok);
  await wait(300);
  const q = guestView.game.round.question;
  console.log('guest sees:', q.text, '| answer hidden:', !('answer' in q));
  host.close();
  guest.close();
} catch (error) {
  console.error('SMOKE FAILED', error);
  process.exitCode = 1;
} finally {
  stop();
}
