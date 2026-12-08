import { fileURLToPath } from 'node:url';

export interface AppConfig {
  port: number;
  host: string;
  maxRooms: number;
  allowedOrigins: string[];
  webDist: string;
}

export function loadConfig(): AppConfig {
  const webDist =
    process.env.WEB_DIST ??
    fileURLToPath(new URL('../../frontend/dist', import.meta.url));

  return {
    port: Number(process.env.PORT ?? 3001),
    host: process.env.HOST ?? '0.0.0.0',
    maxRooms: Number(process.env.MAX_ROOMS ?? 200),
    allowedOrigins: (process.env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    webDist,
  };
}