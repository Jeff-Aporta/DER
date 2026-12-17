/**
 * Reescribe el bloque de ALIAS de compatibilidad: cada alias lleva su propio JSDoc `@deprecated`
 * (lo que pide el guardián de jsdoc) y el detector de exports muertos lo reconoce (no es código muerto:
 * su consumidor está fuera del repo).
 *
 * Uso: `deno run -A agents/scripts/idioma-alias-jsdoc.mjs`
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const raiz = new URL("../../", import.meta.url);
const ruta = (p) => decodeURIComponent(new URL(p, raiz).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

const ficheros = execSync("git ls-files 'src/*.ts'", { encoding: "utf8" }).trim().split("\n").filter(Boolean);
let tocados = 0;
for (const f of ficheros) {
  const rutaFichero = ruta(f);
  let texto;
  try {
    texto = readFileSync(rutaFichero, "utf8");
  } catch {
    continue;
  }
  const marca = "/* Alias de compatibilidad";
  const i = texto.indexOf(marca);
  if (i === -1) continue;
  const bloque = texto.slice(i);
  const nuevo = bloque.replace(
    /^export (const|type) (\w+) = (\w+);$/gm,
    (_m, clase, viejo, nuevoNombre) =>
      `/** @deprecated Renombrado a \`${nuevoNombre}\` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */\nexport ${clase} ${viejo} = ${nuevoNombre};`,
  );
  writeFileSync(rutaFichero, texto.slice(0, i) + nuevo);
  tocados++;
}
console.log(`ficheros con alias reescritos: ${tocados}`);
