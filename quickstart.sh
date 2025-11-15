#!/bin/bash
# Quick start script for QueueCTL

echo "🚀 QueueCTL - Quick Start Guide"
echo "=================================="
echo ""

# Check Node.js
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js 14+ first."
    exit 1
fi

echo "✅ Node.js version: $(node --version)"
echo ""

# Install dependencies
echo "📦 Installing dependencies..."
npm install

if [ $? -ne 0 ]; then
    echo "❌ Failed to install dependencies"
    exit 1
fi

echo ""
echo "✅ Setup complete!"
echo ""
echo "📚 Next steps:"
echo "   1. Try enqueuing a job:"
echo "      node bin/queuectl.js enqueue '{\"command\":\"echo hello\"}'"
echo ""
echo "   2. Start a worker:"
echo "      node bin/queuectl.js worker start"
echo ""
echo "   3. Check status:"
echo "      node bin/queuectl.js status"
echo ""
echo "   4. Run tests:"
echo "      node tests/manual-test.js"
echo ""
echo "📖 For more info, see README.md"
