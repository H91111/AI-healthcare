@echo off
title Naiwa
setlocal
cd /d "%~dp0"
if exist "runtime\node.exe" (
  "runtime\node.exe" --disable-warning=ExperimentalWarning scripts\start.mjs
) else (
  node --disable-warning=ExperimentalWarning scripts\start.mjs
)
if errorlevel 1 pause
