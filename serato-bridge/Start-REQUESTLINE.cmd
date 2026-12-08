@echo off
setlocal
cd /d "%~dp0"
set "RD_RUNTIME=v22.23.5"
set "RD_ARCH=x64"
set "RD_SHA=4a191082e9706866830379d577d2cc8a50c776fcd9436a8d061b063ed0d9a0e3"
if /I "%PROCESSOR_ARCHITECTURE%"=="ARM64" goto arm
if /I "%PROCESSOR_ARCHITEW6432%"=="ARM64" goto arm
if /I "%PROCESSOR_ARCHITECTURE%"=="x86" if not defined PROCESSOR_ARCHITEW6432 goto x86
goto select
:arm
set "RD_ARCH=arm64"
set "RD_SHA=c1856817f611738c77534efbff8a5a17990593eab24046bc8d2c23a77a160d13"
goto select
:x86
set "RD_ARCH=x86"
set "RD_SHA=9c01245683c87e3f81eedfbad82c1665611749627cd1b0b5a42921db9361b4a6"
:select
set "RD_DIR=%CD%\.requestdrop-node-%RD_RUNTIME%-%RD_ARCH%"
if exist "%RD_DIR%\node.exe" if exist "%RD_DIR%\node_modules\npm\bin\npm-cli.js" (
  "%RD_DIR%\node.exe" -e "process.exit(process.versions.node.split('.')[0] === '22' ? 0 : 1)" >nul 2>nul
  if not errorlevel 1 goto portable
)
node -e "process.exit(process.versions.node.split('.')[0] === '22' ? 0 : 1)" >nul 2>nul
if errorlevel 1 goto download
where npm.cmd >nul 2>nul
if errorlevel 1 goto download
set "RD_NODE=node"
goto check
:download
echo Preparing private Node.js runtime. No system installation required.
powershell.exe -NoLogo -NoProfile -Command "$ErrorActionPreference='Stop'; $v=$env:RD_RUNTIME; $arch=$env:RD_ARCH; $name='node-'+$v+'-win-'+$arch; $tmp=Join-Path $env:TEMP ('requestdrop-'+[guid]::NewGuid()); New-Item -ItemType Directory -Path $tmp | Out-Null; try { $zip=Join-Path $tmp ($name+'.zip'); [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing -Uri ('https://nodejs.org/dist/'+$v+'/'+$name+'.zip') -OutFile $zip; if ((Get-FileHash -Algorithm SHA256 $zip).Hash -ne $env:RD_SHA) {throw 'Node checksum mismatch'}; Expand-Archive -LiteralPath $zip -DestinationPath $tmp; $candidate=Join-Path $tmp $name; & (Join-Path $candidate 'node.exe') --version; if ($LASTEXITCODE -ne 0) {throw 'Node failed to start'}; if (Test-Path -LiteralPath $env:RD_DIR) {Remove-Item -LiteralPath $env:RD_DIR -Recurse -Force}; Move-Item -LiteralPath $candidate -Destination $env:RD_DIR } finally {Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue}"
if errorlevel 1 goto fail
:portable
set "RD_NODE=%RD_DIR%\node.exe"
set "PATH=%RD_DIR%;%PATH%"
:check
"%RD_NODE%" bridge.cjs --check
if not errorlevel 1 goto launch
echo Installing or repairing companion dependencies...
if "%RD_NODE%"=="node" goto systemnpm
"%RD_NODE%" "%RD_DIR%\node_modules\npm\bin\npm-cli.js" ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
if errorlevel 1 goto fail
goto verify
:systemnpm
call npm.cmd ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
if errorlevel 1 goto fail
:verify
"%RD_NODE%" bridge.cjs --check
if errorlevel 1 goto fail
:launch
"%RD_NODE%" bridge.cjs
if errorlevel 1 goto fail
exit /b 0
:fail
echo REQUESTDROP setup could not finish. Check your connection, reopen this launcher, or share the error above with support.
pause
exit /b 1
