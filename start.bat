@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Installing CivicLens for the first time, please wait...
  call npm install
)
echo Starting CivicLens...
call npm start
echo.
echo The server has stopped. Read any message above for the reason.
pause