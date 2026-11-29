@echo off
cd /d "%~dp0"
bun build spork.ts --outfile sporkc.js --target=bun --minify || goto :fin
set D=C:\00\spork\run
copy /y "%~dp0sporkc.js" "%D%\src\" >nul
echo sporkc.js copiado a %D%\src
cd /d "%D%"
cargo build --release || goto :fin
echo.
copy /y "%D%\target\release\spork.exe"  "C:\spork\" >nul && echo spork.exe  copiado a C:\spork
copy /y "%D%\target\release\sporkw.exe" "C:\spork\" >nul && echo sporkw.exe copiado a C:\spork
:fin
pause
