@echo off
title Copy Project to New Folder
set "SOURCE=%~dp0"
set "DEST=%USERPROFILE%\Documents\MyBillingSoftware"

echo Copying your billing project...
echo From: %SOURCE%
echo To:   %DEST%
echo.
mkdir "%DEST%" 2>nul
xcopy "%SOURCE%*" "%DEST%\" /E /I /H /Y

echo.
echo Copy complete! Please open %DEST% in your code editor to continue working.
pause