@echo off
cd /d "%~dp0"
set S=%~dp0dist\core
set R=C:\00\spork

echo === build-core ===
call bun scripts\build-core.mjs || goto :fin

echo.
echo === copiando ===
rem run (src\webcompile.rs lo incrusta con include_str!): se compila con crea.cmd, no aquí
call :cp "%S%\sporkc.core.js" "%R%\run\src\web\"

rem spkui Android
call :cp "%S%\sporkc.core.js" "%R%\spkui-android\app\src\main\assets\spork\"
call :cp "%S%\sporkw.js"      "%R%\spkui-android\app\src\main\assets\spork\"
call :cp "%S%\libs\*.spk"     "%R%\spkui-android\app\src\main\assets\spork\libs\"

rem plantilla y libs instaladas (sporkw.js: compilador tipo navegador)
call :cp "%S%\sporkw.js" "%R%\plantilla\assets\"
call :cp "%S%\libs\assets\ui.min.js"     "%R%\plantilla\assets\"
call :cp "%S%\libs\assets\spork.min.css" "%R%\plantilla\assets\"
call :cp "%S%\libs\assets\spork.min.js"  "%R%\plantilla\assets\"
call :cp "%S%\sporkw.js" "C:\spork\libs\assets\"

echo.
echo === spkui (cargo build --release) ===
pushd "%R%\spkui"
call cargo build --release
set E=%errorlevel%
popd
if not "%E%"=="0" (echo ERROR compilando spkui & goto :fin)


echo.
echo === copiando a C:\spork ===
call :cp "%R%\spkui\target\release\spkui.dll" "C:\spork\"
if exist "C:\spork\spkui.exe" (del /q "C:\spork\spkui.exe" && echo   spkui.exe obsoleto borrado)

echo.
echo === spkui Android (gradlew assembleDebug) ===
pushd "%R%\spkui-android"
call gradlew.bat assembleDebug
set E=%errorlevel%
popd
if not "%E%"=="0" (echo ERROR compilando spkui Android & goto :fin)

echo.
echo Listo. APK: %R%\spkui-android\app\build\outputs\apk\debug
echo spork.exe NO se ha recompilado: ejecuta crea.cmd para meterle el sporkc.core.js nuevo
goto :fin

:cp
if not exist "%~2" (echo   omitido, no existe: %~2 & exit /b 0)
copy /y %1 "%~2" >nul && echo   %~nx1  -^>  %~2
exit /b 0

:fin
pause
