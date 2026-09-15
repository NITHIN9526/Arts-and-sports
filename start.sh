#!/bin/bash
# Start both backend and frontend dev servers
export PATH="/Users/user1/.local/bin:$PATH"

echo "🚀 Starting Sports & Arts Management System..."
echo ""
echo "  Backend API → http://localhost:3001"
echo "  Frontend    → http://localhost:5173"
echo ""
echo "  Press Ctrl+C to stop both servers"
echo ""

cd "$(dirname "$0")"
npm run dev
