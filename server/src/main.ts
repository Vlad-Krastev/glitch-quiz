import { loadConfig } from './config.js';
import { FileStore, GcsStore } from './persist/store.js';
import { loadBank } from './questions/bank.js';
import { startServer } from './server.js';

const config = loadConfig();
const bank = loadBank(config.questionsDir);
const store = config.snapshotBucket ? new GcsStore(config.snapshotBucket) : new FileStore(config.dataDir);
const server = await startServer({ port: config.port, passcode: config.passcode, allowedOrigins: config.allowedOrigins, store, bank });
console.log(`GlitchQuiz server on ${server.url} — ${bank.length} questions, snapshots: ${config.snapshotBucket ?? config.dataDir}`);

// Cloud Run sends SIGTERM before stopping an instance: flush snapshots so the game survives.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => void server.close().then(() => process.exit(0)));
}
