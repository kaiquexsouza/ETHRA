@echo off
setlocal
set NODE_USE_SYSTEM_CA=1
rem Habilita a troca de persona [DEMO]. O servidor recusa se houver organizacao nao [DEMO].
set ETHRA_DEMO_MODE=1
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instale Node.js 24 LTS em https://nodejs.org e abra novamente.
  pause
  exit /b 1
)
if not exist "node_modules\vite\package.json" (
  call npm ci
  if errorlevel 1 goto failed
)
rem Sempre recompila a interface: garante que a apresentacao use o codigo atual.
call npm run local:build
if errorlevel 1 goto failed
if not exist "docs\demo-assets\DEMO-especificacao-luvas.pdf" call npm run local:demo:pdfs
call npm run local:demo
if errorlevel 1 goto failed
echo.
echo Abra http://127.0.0.1:4173 apos aparecer ETHRA local.
echo Acesso: .ethra-local\ACESSO-APRESENTACAO.txt
echo Mantenha esta janela aberta durante a demonstracao.
call npm run local:start
if errorlevel 1 goto failed
exit /b 0
:failed
echo.
echo A demonstracao nao iniciou. Confira a mensagem acima.
pause
exit /b 1
