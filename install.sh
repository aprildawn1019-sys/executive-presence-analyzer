#!/usr/bin/env bash
# ──────────────────────────────────────────────────────────────
# Executive Presence Analyzer — One-Click Setup
# For macOS. Run once. Everything else happens in Claude Code.
# ──────────────────────────────────────────────────────────────
set -euo pipefail

# Where this script lives = project root
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

# ── Colors & helpers ──

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
BOLD='\033[1m'
DIM='\033[2m'
NC='\033[0m'

step()    { echo ""; echo -e "${BLUE}${BOLD}▸ $1${NC}"; }
ok()      { echo -e "  ${GREEN}✓${NC} $1"; }
warn()    { echo -e "  ${YELLOW}⚠${NC} $1"; }
fail()    { echo -e "  ${RED}✗${NC} $1"; }
explain() { echo -e "  ${DIM}$1${NC}"; }

spinner() {
  local pid=$1
  local msg=$2
  local chars="⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"
  local i=0
  while kill -0 "$pid" 2>/dev/null; do
    printf "\r  ${BLUE}%s${NC} %s" "${chars:$i:1}" "$msg"
    i=$(( (i + 1) % ${#chars} ))
    sleep 0.1
  done
  wait "$pid" 2>/dev/null
  local status=$?
  printf "\r"
  return $status
}

# ── Welcome ──

clear
echo ""
echo -e "${BOLD}╔══════════════════════════════════════════════════╗${NC}"
echo -e "${BOLD}║     Executive Presence Analyzer — Setup         ║${NC}"
echo -e "${BOLD}╚══════════════════════════════════════════════════╝${NC}"
echo ""
echo "  This will install everything you need to analyze videos."
echo "  It takes about 5–10 minutes depending on your internet."
echo "  You can grab a coffee — it handles everything."
echo ""

# ── Check macOS ──

if [[ "$(uname)" != "Darwin" ]]; then
  fail "This installer is for Mac only."
  exit 1
fi

# ── Xcode Command Line Tools ──

step "Checking for developer tools"
explain "These let your Mac compile software. Apple includes them free."

if xcode-select -p &>/dev/null; then
  ok "Developer tools already installed"
else
  echo "  Apple will ask you to install Command Line Tools."
  echo "  Click 'Install' in the popup, then wait for it to finish."
  echo ""
  xcode-select --install 2>/dev/null || true
  echo ""
  echo "  Press ENTER after the installation finishes..."
  read -r
  if ! xcode-select -p &>/dev/null; then
    fail "Developer tools not detected. Please install them and re-run this script."
    exit 1
  fi
  ok "Developer tools installed"
fi

# ── Homebrew ──

step "Checking for Homebrew"
explain "Homebrew is a tool that installs other tools. Like an app store for the terminal."

if command -v brew &>/dev/null; then
  ok "Homebrew already installed"
else
  echo "  Installing Homebrew (this may ask for your Mac password)..."
  echo ""
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

  # Add Homebrew to PATH for this session
  if [[ -f /opt/homebrew/bin/brew ]]; then
    eval "$(/opt/homebrew/bin/brew shellenv)"
  elif [[ -f /usr/local/bin/brew ]]; then
    eval "$(/usr/local/bin/brew shellenv)"
  fi

  if ! command -v brew &>/dev/null; then
    fail "Homebrew installation didn't complete. Please visit https://brew.sh and try manually."
    exit 1
  fi
  ok "Homebrew installed"
fi

# Make sure brew is on PATH (for existing installs that aren't sourced)
if [[ -f /opt/homebrew/bin/brew ]]; then
  eval "$(/opt/homebrew/bin/brew shellenv)"
elif [[ -f /usr/local/bin/brew ]]; then
  eval "$(/usr/local/bin/brew shellenv)"
fi

# ── ffmpeg ──

step "Checking for ffmpeg"
explain "ffmpeg processes video and audio files. It does all the media work."

if command -v ffmpeg &>/dev/null; then
  ok "ffmpeg already installed"
else
  echo "  Installing ffmpeg (this downloads ~50MB)..."
  brew install ffmpeg 2>&1 | tail -2
  if command -v ffmpeg &>/dev/null; then
    ok "ffmpeg installed"
  else
    fail "ffmpeg installation failed. Try running: brew install ffmpeg"
    exit 1
  fi
fi

# ── cmake ──

step "Checking for cmake"
explain "cmake builds the speech-to-text engine from source code."

if command -v cmake &>/dev/null; then
  ok "cmake already installed"
else
  echo "  Installing cmake..."
  brew install cmake 2>&1 | tail -2
  ok "cmake installed"
fi

# ── Node.js ──

step "Checking for Node.js"
explain "Node.js runs the analyzer. It's the engine behind the tool."

if command -v node &>/dev/null; then
  NODE_VER=$(node --version)
  NODE_MAJOR=$(echo "$NODE_VER" | sed 's/v//' | cut -d. -f1)
  if [[ "$NODE_MAJOR" -ge 18 ]]; then
    ok "Node.js $NODE_VER already installed"
  else
    echo "  Your Node.js ($NODE_VER) is too old. Installing a newer version..."
    brew install node 2>&1 | tail -2
    ok "Node.js $(node --version) installed"
  fi
else
  echo "  Installing Node.js..."
  brew install node 2>&1 | tail -2
  ok "Node.js $(node --version) installed"
fi

# ── Python 3.10+ ──

step "Checking for Python"
explain "Python runs the speaker detection. The tool needs version 3.10 or newer."

PYTHON=""
for candidate in python3.12 python3.11 python3.10 python3; do
  if command -v "$candidate" &>/dev/null; then
    ver=$("$candidate" --version 2>&1 | awk '{print $2}')
    major=$(echo "$ver" | cut -d. -f1)
    minor=$(echo "$ver" | cut -d. -f2)
    if [[ "$major" -ge 3 && "$minor" -ge 10 ]]; then
      PYTHON="$candidate"
      break
    fi
  fi
done

if [[ -z "$PYTHON" ]]; then
  echo "  Installing Python 3.11..."
  brew install python@3.11 2>&1 | tail -2
  # Find it after install
  for candidate in python3.12 python3.11 python3.10; do
    if command -v "$candidate" &>/dev/null; then
      PYTHON="$candidate"
      break
    fi
  done
  if [[ -z "$PYTHON" ]]; then
    # Homebrew sometimes puts it in a non-standard place
    if [[ -f "$(brew --prefix)/bin/python3.11" ]]; then
      PYTHON="$(brew --prefix)/bin/python3.11"
    else
      fail "Python installation didn't complete. Try: brew install python@3.11"
      exit 1
    fi
  fi
fi

ok "Python ($($PYTHON --version 2>&1))"

# ── Python virtual environment ──

step "Setting up Python environment"
explain "This creates an isolated space for the tool's Python packages so they don't interfere with anything else."

VENV_DIR=".venv"

if [[ -d "$VENV_DIR" ]]; then
  venv_ver=$("$VENV_DIR/bin/python3" --version 2>&1 | awk '{print $2}')
  venv_minor=$(echo "$venv_ver" | cut -d. -f2)
  if [[ "$venv_minor" -lt 10 ]]; then
    echo "  Recreating environment with newer Python..."
    rm -rf "$VENV_DIR"
    "$PYTHON" -m venv "$VENV_DIR"
  else
    ok "Environment already exists (Python $venv_ver)"
  fi
else
  "$PYTHON" -m venv "$VENV_DIR"
  ok "Environment created"
fi

source "$VENV_DIR/bin/activate"

# Remove onnxruntime-gpu if present (causes errors on Mac)
if pip show onnxruntime-gpu &>/dev/null 2>&1; then
  pip uninstall -y onnxruntime-gpu &>/dev/null
fi

# ── Python packages ──

step "Installing Python packages"
explain "This installs the speaker detection AI and audio processing tools. It's the biggest download (~2GB for PyTorch)."
echo "  This step takes a few minutes..."
echo ""

pip install --upgrade pip -q 2>&1

# Install with pinned versions to avoid incompatibilities
pip install "torch>=2.5,<2.6" "torchaudio>=2.5,<2.6" -q 2>&1 | grep -v "already satisfied" | tail -3 || true
ok "PyTorch installed"

pip install "pyannote.audio>=3.1,<4" -q 2>&1 | grep -v "already satisfied" | tail -3 || true
ok "Speaker detection (pyannote) installed"

pip install scipy -q 2>&1 | grep -v "already satisfied" | tail -1 || true
ok "Scientific computing (scipy) installed"

pip install "onnxruntime>=1.16" -q 2>&1 | grep -v "already satisfied" | tail -1 || true
ok "Neural network runtime installed"

# TTS packages (optional but install by default for simplicity)
pip install "kokoro-onnx>=0.3" soundfile -q 2>&1 | grep -v "already satisfied" | tail -1 || true
ok "Text-to-speech packages installed"

# Verify the critical import works
if "$VENV_DIR/bin/python3" -c "import pyannote.audio" 2>/dev/null; then
  ok "Speaker detection verified — imports correctly"
else
  warn "Speaker detection installed but import failed. This may resolve after a restart."
fi

# ── Node.js packages ──

step "Installing Node.js packages"
explain "These are the libraries the analyzer uses for AI analysis and audio processing."

npm install --no-fund --no-audit 2>&1 | tail -2
ok "Node.js packages installed"

# ── Whisper speech-to-text model ──

step "Downloading speech-to-text model"
explain "This downloads and compiles the Whisper AI model that converts speech to text."
explain "It's about 150MB and needs to compile — this takes 1–2 minutes."
echo ""

# Download base.en model non-interactively
# The nodejs-whisper download command is interactive, so we script around it
WHISPER_MODEL_DIR="node_modules/nodejs-whisper/cpp/whisper.cpp/models"
WHISPER_BIN_DIR="node_modules/nodejs-whisper/cpp/whisper.cpp/build/bin"

if [[ -f "$WHISPER_BIN_DIR/whisper-cli" ]] || [[ -f "$WHISPER_BIN_DIR/main" ]]; then
  ok "Whisper already compiled"
else
  echo "  Compiling speech-to-text engine..."
  cd node_modules/nodejs-whisper/cpp/whisper.cpp
  cmake -B build -DWHISPER_COREML=OFF 2>&1 | tail -2
  cmake --build build --config Release -j "$(sysctl -n hw.ncpu)" 2>&1 | tail -3
  cd "$SCRIPT_DIR"
  ok "Speech-to-text engine compiled"
fi

# Detect Apple Silicon for model selection
IS_APPLE_SILICON=false
if [[ "$(uname -m)" == "arm64" ]]; then
  IS_APPLE_SILICON=true
fi

MODELS_SCRIPT="node_modules/nodejs-whisper/cpp/whisper.cpp/models/download-ggml-model.sh"

# Always download base.en as fallback
if ls "$WHISPER_MODEL_DIR"/ggml-base.en* &>/dev/null 2>&1; then
  ok "base.en model already downloaded"
else
  echo "  Downloading base.en model (150MB)..."
  if [[ -f "$MODELS_SCRIPT" ]]; then
    bash "$MODELS_SCRIPT" base.en 2>&1 | tail -3
    ok "base.en model downloaded"
  else
    curl -L --progress-bar "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin" \
      -o "$WHISPER_MODEL_DIR/ggml-base.en.bin"
    ok "base.en model downloaded"
  fi
fi

# Apple Silicon: also download large-v3-turbo (default on M-series)
if [[ "$IS_APPLE_SILICON" == true ]]; then
  if ls "$WHISPER_MODEL_DIR"/ggml-large-v3-turbo* &>/dev/null 2>&1; then
    ok "large-v3-turbo model already downloaded (Apple Silicon default)"
  else
    echo "  Downloading large-v3-turbo model for Apple Silicon (1.5GB)..."
    explain "This is the best model for your Mac's hardware. It's a bigger download but much more accurate."
    if [[ -f "$MODELS_SCRIPT" ]]; then
      bash "$MODELS_SCRIPT" large-v3-turbo 2>&1 | tail -3
      ok "large-v3-turbo model downloaded"
    else
      curl -L --progress-bar "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin" \
        -o "$WHISPER_MODEL_DIR/ggml-large-v3-turbo.bin"
      ok "large-v3-turbo model downloaded"
    fi
  fi
else
  warn "Intel Mac detected — using base.en model (large-v3-turbo requires Apple Silicon)"
fi

# ── API Keys ──

step "Setting up your API keys"
explain "The tool needs two keys to work:"
explain "  1. Anthropic API key — powers the AI analysis (required)"
explain "  2. Hugging Face token — downloads the speaker detection model (required for multi-speaker videos)"
echo ""

# Create .env if missing
if [[ ! -f .env ]]; then
  cp .env.example .env
fi

# Source existing values
EXISTING_ANTHROPIC=""
EXISTING_HF=""
if [[ -f .env ]]; then
  EXISTING_ANTHROPIC=$(grep "^ANTHROPIC_API_KEY=" .env 2>/dev/null | cut -d= -f2- || true)
  EXISTING_HF=$(grep "^HUGGINGFACE_TOKEN=" .env 2>/dev/null | cut -d= -f2- || true)
fi

# Anthropic API Key
if [[ -n "$EXISTING_ANTHROPIC" ]]; then
  masked="${EXISTING_ANTHROPIC:0:7}...${EXISTING_ANTHROPIC: -4}"
  ok "Anthropic API key already set ($masked)"
else
  echo "  Your Anthropic API key powers the AI analysis."
  echo ""
  echo -e "  ${YELLOW}Cost note:${NC} The tool uses the Anthropic API, which costs approximately"
  echo "  \$0.02 per minute of video analyzed. This is separate from any Claude.ai"
  echo "  subscription. You need to purchase API credits at console.anthropic.com"
  echo "  before the tool will work."
  echo ""
  echo -e "  ${DIM}Get a key at: https://console.anthropic.com/settings/keys${NC}"
  echo -e "  ${DIM}It starts with 'sk-ant-'${NC}"
  echo ""
  while true; do
    read -rp "  Paste your Anthropic API key (or press ENTER to skip for now): " api_key
    if [[ -z "$api_key" ]]; then
      warn "Skipped — you'll need to add ANTHROPIC_API_KEY to .env before analyzing"
      break
    elif [[ "$api_key" == sk-ant-* ]]; then
      # Update .env
      if grep -q "^ANTHROPIC_API_KEY=" .env 2>/dev/null; then
        sed -i '' "s|^ANTHROPIC_API_KEY=.*|ANTHROPIC_API_KEY=$api_key|" .env
      else
        echo "ANTHROPIC_API_KEY=$api_key" >> .env
      fi
      ok "Anthropic API key saved"
      break
    else
      echo -e "  ${RED}That doesn't look right — it should start with 'sk-ant-'. Try again.${NC}"
    fi
  done
fi

echo ""

# Hugging Face Token
if [[ -n "$EXISTING_HF" ]]; then
  masked="${EXISTING_HF:0:5}...${EXISTING_HF: -4}"
  ok "Hugging Face token already set ($masked)"
else
  echo "  Your Hugging Face token downloads the speaker detection model."
  echo ""
  echo -e "  ${DIM}Get one at: https://huggingface.co/settings/tokens${NC}"
  echo -e "  ${DIM}It starts with 'hf_'${NC}"
  echo -e "  ${DIM}You also need to accept the model license at:${NC}"
  echo -e "  ${DIM}https://huggingface.co/pyannote/speaker-diarization-3.1${NC}"
  echo ""
  while true; do
    read -rp "  Paste your Hugging Face token (or press ENTER to skip): " hf_token
    if [[ -z "$hf_token" ]]; then
      warn "Skipped — you can still analyze single-speaker videos with --single"
      break
    elif [[ "$hf_token" == hf_* ]]; then
      if grep -q "^HUGGINGFACE_TOKEN=" .env 2>/dev/null; then
        sed -i '' "s|^HUGGINGFACE_TOKEN=.*|HUGGINGFACE_TOKEN=$hf_token|" .env
      else
        echo "HUGGINGFACE_TOKEN=$hf_token" >> .env
      fi
      ok "Hugging Face token saved"
      break
    else
      echo -e "  ${RED}That doesn't look right — it should start with 'hf_'. Try again.${NC}"
    fi
  done
fi

# ── Final verification ──

step "Verifying everything works"

PASS=0
FAIL=0

check() {
  if eval "$2" &>/dev/null 2>&1; then
    ok "$1"
    PASS=$((PASS + 1))
  else
    fail "$1"
    FAIL=$((FAIL + 1))
  fi
}

check "ffmpeg"                "command -v ffmpeg"
check "cmake"                 "command -v cmake"
check "Node.js"               "node --version"
check "Python 3.10+"          "$VENV_DIR/bin/python3 -c 'import sys; assert sys.version_info >= (3,10)'"
check "PyTorch"               "$VENV_DIR/bin/python3 -c 'import torch'"
check "Speaker detection"     "$VENV_DIR/bin/python3 -c 'import pyannote.audio'"
check "Whisper model"         "ls $WHISPER_MODEL_DIR/ggml-base.en* 2>/dev/null"
check "Node packages"         "test -d node_modules/@anthropic-ai"
check ".env file"             "test -f .env"

# ── Done ──

echo ""
echo -e "${BOLD}╔══════════════════════════════════════════════════╗${NC}"

if [[ "$FAIL" -eq 0 ]]; then
  echo -e "${BOLD}║  ${GREEN}✓ Setup complete! ${PASS}/${PASS} checks passed.${NC}${BOLD}            ║${NC}"
  echo -e "${BOLD}╚══════════════════════════════════════════════════╝${NC}"
  echo ""
  echo "  You're ready to go. Open Claude Code and analyze a video:"
  echo ""
  echo -e "  ${BOLD}node analyze.js --video ~/Downloads/your-video.mp4 --single --verbose${NC}"
  echo ""
  echo "  Options:"
  echo "    --single       Use for videos with one speaker (skips speaker detection)"
  echo "    --verbose      Shows progress as it runs"
  echo "    --context \"...\" Describe the setting (e.g. \"job interview\", \"keynote\")"
  echo "    --dry-run      Check that everything is working without processing a video"
  echo ""
  echo -e "  ${DIM}Your report will appear in the ./reports/ folder as an HTML file.${NC}"
  echo -e "  ${DIM}Open it in any browser to view your results.${NC}"
else
  echo -e "${BOLD}║  ${YELLOW}⚠ Setup mostly complete. ${PASS} passed, ${FAIL} failed.${NC}${BOLD}     ║${NC}"
  echo -e "${BOLD}╚══════════════════════════════════════════════════╝${NC}"
  echo ""
  echo "  Some checks failed (marked with ✗ above)."
  echo "  Fix those items, then run this script again."
fi

echo ""
