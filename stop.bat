@echo off
chcp 65001 >nul
echo 停止 PM2 中的 trade-map 服务...
node_modules\.bin\pm2 stop trade-map 2>nul
echo 已停止。
pause
