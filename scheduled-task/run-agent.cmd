@echo off
REM Wrapper the scheduler calls each morning. Adjust PROJECT to your checkout path.
set PROJECT=%~dp0..
cd /d "%PROJECT%"
node dist\agent\run.js >> "%PROJECT%\out\last-run.log" 2>&1
