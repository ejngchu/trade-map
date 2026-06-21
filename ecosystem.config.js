module.exports = {
  apps: [{
    name: 'trade-map',
    script: 'server.js',
    cwd: __dirname,
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    // 崩溃后自动重启，最多5次
    max_restarts: 5,
    min_uptime: '10s',
    wait_ready: true,
    kill_timeout: 5000,
    // 日志
    error_file: 'logs/pm2-error.log',
    out_file: 'logs/pm2-out.log',
    log_date_format: 'YYYY-MM-DD HH:mm:ss',
    env: {
      NODE_ENV: 'production',
      PORT: 3080
    },
    // 崩溃后等待30秒再重启
    restart_delay: 30000,
    windowsHide: true,
  }]
};
