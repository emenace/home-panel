const path = require('node:path');

module.exports = {
  apps: [
    {
      name: 'home-panel-client',
      script: './src/index.js',
      cwd: path.resolve(__dirname, '..'),
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 20,
      restart_delay: 3000,
      kill_timeout: 5000
    }
  ]
};

