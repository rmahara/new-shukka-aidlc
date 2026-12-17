@echo off
rem 出荷管理(Web版)の起動用バッチ。ダブルクリックで、サーバーを起動してブラウザを開く。
rem パスワードは ADMIN_PASSWORD / USER_PASSWORD(環境変数または .env)で渡す。
rem 未設定の側は、起動のたびに乱数で作られ、この窓に 1 回だけ表示される(控えること)。
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js が見つかりません。Node.js 24 以上を入れてください。
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo 初回の準備: 部品を入れます...
  call npm install
  if errorlevel 1 goto :failed
)

if not exist "dist\web\index.html" (
  echo 初回の準備: 画面のファイルを作ります...
  call npm run build
  if errorlevel 1 goto :failed
)

if "%PORT%"=="" set PORT=3000

echo サーバーを起動します。止めるときは、この窓で Ctrl+C を押すか、窓を閉じてください。
start "" cmd /c "timeout /t 3 /nobreak >nul & start http://127.0.0.1:%PORT%"
call npm start
if errorlevel 1 goto :failed
exit /b 0

:failed
echo.
echo 失敗しました。上のメッセージを確認してください。
pause
exit /b 1
