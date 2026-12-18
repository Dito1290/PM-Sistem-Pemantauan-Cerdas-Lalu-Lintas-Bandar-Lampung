@echo off
rem Matikan semua proses CitySight yang dinyalakan oleh jalankan.cmd.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0backend\scripts\jalankan_lokal.ps1" -Berhenti
pause
