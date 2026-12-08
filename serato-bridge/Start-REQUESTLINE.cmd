@echo off
cd /d "%~dp0"
node -e "process.exit(Number(process.versions.node.split('.')[0]) < 22 ? 1 : 0)" >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22 using the link on REQUESTDROP Companion Setup, then reopen this launcher.
  pause
  exit /b 1
)
if not exist "node_modules\serato-connect\dist\remote\client.js" goto install
if not exist "node_modules\bonjour-service" goto install
goto launch
:install
call npm ci --ignore-scripts --no-audit --no-fund
if errorlevel 1 (
  pause
  exit /b 1
)
:launch
node bridge.cjs
if errorlevel 1 pause
