@echo off
setlocal EnableExtensions EnableDelayedExpansion

cd /d "%~dp0"
set "ROOT=%CD%"
set "STAGE=%ROOT%\_baota_upload_tmp"
set "DIST=%ROOT%\_baota_release"

echo [1/5] Cleaning old staging directory...
if exist "%STAGE%" rmdir /s /q "%STAGE%"
mkdir "%STAGE%" >nul

if not exist "%DIST%" mkdir "%DIST%" >nul

echo [2/5] Copying required root files...
for %%F in (
  package.json
  pnpm-lock.yaml
  next.config.mjs
  postcss.config.mjs
  tsconfig.json
  next-env.d.ts
  components.json
  drizzle.config.ts
  .env.example
  README.md
) do (
  call :copy_file "%%~F"
)

echo [3/5] Copying source directories...
for %%D in (
  app
  components
  drizzle
  hooks
  lib
  scripts
  src
  styles
  types
) do (
  call :copy_dir "%%~D"
)

if exist "%ROOT%\public" (
  echo     - public ^(excluding public\uploads runtime files^)
  robocopy "%ROOT%\public" "%STAGE%\public" /E /XD "%ROOT%\public\uploads" /NFL /NDL /NJH /NJS /NC /NS >nul
  set "ROBOCODE=!ERRORLEVEL!"
  if !ROBOCODE! GEQ 8 goto :robocopy_failed
)

for /f %%I in ('powershell -NoProfile -Command "(Get-Date).ToString(\"yyyyMMdd-HHmmss\")"') do set "STAMP=%%I"
> "%STAGE%\_baota_package_info.txt" echo CreatedAt=!STAMP!
>> "%STAGE%\_baota_package_info.txt" echo SourceRoot=%ROOT%
>> "%STAGE%\_baota_package_info.txt" echo.
>> "%STAGE%\_baota_package_info.txt" echo File timestamps inside the zip are original source file timestamps.
>> "%STAGE%\_baota_package_info.txt" echo Unchanged files may look old, but current source directories are copied from this workspace.
>> "%STAGE%\_baota_package_info.txt" echo Server must run pnpm build after unzip because .next is intentionally excluded.

echo [4/5] Creating upload zip...
set "ZIP=%DIST%\dancikapian-baota-upload-%STAMP%.zip"
set "LATEST=%DIST%\dancikapian-baota-upload-latest.zip"
if exist "%ZIP%" del /f /q "%ZIP%"
if exist "%LATEST%" del /f /q "%LATEST%"

powershell -NoProfile -Command "Compress-Archive -Path '%STAGE%\*' -DestinationPath '%ZIP%' -Force"
if errorlevel 1 goto :zip_failed

copy /Y "%ZIP%" "%LATEST%" >nul
if errorlevel 1 goto :zip_failed

for %%I in ("%ZIP%") do set "ZIP_SIZE_MB=%%~zI"
set /a ZIP_SIZE_MB=!ZIP_SIZE_MB!/1024/1024

echo [5/5] Done.
echo.
echo Upload this file to BaoTa:
echo %ZIP%
echo Latest copy:
echo %LATEST%
echo Approx zip size: !ZIP_SIZE_MB! MB
echo.
echo Included:
echo - Source code and app assets
echo - Current app/components/lib/src/types directories
echo - package.json / pnpm-lock.yaml
echo - drizzle SQL and scripts
echo - .env.example for server reference
echo - _baota_package_info.txt with package timestamp
echo.
echo Excluded:
echo - node_modules
echo - .next
echo - .git / .idea / .omx
echo - .env.local
echo - log files / pid files / old zip files
echo - public\uploads runtime-generated files
echo - root-level API test payloads/responses/images
echo.
echo Server after unzip:
echo 1. Create/update .env.local based on .env.example
echo    Fill DB/session/payment/SMS/storage/image API settings as needed
echo    Merge newly added AI gateway vars when server .env.local is older:
echo      OPENAI_IMAGE_* / FLX_IMAGE_* / ITHNIK_* / NEWAPI_* / OCR_* / CARD_BUBBLE_*
echo    WeChat browser pay also needs WX_APP_SECRET and correct APP_BASE_URL/WX_NOTIFY_URL
echo    WeChat OA console must allow the web auth domain for your site
echo 2. pnpm install
echo 3. pnpm db:init
echo    Note: current init script only runs drizzle\0001_init.sql
echo    If you need newer standalone SQL files such as drizzle\0002_announcements.sql, run them manually
echo 4. Optional: set ADMIN_EMAIL, then run pnpm admin:bootstrap
echo 5. pnpm build
echo 6. Restart the app via BaoTa/PM2 after build
echo    If you run manually: pm2 restart dancikapian
echo.
echo RapidOCR setup on server ^(before pnpm start, after unzip/pnpm install^):
echo   python3.12 -m venv .venv-rapidocr
echo   .venv-rapidocr/bin/python -m pip install --upgrade pip
echo   .venv-rapidocr/bin/python -m pip install -r scripts/requirements-rapidocr.txt
echo   Set env:
echo     OCR_ENABLED=true
echo     OCR_PYTHON_PATH=.venv-rapidocr/bin/python
echo     OCR_SCRIPT_PATH=scripts/rapidocr-card-ocr.py
echo     OCR_TIMEOUT_MS=30000
echo     OCR_MIN_SCORE=0.5
echo   Optional prewarm:
echo     .venv-rapidocr/bin/python scripts/rapidocr-card-ocr.py path/to/sample.png --output /tmp/rapidocr-smoke.json --min-score 0.5
echo.
echo If the server still shows old pages, stop the app, delete server .next, then run pnpm build again.
echo Keep server public\uploads across deploys; it stores generated images, watermarks, and exports.

rmdir /s /q "%STAGE%"
exit /b 0

:copy_file
if exist "%ROOT%\%~1" (
  echo     - %~1
  copy /Y "%ROOT%\%~1" "%STAGE%\%~1" >nul
)
exit /b 0

:copy_dir
if exist "%ROOT%\%~1" (
  echo     - %~1
  robocopy "%ROOT%\%~1" "%STAGE%\%~1" /E /NFL /NDL /NJH /NJS /NC /NS >nul
  set "ROBOCODE=!ERRORLEVEL!"
  if !ROBOCODE! GEQ 8 goto :robocopy_failed
)
exit /b 0

:robocopy_failed
echo.
echo Packaging failed while copying files. Robocopy exit code: !ROBOCODE!
if exist "%STAGE%" rmdir /s /q "%STAGE%"
exit /b 1

:zip_failed
echo.
echo Packaging failed while creating zip.
if exist "%STAGE%" rmdir /s /q "%STAGE%"
exit /b 1
