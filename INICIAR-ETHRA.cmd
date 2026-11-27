@echo off
setlocal
rem Inclui certificados confiaveis do Windows sem desabilitar a validacao TLS.
set NODE_USE_SYSTEM_CA=1
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instale Node.js 24 LTS pelo site oficial https://nodejs.org e abra novamente.
  pause
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo A instalacao do Node.js deve incluir npm. Consulte docs\LOCAL_DEVELOPMENT.md.
  pause
  exit /b 1
)
if not exist "node_modules\vite\package.json" (
  call npm ci
  if errorlevel 1 goto failed
)
call npm run local:setup
if errorlevel 1 goto failed
echo.
echo Abra http://127.0.0.1:4173 apos aparecer ETHRA local.
echo Seu acesso esta em .ethra-local\ACESSO-LOCAL.txt.
echo Mantenha esta janela aberta enquanto usar o ETHRA.
call npm run local:start
if errorlevel 1 goto failed
exit /b 0
:failed
echo.
echo A preparacao nao terminou. Envie a mensagem de erro ao responsavel tecnico.
pause
exit /b 1