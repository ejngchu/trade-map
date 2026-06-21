@echo off
chcp 65001 >nul
echo ========================================
echo   投资交易可视化工具
echo ========================================
echo.

cd /d "%~dp0"

REM 设置 PM2 工作目录（避免权限问题）
set PM2_HOME=%cd%\pm2_home

echo [1/4] 创建目录...
if not exist "logs" mkdir logs
if not exist "pm2_home" mkdir pm2_home

echo [2/4] 检查依赖...
if not exist "node_modules" (
    echo   依赖缺失，正在安装...
    call npm install
)

echo [3/4] 启动服务（PM2 守护进程）...
node_modules\.bin\pm2 start ecosystem.config.js

echo [4/4] 等待服务就绪...
timeout /t 3 /nobreak >nul

echo.
echo ====== 启动完成 ======
echo 服务状态: http://localhost:3080
echo   查看状态: node_modules\.bin\pm2 status
echo   查看日志: node_modules\.bin\pm2 logs trade-map
echo   重启服务: node_modules\.bin\pm2 restart trade-map
echo   停止服务: node_modules\.bin\pm2 stop trade-map
echo   开机自启: node_modules\.bin\pm2 startup
echo.
echo PM2 已配置为崩溃自动重启（最多5次）
echo.
pause
