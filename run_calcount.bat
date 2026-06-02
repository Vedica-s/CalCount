@echo off
echo Starting CalCount Backend...
start "CalCount Backend" cmd /k "cd CalCount_Backend && C:\Users\vedic\AppData\Local\Programs\Python\Python311\Scripts\uvicorn.exe server:app --reload"

echo Starting CalCount Frontend...
start "CalCount Frontend" cmd /k "cd CalCountPWA && C:\Users\vedic\AppData\Local\Programs\Python\Python311\python.exe -m http.server 8080"

echo.
echo Both servers have been started in separate windows.
echo Frontend is available at: http://localhost:8080
echo Backend API is available at: http://localhost:8000
echo.
pause
