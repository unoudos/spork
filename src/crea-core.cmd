@echo off
cd /d "%~dp0"
set S=%~dp0dist\core
set R=C:\00\spork

echo === build-core ===
call bun scripts\build-core.mjs || goto :fin

echo.
echo === copiando ===
rem vspk (webcompile.rs lo incrusta con include_str!)
call :cp "%S%\sporkc.core.js" "%R%\vspk\src\web\"

rem vspk Android
call :cp "%S%\sporkc.core.js" "%R%\vspk-android\app\src\main\assets\spork\"
call :cp "%S%\sporkc.js"      "%R%\vspk-android\app\src\main\assets\spork\"
call :cp "%S%\libs\*.spk"     "%R%\vspk-android\app\src\main\assets\spork\libs\"

rem plantilla y libs instaladas (sporkc.js tipo navegador)
call :cp "%S%\sporkc.js" "%R%\plantilla\assets\"
call :cp "%S%\sporkc.js" "C:\spork\libs\assets\"

echo.
echo === vspk (cargo build --release) ===
pushd "%R%\vspk"
call cargo build --release
set E=%errorlevel%
popd
if not "%E%"=="0" (echo ERROR compilando vspk & goto :fin)

echo.
echo === copiando vspk a C:\spork ===
call :cp "%R%\vspk\target\release\vspk.dll" "C:\spork\"
call :cp "%R%\vspk\target\release\vspk.exe" "C:\spork\"

echo.
echo === vspk Android (gradlew assembleDebug) ===
pushd "%R%\vspk-android"
call gradlew.bat assembleDebug
set E=%errorlevel%
popd
if not "%E%"=="0" (echo ERROR compilando vspk Android & goto :fin)

echo.
echo Listo. APK: %R%\vspk-android\app\build\outputs\apk\debug
goto :fin

:cp
if not exist "%~2" (echo   omitido, no existe: %~2 & exit /b 0)
copy /y %1 "%~2" >nul && echo   %~nx1  -^>  %~2
exit /b 0

:fin
pause
