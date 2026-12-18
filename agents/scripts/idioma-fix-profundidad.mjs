/**
 * Corrige la PROFUNDIDAD de las rutas relativas de un fichero que se ha movido: al bajar un
 * nivel, un `new URL("../../", import.meta.url)` (la raiz del repo) necesita un `..` mas.
 *
 * Solo se tocan las rutas RELATIVAS al propio fichero (las `new URL(..., import.meta.url)`): los
 * textos que son datos de una prueba (una cadena que parece una ruta) no se tocan.
 *
 * Uso: `deno run -A agents/scripts/idioma-fix-profundidad.mjs <plan.json>`
 */
import ts from "typescript";
import { readFileSync, writeFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const raiz = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
const plan = JSON.parse(Deno.readTextFileSync(resolve(Deno.cwd(), Deno.args[0])));

/** Los ficheros movidos: de donde vienen y donde estan. */
const movimientos = new Map(plan.map((m) => [m.hasta, m.desde]));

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

/** Las rutas `new URL("...", import.meta.url)` de un fichero. */
function rutasDelFichero(sf) {
  const salida = [];
  const visitar = (nodo) => {
    if (
      ts.isNewExpression(nodo) && ts.isIdentifier(nodo.expression) && nodo.expression.text === "URL" &&
      nodo.arguments.length === 2 && ts.isStringLiteral(nodo.arguments[0]) &&
      ts.isPropertyAccessExpression(nodo.arguments[1]) && nodo.arguments[1].name.text === "url"
    ) {
      salida.push(nodo.arguments[0]);
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(sf);
  return salida;
}

let tocados = 0;
for (const f of ficheros(".")) {
  const viejo = movimientos.get(f);
  if (!viejo) continue;
  const ruta = join(raiz, f);
  const texto = readFileSync(ruta, "utf8");
  const dirNuevo = dirname(f);
  const dirViejo = dirname(viejo);
  const sf = ts.createSourceFile(ruta, texto, ts.ScriptTarget.ES2022, true);
  const cambios = [];
  for (const lit of rutasDelFichero(sf)) {
    const spec = lit.text;
    if (!spec.startsWith("./") && !spec.startsWith("../")) continue;
    const objetivo = resolve(raiz, dirViejo, spec);
    let nuevo = relative(dirNuevo, objetivo).replace(/\\/g, "/");
    if (!nuevo.startsWith(".")) nuevo = `./${nuevo}`;
    if (nuevo === spec) continue;
    cambios.push({ inicio: lit.getStart(sf), fin: lit.getEnd(), texto: JSON.stringify(nuevo) });
  }
  if (!cambios.length) continue;
  let salida = texto;
  for (const c of cambios.sort((x, y) => y.inicio - x.inicio)) {
    salida = salida.slice(0, c.inicio) + c.texto + salida.slice(c.fin);
  }
  writeFileSync(ruta, salida);
  tocados++;
}
console.log(`[profundidad] ficheros con rutas ajustadas: ${tocados}`);
