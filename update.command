#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo ""
echo "==================================================="
echo "  Nano Banana 3 Studio - Mise a jour securisee"
echo "==================================================="
echo ""
echo "[INFO] Vos travaux (outputs/) et votre cle (.env) sont preserves."
echo ""

if [ ! -d ".git" ]; then
  echo "[INFO] Ce dossier n'a pas ete installe via Git (archive ZIP)."
  echo ""
  echo "Pour mettre a jour sans rien perdre :"
  echo "  1. Telechargez la derniere Release ZIP sur GitHub."
  echo "  2. Decompressez-la dans un nouveau dossier."
  echo "  3. Copiez votre dossier outputs/ et votre fichier .env dans le nouveau dossier."
  echo "  4. Lancez ./start.command."
  echo ""
  read -r -p "Appuyez sur Entree pour fermer..."
  exit 0
fi

if ! command -v git >/dev/null 2>&1; then
  echo "[ERREUR] Git est introuvable."
  read -r -p "Appuyez sur Entree pour fermer..."
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "[ERREUR] Node.js / npm 20+ est requis."
  read -r -p "Appuyez sur Entree pour fermer..."
  exit 1
fi

echo "[1/3] Telechargement de la derniere version (git pull)..."
git pull --ff-only

echo ""
echo "[2/3] Mise a jour des dependances (npm install)..."
npm install

echo ""
echo "[3/3] Recompilation de production (npm run build)..."
npm run build

echo ""
echo "==================================================="
echo "  [OK] Mise a jour terminee ! Vos travaux sont intacts."
echo "  Vous pouvez maintenant relancer ./start.command."
echo "==================================================="
echo ""
read -r -p "Appuyez sur Entree pour fermer..."
