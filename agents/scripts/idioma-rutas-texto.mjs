/**
 * Reemplaza en el TEXTO (documentacion, comentarios y cadenas) las rutas de los ficheros que se
 * han movido: el plan es una lista de `{ desde, hasta }`.
 *
 * Uso: `deno run -A agents/scripts/idioma-rutas-texto.mjs <plan.json>`
 */
import { readFileSync, writeFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

const raiz = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
const plan = JSON.parse(Deno.readTextFileSync(resolve(Deno.cwd(), Deno.args[0])));

function* ficheros(dir) {
  if (!existsSync(join(raiz, dir))) return;
  for (const e of readdirSync(join(raiz, dir))) {
    if (e.startsWith(".")) continue;
    const p = join(dir, e);
    const s = statSync(join(raiz, p));
    if (s.isDirectory()) yield* ficheros(p);
    else yield p;
  }
}

let tocados = 0;
for (const f of ficheros(".")) {
  if (f.startsWith("node_modules/") || f.startsWith(".git/")) continue;
  if (!/\.(ts|mjs|js|json|md|html)$/.test(f)) continue;
  let texto = readFileSync(join(raiz, f), "utf8");
  const original = texto;
  for (const m of plan) {
    texto = texto.split(m.desde).join(m.hasta);
  }
  if (texto !== original) {
    writeFileSync(join(raiz, f), texto);
    tocados++;
  }
}
console.log(`[rutas-texto] ficheros con rutas actualizadas: ${tocados}`);
