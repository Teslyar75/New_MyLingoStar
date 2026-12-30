#!/usr/bin/env bash
# Веб-сборка MyLingoStar для «Мобильного модуля» Star Typing: ./build-module.sh <папка>  →  <папка>/mobile-module
# Один и тот же результат кладут в десктоп (stamina/mobile_module/bundle), на сайт (frontend/public) и в ядро GO.
set -euo pipefail
out=$(mkdir -p "$1" && cd "$1" && pwd); cd "$(dirname "$0")"
[ -d node_modules ] || npm ci --no-audit --no-fund
rm -rf dist-module
MSYS_NO_PATHCONV=1 MYLINGO_MODULE_BASE_URL=/mobile-module EXPO_PUBLIC_API_URL=/ CI=1 npx expo export --platform web --output-dir dist-module
# Папки node_modules и vendor теряются в .gitignore и при скачивании ядра Go: кладём файлы в assets/libs.
mkdir -p dist-module/assets/libs
find dist-module/assets/node_modules -type f | while read -r f; do
  [ ! -e "dist-module/assets/libs/$(basename "$f")" ] || { echo "два файла с именем $(basename "$f")" >&2; exit 1; }
  mv "$f" dist-module/assets/libs/
done
rm -rf dist-module/assets/node_modules
grep -rl "assets/node_modules/" dist-module/_expo | xargs -r sed -i -E "s#mobile-module/assets/node_modules/[^\"']*/([^/\"']+)#mobile-module/assets/libs/\\1#g"
! grep -rq "mobile-module/assets/node_modules/" dist-module
rm -rf "$out/mobile-module"
cp -r dist-module "$out/mobile-module"
