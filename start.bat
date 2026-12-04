@echo off
chcp 65001 >nul
title Creator AI Studio 6-in-1
color 0b
echo =====================================================================
echo      Creator AI Studio 6-in-1 (Claude + Edge-TTS + FFmpeg)
echo      1. ช่องทหาร   2. ช่องหนัง 3D   3. ช่องขายของ
echo      4. วิเคราะห์/ตัดต่อคลิป   5. แปลภาษา/ซับ   6. สร้างคลิปอัตโนมัติ
echo =====================================================================
echo.
echo กำลังเปิดเซิร์ฟเวอร์สตูดิโอที่ http://localhost:3000 ...
start "" http://localhost:3000
node server.js
pause
