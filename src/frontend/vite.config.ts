import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, loadEnv } from 'vite';

function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

function readPort(value: string | undefined, fallback: number, name: string): number {
  if (!value) return fallback;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid ${name}: "${value}" (expected an integer between 0 and 65535)`);
  }
  return port;
}

export default defineConfig(({ mode }) => {
  // Load all env vars (not just VITE_*) so a single `.env` can configure both
  // the backend and the dev proxy.
  const env = loadEnv(mode, process.cwd(), '');

  // `BACKEND_URL` wins over a derived origin. Otherwise reuse the backend's
  // `PORT` so one `.env` keeps both sides in sync.
  const backendPort = env.BACKEND_PORT || env.PORT || '3001';
  const backendOrigin = stripTrailingSlash(
    env.BACKEND_URL || `http://127.0.0.1:${backendPort}`,
  );
  const devPort = readPort(env.FRONTEND_PORT, 5173, 'FRONTEND_PORT');
  const devHost = env.FRONTEND_HOST || undefined;

  return {
    plugins: [
      sveltekit({
        preprocess: vitePreprocess(),
        adapter: adapter({
          pages: 'dist',
          assets: 'dist',
          strict: true,
        }),
      }),
    ],
    server: {
      host: devHost,
      port: devPort,
      proxy: {
        '/api': { target: backendOrigin },
        '/socket.io': { target: backendOrigin, ws: true },
      },
    },
  };
});
