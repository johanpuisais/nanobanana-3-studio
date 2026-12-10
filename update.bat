@echo off
setlocal EnableExtensions
title Nano Banana 3 Studio - Mise a jour
cd /d "%~dp0"

echo.
echo  ===================================================
echo   Nano Banana 3 Studio - Mise a jour securisee
echo  ===================================================
echo.
echo  [INFO] Vos travaux (outputs\), votre cle (.env) et
echo         runtime\ sont automatiquement preserves.
echo.

if not exist "%~dp0.git" (
  echo [INFO] Ce dossier n'a pas ete installe via Git ^(archive ZIP^).
  echo.
  echo Pour mettre a jour sans rien perdre :
  echo   1. Telechargez la derniere Release ZIP sur GitHub.
  echo   2. Decompressez-la dans un nouveau dossier.
  echo   3. Copiez vos dossiers outputs\, runtime\ et votre fichier .env
  echo      depuis ce dossier vers le nouveau dossier, puis lancez start.bat.
  echo.
  pause
  exit /b 0
)

where git >nul 2>nul
if errorlevel 1 (
  echo [ERREUR] Git est introuvable dans le PATH.
  echo Installez Git ou mettez a jour via la Release ZIP sur GitHub.
  pause
  exit /b 1
)

REM Priorite au runtime portable local (runtime\node.exe)
set "NPM_CMD="
if exist "%~dp0runtime\node.exe" (
  set "PATH=%~dp0runtime;%PATH%"
  if exist "%~dp0runtime\npm.cmd" set "NPM_CMD=%~dp0runtime\npm.cmd"
)
if "%NPM_CMD%"=="" (
  where npm >nul 2>nul && set "NPM_CMD=npm"
)
if "%NPM_CMD%"=="" (
  echo [ERREUR] npm est introuvable. Lancez start.bat une fois pour installer Node.js portable.
  pause
  exit /b 1
)

echo [1/3] Telechargement de la derniere version ^(git pull^)...
git pull --ff-only
if errorlevel 1 (
  echo.
  echo [ERREUR] git pull a echoue ^(modifications locales ou conflit^).
  echo Verifiez avec "git status" ou telechargez la derniere Release ZIP.
  pause
  exit /b 1
)

echo.
echo [2/3] Mise a jour des dependances ^(npm install^)...
call "%NPM_CMD%" install
if errorlevel 1 (
  echo [ERREUR] Echec de npm install.
  pause
  exit /b 1
)

echo.
echo [3/3] Recompilation de production ^(npm run build^)...
call "%NPM_CMD%" run build
if errorlevel 1 (
  echo [ERREUR] Echec de la compilation.
  pause
  exit /b 1
)

echo.
echo  ===================================================
echo   [OK] Mise a jour terminee ! Vos travaux sont intacts.
echo   Vous pouvez maintenant relancer start.bat.
echo  ===================================================
echo.
pause
