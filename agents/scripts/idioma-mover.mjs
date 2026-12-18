/**
 * Mueve ficheros y ARREGLA las referencias (los importSpecifier, los `import()` dinamicos y las
 * rutas dentro de cadenas) USANDO EL AST: asi no se toca un texto que solo se parece a una ruta
 * (los escenarios de las pruebas, por ejemplo).
 *
 * Uso: `deno run -A agents/scripts/idioma-mover.mjs <plan.json>`
 * El plan es una lista de `{ desde, hasta }` con rutas relativas al repo.
 */
import ts from "typescript";
import { readFileSync, writeFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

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

const movidos = new Map();
for (const m of plan) movidos.set(m.desde, m.hasta);

/** De donde venia cada fichero (si se movio, su sitio viejo). */
const viejoDe = new Map();
for (const m of plan) viejoDe.set(m.hasta, m.desde);

/** Donde acaba un fichero (si se movio, su sitio nuevo; si no, el mismo). */
function destinoDe(rel) {
  if (movidos.has(rel)) return movidos.get(rel);
  for (const [desde, hasta] of movidos) {
    if (rel.startsWith(desde + "/")) return hasta + rel.slice(desde.length);
  }
  return rel;
}

/** Los especificadores de modulo de un fichero (con su posicion en el texto). */
function especificadores(sf) {
  const salida = [];
  const visitar = (nodo) => {
    if (ts.isImportDeclaration(nodo) || ts.isExportDeclaration(nodo)) {
      if (nodo.moduleSpecifier && ts.isStringLiteral(nodo.moduleSpecifier)) {
        salida.push(nodo.moduleSpecifier);
      }
    }
    if (ts.isImportEqualsDeclaration(nodo) && ts.isExternalModuleReference(nodo.moduleReference)) {
      if (ts.isStringLiteral(nodo.moduleReference.expression)) salida.push(nodo.moduleReference.expression);
    }
    if (ts.isCallExpression(nodo) && nodo.expression.kind === ts.SyntaxKind.ImportKeyword) {
      if (nodo.arguments.length === 1 && ts.isStringLiteral(nodo.arguments[0])) salida.push(nodo.arguments[0]);
    }
    if (ts.isCallExpression(nodo) && ts.isNewExpression(nodo.expression) && nodo.expression.expression.kind === ts.SyntaxKind.URL) {
      if (nodo.arguments.length > 0 && ts.isStringLiteral(nodo.arguments[0])) salida.push(nodo.arguments[0]);
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(sf);
  return salida;
}

/** Reescribe los especificadores de un fichero: los que apuntan a un fichero movido. */
function reescribir(fichero) {
  const ruta = join(raiz, fichero);
  const texto = readFileSync(ruta, "utf8");
  const dir = dirname(fichero);
  // Un fichero movido se resuelve desde su sitio VIEJO y se reescribe hacia el nuevo.
  const viejo = viejoDe.get(fichero);
  const dirViejo = viejo ? dirname(viejo) : dir;
  const sf = ts.createSourceFile(ruta, texto, ts.ScriptTarget.ES2022, true);
  const cambios = [];
  for (const lit of especificadores(sf)) {
    const spec = lit.text;
    if (!spec.startsWith("./") && !spec.startsWith("../")) continue;
    const absoluto = resolve(raiz, dirViejo, spec);
    const relativo = relative(raiz, absoluto).replace(/\\/g, "/");
    const destino = destinoDe(relativo);
    // Si el fichero no se movio y el destino tampoco, no hay nada que reescribir.
    if (destino === relativo && !viejo) continue;
    let nuevoSpec = relative(dir, destino).replace(/\\/g, "/");
    if (!nuevoSpec.startsWith(".")) nuevoSpec = `./${nuevoSpec}`;
    if (nuevoSpec === spec) continue;
    cambios.push({ inicio: lit.getStart(sf), fin: lit.getEnd(), texto: JSON.stringify(nuevoSpec) });
  }
  if (!cambios.length) return false;
  let salida = texto;
  for (const c of cambios.sort((x, y) => y.inicio - x.inicio)) {
    salida = salida.slice(0, c.inicio) + c.texto + salida.slice(c.fin);
  }
  writeFileSync(ruta, salida);
  return true;
}

let tocados = 0;
for (const f of ficheros(".")) {
  if (f.startsWith("node_modules/") || f.startsWith(".git/")) continue;
  if (!/\.(ts|mjs|js)$/.test(f)) continue;
  if (reescribir(f)) tocados++;
}
console.log(`[mover] ficheros con referencias reescritas: ${tocados}`);
