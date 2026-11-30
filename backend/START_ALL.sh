#!/bin/bash

# 🚀 Fraud.ai System Startup Script
# Starts Express Backend + Python ML + Task Queue

echo "=====================================================";
echo "🚀 Starting Fraud.ai (WebSocket + AI)";
echo "=====================================================";
echo "";

# Colors
RED='\033[0;31m';
GREEN='\033[0;32m';
YELLOW='\033[1;33m';
NC='\033[0m' # No Color

# Check Node.js
echo "[1/5] Checking Node.js...";
if ! command -v node &> /dev/null; then
    echo -e "${RED}❌ Node.js not installed${NC}";
    exit 1;
fi;
echo -e "${GREEN}✅ Node.js $(node -v)${NC}";
echo "";

# Check Python
echo "[2/5] Checking Python...";
if ! command -v python &> /dev/null && ! command -v python3 &> /dev/null; then
    echo -e "${RED}❌ Python not installed${NC}";
    exit 1;
fi;
PYTHON_CMD=$(command -v python3 || command -v python);
echo -e "${GREEN}✅ Python $($PYTHON_CMD --version)${NC}";
echo "";

# Install Node packages (if needed)
echo "[3/5] Installing Node packages...";
if [ ! -d "node_modules" ]; then
    npm install;
fi;
echo -e "${GREEN}✅ Node packages ready${NC}";
echo "";

# Install Python packages (if needed)
echo "[4/5] Installing Python packages...";
$PYTHON_CMD -m pip install -q flask numpy scikit-learn xgboost pandas 2>/dev/null;
if [ $? -eq 0 ]; then
    echo -e "${GREEN}✅ Python packages ready${NC}";
else
    echo -e "${YELLOW}⚠️  Some Python packages may need manual installation${NC}";
    echo "Run: pip install flask numpy scikit-learn xgboost pandas";
fi;
echo "";

# Start services
echo "[5/5] Starting services...";
echo "=====================================================";
echo "";

# Terminal 1: Express + WebSocket
echo -e "${GREEN}📡 Starting Express Backend (Port 5000)...${NC}";
npm run start:cluster &
BACKEND_PID=$!;

sleep 2;

# Terminal 2: Python ML API (Port 5001)
echo -e "${GREEN}🤖 Starting ML Service (Port 5001)...${NC}";
$PYTHON_CMD -m ml_service.api &
ML_PID=$!;

sleep 2;

# Terminal 3: Python AI Engine Scanners (Port 5002)
echo -e "${GREEN}🛡️ Starting AI Engine Scanners (Port 5002)...${NC}";
(cd ../ai-engine && $PYTHON_CMD api.py) &
AI_ENGINE_PID=$!;

sleep 2;

# Terminal 4: Task Queue
echo -e "${GREEN}📋 Starting Task Queue Worker...${NC}";
npm run start:queue &
QUEUE_PID=$!;

echo "";
echo "=====================================================";
echo "✅ ALL SERVICES STARTED";
echo "=====================================================";
echo "";
echo "📊 Services Running:";
echo "  🔴 Backend (Express + WebSocket): http://localhost:5000";
echo "  🔵 ML Service (Flask): http://localhost:5001";
echo "  🟣 AI Engine (Flask): http://localhost:5002";
echo "  🟢 Task Queue: Running in background";
echo "";
echo "🌐 Frontend should connect to: ws://localhost:5000";
echo "";
echo "📝 Logs:";
echo "  - Express: Check console output above";
echo "  - ML API: Check port 5001 output";
echo "  - AI Engine: Check port 5002 output";
echo "  - Queue: Check console output above";
echo "";
echo "🛑 To stop all services:";
echo "  kill $BACKEND_PID $ML_PID $AI_ENGINE_PID $QUEUE_PID";
echo "";
echo "💡 Quick test:";
echo "  curl http://localhost:5000/health";
echo "  curl http://localhost:5001/health";
echo "  curl http://localhost:5002/health";
echo "";

# Wait for all processes
wait;
