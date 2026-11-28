import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Local dev: the game server runs on 8080; same-origin proxy keeps the client config-free.
  server: { proxy: { '/socket.io': { target: 'http://localhost:8080', ws: true } } },
  test: { include: ['src/**/*.test.ts'] },
});
