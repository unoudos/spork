@echo off
cd /d "C:\00\spork\spork_studio\studio_rs"
cargo build --release || goto :fin
taskkill /f /im studio.exe >nul 2>nul
copy /y "target\release\studio.exe" "C:\00\spork\spork_studio" && echo studio.exe copiado a C:\00\spork\spork_studio
:fin
pause