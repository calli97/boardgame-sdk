#!/usr/bin/env bash
# Prueba la plantilla contra el SDK local (sin release publicado): arma los
# .tgz con dependencias file:, copia template/ a una carpeta temporal, instala,
# y corre typecheck, tests, build y package.
#   KEEP=1 deja la carpeta temporal.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build >/dev/null
SDK_LOCAL=1 node scripts/pack-release.mjs >/dev/null
tmp="$(mktemp -d)"
cp -r template/. "$tmp/"
rel="$PWD/release"
node -e '
const fs = require("fs"); const p = process.argv[1] + "/package.json";
const pj = JSON.parse(fs.readFileSync(p, "utf8"));
for (const f of ["dependencies", "devDependencies"]) for (const d of Object.keys(pj[f] || {}))
  if (d.startsWith("@boardgames/")) pj[f][d] = "file:" + process.argv[2] + "/" + d.replace("@boardgames/", "boardgames-") + "-0.3.0.tgz";
fs.writeFileSync(p, JSON.stringify(pj, null, 2));
' "$tmp" "$rel"
cd "$tmp"
npm install --no-audit --no-fund --silent
npm run typecheck
npm test
npm run build
node scripts/package.mjs
unzip -l ./*-boardgame-*.zip
echo "plantilla OK ($tmp)"
[[ -n "${KEEP:-}" ]] || rm -rf "$tmp"
