import { resolve } from 'node:path';

export interface Config {
  port: number;
  passcode: string;
  allowedOrigins: string[];
  snapshotBucket?: string;
  questionsDir: string;
  dataDir: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const passcode = env.QUIZ_PASSCODE;
  if (!passcode) {
    console.error('QUIZ_PASSCODE is not set — it is the family password for creating rooms.');
    process.exit(1);
  }
  return {
    port: Number(env.PORT ?? 8080),
    passcode,
    allowedOrigins: (env.ALLOWED_ORIGINS ?? 'http://localhost:5173').split(',').map((o) => o.trim()).filter(Boolean),
    snapshotBucket: env.SNAPSHOT_BUCKET || undefined,
    questionsDir: resolve(env.QUESTIONS_DIR ?? resolve(import.meta.dirname, '../../questions')),
    dataDir: resolve(import.meta.dirname, '../../.data/rooms'),
  };
}
