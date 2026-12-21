// Arma los .tgz de cada paquete para adjuntarlos a un GitHub Release del SDK.
// Las dependencias entre paquetes (@boardgames/*) se reescriben a la URL del
// .tgz en ese mismo release, así un juego instala todo sin npm registry:
//
//   "@boardgames/logic": "https://github.com/calli97/boardgame-sdk/releases/download/v0.1.0/boardgames-logic-0.1.0.tgz"
//
// Uso: node scripts/pack-release.mjs [tag]   (por defecto v<versión de protocol>)
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const REPO = process.env.SDK_REPO ?? "calli97/boardgame-sdk";
const pkgs = ["protocol", "logic", "testing", "react"];
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const version = read(join(root, "packages/protocol/package.json")).version;
const tag = process.argv[2] ?? "v" + version;
if (tag !== "v" + version) {
  console.error(`el tag ${tag} no coincide con la versión ${version} de los paquetes`);
  process.exit(1);
}
const out = join(root, "release");
// SDK_LOCAL=1: dependencias a los .tgz locales (file:), para probar juegos
// contra el SDK sin publicar el release.
const url = (name) =>
  process.env.SDK_LOCAL
    ? `file:${join(out, `boardgames-${name}-${version}.tgz`)}`
    : `https://github.com/${REPO}/releases/download/${tag}/boardgames-${name}-${version}.tgz`;
rmSync(out, { recursive: true, force: true });
mkdirSync(out);

for (const name of pkgs) {
  const dir = join(root, "packages", name);
  const pj = read(join(dir, "package.json"));
  if (pj.version !== version) throw new Error(`${pj.name} tiene versión ${pj.version}, esperaba ${version}`);
  if (!existsSync(join(dir, "dist"))) throw new Error(`falta ${name}/dist: corré npm run build`);
  const tmp = mkdtempSync(join(tmpdir(), "bg-pack-"));
  cpSync(join(dir, "dist"), join(tmp, "dist"), { recursive: true, filter: (p) => !p.endsWith(".test.js") && !p.endsWith(".test.d.ts") });
  if (existsSync(join(dir, "README.md"))) cpSync(join(dir, "README.md"), join(tmp, "README.md"));
  for (const field of ["dependencies", "peerDependencies"]) {
    for (const dep of Object.keys(pj[field] ?? {})) {
      if (dep.startsWith("@boardgames/") && field === "dependencies") pj[field][dep] = url(dep.slice("@boardgames/".length));
    }
  }
  delete pj.devDependencies;
  delete pj.scripts;
  writeFileSync(join(tmp, "package.json"), JSON.stringify(pj, null, 2) + "\n");
  execFileSync("npm", ["pack", "--silent", "--pack-destination", out], { cwd: tmp, stdio: ["ignore", "ignore", "ignore"] });
  rmSync(tmp, { recursive: true, force: true });
  console.log(`release/boardgames-${name}-${version}.tgz → ${url(name)}`);
}
