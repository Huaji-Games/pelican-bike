import { startTuiServer } from './telnet';
import type { Lang } from './i18n';

function readPort(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return 2333;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`Invalid TUI_PORT: "${raw}" (expected an integer between 1 and 65535)`);
  }
  return value;
}

function readLang(raw: string | undefined): Lang {
  const value = raw?.trim().toLowerCase();
  return value === 'en' || value === 'zh' ? value : 'zh';
}

const port = readPort(process.env.TUI_PORT);
const host = process.env.TUI_HOST?.trim() || '0.0.0.0';
const lang = readLang(process.env.TUI_LANG);

const tui = startTuiServer({ port, host, lang });

const shutdown = (signal: string): void => {
  console.log(`[tui] ${signal}, shutting down`);
  tui.close();
  setTimeout(() => process.exit(0), 200);
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
