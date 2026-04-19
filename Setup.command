#!/usr/bin/env bash
# ──────────────────────────────────────────────────────────────
# Double-click this file in Finder to set up the analyzer.
# It opens Terminal and runs the installer automatically.
# ──────────────────────────────────────────────────────────────

# Navigate to the folder this file lives in
cd "$(dirname "$0")"

echo ""
echo "Starting Executive Presence Analyzer setup..."
echo "This window will stay open so you can see the progress."
echo ""

# Run the installer
bash ./install.sh

# Keep the window open so the user can read the output
echo ""
echo "────────────────────────────────────────────────"
echo "You can close this window now."
echo "────────────────────────────────────────────────"
echo ""
read -rp "Press ENTER to close..."
