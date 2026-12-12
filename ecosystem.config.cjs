// PM2 config used by the GitHub Actions deploy workflow.
//
// It is evaluated by the pm2 CLI on the server, so any environment variable
// that is not set explicitly falls back to the defaults below. The deploy
// workflow passes PORT (and optionally HOST) in front of the pm2 command.
const path = require('node:path');

const root = __dirname;

module.exports = {
  apps: [
    {
      name: 'pelicant',
      cwd: root,
      script: 'src/backend/dist/index.js',
      interpreter: 'node',
      // Socket.IO rooms live in memory, so a single process is required.
      // Use `fork` (not cluster) to keep one authoritative simulation.
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      max_memory_restart: '768M',
      env: {
        NODE_ENV: 'production',
        HOST: process.env.HOST || '0.0.0.0',
        // Deliberately not 3001 to avoid clashing with other services.
        PORT: process.env.PORT || '3210',
        WEB_DIST: process.env.WEB_DIST || path.join(root, 'src/frontend/dist'),
      },
    },
    {
      // Single-player telnet game served on its own port. The TUI is a
      // self-contained Go binary, kept as a separate process so a TUI crash
      // can never take the multiplayer server down.
      name: 'pelicant-tui',
      cwd: root,
      script: 'src/tui/dist/pelicant-tui',
      interpreter: 'none',
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      max_memory_restart: '256M',
      kill_timeout: 4000,
      env: {
        NODE_ENV: 'production',
        TUI_HOST: process.env.TUI_HOST || '0.0.0.0',
        TUI_PORT: process.env.TUI_PORT || '2333',
        TUI_LANG: process.env.TUI_LANG || 'zh',
      },
    },
  ],
};
