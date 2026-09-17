#!/bin/bash
# Start Cloudflare Tunnel pointing to Vite Dev Server
export PATH="/Users/user1/.local/bin:$PATH"

echo "🌍 Starting Cloudflare Tunnel..."
echo "Please wait for the secure public URL (it will look like: https://<random-words>.trycloudflare.com)"
echo "You can open this URL on your phone or any outside network."
echo ""
echo "Press Ctrl+C to stop the tunnel."
echo ""

# We use npx to run cloudflared without requiring a global install
npx -y cloudflared tunnel --url http://127.0.0.1:5173
