@echo off
chcp 65001 >nul
title Brianna
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js bulunamadı. https://nodejs.org adresinden kurup tekrar dene.
  pause
  exit /b 1
)
node tools\serve.mjs %*
if errorlevel 1 pause
