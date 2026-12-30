@echo off
chcp 65001 >nul
title کدخدای ایران
cd /d "%~dp0"
if exist "کدخدای_ایران.html" (
  start "" "کدخدای_ایران.html"
) else (
  echo فایل کدخدای_ایران.html پیدا نشد. لطفاً تمام فایل‌ها را در یک پوشه نگه دارید.
  pause
)
