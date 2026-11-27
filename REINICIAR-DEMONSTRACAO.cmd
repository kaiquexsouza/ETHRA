@echo off
setlocal
cd /d "%~dp0"
echo.
echo  ETHRA - REINICIAR DEMONSTRACAO
echo  --------------------------------
echo  Recria todos os cenarios ficticios do zero (novos protocolos e datas).
echo  A instalacao atual sera preservada em uma pasta .ethra-local-backup-*.
echo  Feche antes a janela do ETHRA em execucao.
echo.
set /p CONFIRMA=Digite REINICIAR para confirmar:
if /I not "%CONFIRMA%"=="REINICIAR" (
  echo Cancelado. Nada foi alterado.
  pause
  exit /b 0
)
call npm run local:demo:reset -- --confirm
if errorlevel 1 (
  echo.
  echo O reinicio nao foi aplicado. Confira a mensagem acima.
  pause
  exit /b 1
)
call npm run local:demo:pdfs
echo.
echo Demonstracao reiniciada. Abra INICIAR-DEMONSTRACAO.cmd.
pause
