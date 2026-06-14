#!/bin/bash
echo "========================================================"
echo "Aether Cloud - Installer Builder (macOS)"
echo "========================================================"
echo ""

if ! command -v node &> /dev/null; then
    echo "[FEHLER] Node.js ist nicht installiert! Bitte laden Sie Node.js herunter: https://nodejs.org/"
    exit 1
fi

echo "[1/3] Installiere Abhaengigkeiten..."
npm install --ignore-scripts

echo "[2/3] Baue macOS .dmg Installer..."
npm run build:mac

echo ""
echo "[3/3] FERTIG!"
echo "Der Installer befindet sich im Ordner 'dist'."
