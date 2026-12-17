// shortcut: single-instance fork mode keeps node:sqlite writes serialized and SSE fan-out in one process, upgrade to Redis pub/sub if horizontal scaling is ever required
module.exports = {
  apps: [
    {
      name: 'home-panel-dashboard',
      script: './src/index.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 10,
      restart_delay: 2000,
      kill_timeout: 5000,
      env: {
        NODE_ENV: 'production'
      }
    }
  ]
};

