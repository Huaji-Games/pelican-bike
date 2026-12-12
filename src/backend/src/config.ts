import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface AppConfig {
  port: number;
  host: string;
  maxRooms: number;
  maxConnections: number;
  allowedOrigins: string[];
  webDist: string;
}

interface IntOptions {
  min?: number;
  max?: number;
}

function readInt(name: string, fallback: number, options: IntOptions = {}): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;

  const value = Number(raw);
  const { min = 0, max } = options;
  if (!Number.isInteger(value) || value < min || (max !== undefined && value > max)) {
    const range = max === undefined ? `>= ${min}` : `between ${min} and ${max}`;
    throw new Error(`Invalid ${name}: "${raw}" (expected an integer ${range})`);
  }
  return value;
}

function readString(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value ? value : fallback;
}

export function loadConfig(): AppConfig {
  const webDist = readString(
    'WEB_DIST',
    fileURLToPath(new URL('../../frontend/dist', import.meta.url)),
  );

  return {
    // PORT=0 lets the OS pick a free port (handy in containers/tests).
    port: readInt('PORT', 3001, { min: 0, max: 65535 }),
    host: readString('HOST', '0.0.0.0'),
    maxRooms: readInt('MAX_ROOMS', 200, { min: 1 }),
    maxConnections: readInt('MAX_CONNECTIONS', 600, { min: 1 }),
    allowedOrigins: (process.env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    webDist: resolve(webDist),
  };
}
