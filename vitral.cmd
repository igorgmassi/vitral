@echo off
cd /d "%~dp0"
node packages\sidecar\dist\src\index.js --porta 5200 --abrir
