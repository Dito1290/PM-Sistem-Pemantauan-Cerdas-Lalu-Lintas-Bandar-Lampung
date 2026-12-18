@echo off
rem Nyalakan CitySight di laptop: klik dua kali file ini, atau ketik  jalankan  di folder repo.
rem Backend saja:  jalankan -TanpaFrontend
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0backend\scripts\jalankan_lokal.ps1" %*
if errorlevel 1 pause
