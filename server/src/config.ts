import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

export interface Config {
  port: number;
  passcodeSha256: string;
  staticDir?: string;
  socketUrl?: string;
  allowedOrigins: string[];
  snapshotBucket?: string;
  questionsDir: string;
  dataDir: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // Cloud Run gets only the hash (QUIZ_PASSCODE_SHA256), so the password itself is in no config;
  // locally the plain QUIZ_PASSCODE is easier.
  const passcodeSha256 = env.QUIZ_PASSCODE_SHA256 ?? (env.QUIZ_PASSCODE ? createHash('sha256').update(env.QUIZ_PASSCODE).digest('hex') : '');
  if (!/^[0-9a-f]{64}$/i.test(passcodeSha256)) {
    console.error('Set QUIZ_PASSCODE (local) or QUIZ_PASSCODE_SHA256 (64 hex chars) — the family password for creating rooms.');
    process.exit(1);
  }
  return {
    port: Number(env.PORT ?? 8080),
    passcodeSha256,
    staticDir: env.STATIC_DIR || undefined,
    socketUrl: env.SOCKET_URL || undefined,
    allowedOrigins: (env.ALLOWED_ORIGINS ?? 'http://localhost:5173').split(',').map((o) => o.trim()).filter(Boolean),
    snapshotBucket: env.SNAPSHOT_BUCKET || undefined,
    questionsDir: resolve(env.QUESTIONS_DIR ?? resolve(import.meta.dirname, '../../questions')),
    dataDir: resolve(import.meta.dirname, '../../.data/rooms'),
  };
}
