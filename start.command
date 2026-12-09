#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

PORT="${PORT:-3001}"
if [ -f ".env" ]; then
  ENV_PORT=$(grep -E '^PORT=' .env | cut -d'=' -f2- | tr -d '[:space:]' || true)
  if [ -n "$ENV_PORT" ]; then
    PORT="$ENV_PORT"
  fi
fi

echo ""
echo "============================================="
echo "  Nano Banana 3 Studio - Lanceur macOS/Linux"
echo "============================================="
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "[ERREUR] Node.js 20+ est requis."
  echo "Installez-le depuis https://nodejs.org/ (ou: brew install node)"
  read -r -p "Appuyez sur Entree pour fermer..."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "[INFO] Installation des dependances (premier lancement)..."
  npm install
fi

if [ ! -f "dist/index.html" ] || [ ! -f "dist-server/server/index.js" ]; then
  echo "[INFO] Compilation de l'application..."
  npm run build
fi

echo "[INFO] Demarrage sur http://localhost:${PORT}"
echo "[INFO] Images enregistrees automatiquement dans : $(pwd)/outputs"
echo "[INFO] Fermez cette fenetre (ou Ctrl+C) pour arreter."
echo ""

(sleep 2 && (open "http://localhost:${PORT}" 2>/dev/null || xdg-open "http://localhost:${PORT}" 2>/dev/null || true)) &

node dist-server/server/index.js
