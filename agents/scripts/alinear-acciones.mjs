/**
 * Alinea el NOMBRE de la funcion de cada accion de plugin con la CLAVE de su ruta.
 *
 * El nombre de la accion es el CONTRATO del plugin (la clave de la ruta y el nombre con el que
 * el consumidor llama al metodo): por eso el detector de operaciones (`tools/detect-ops.mjs`)
 * exige que coincidan, salvo que la accion declare `nombre`.
 *
 * En esta ola solo se renombran las claves listadas en el plan (los archivos y los errores);
 * el resto de las acciones conservan su clave, asi que su funcion vuelve a su nombre.
 *
 * Uso: `deno run -A agents/scripts/idioma-alinear-acciones.mjs`
 */
import ts from "typescript";
import { readFileSync, writeFileSync } from "node:fs";

const raiz = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
const CARPETAS = ["src/03-plugins"];

/** Las acciones: los métodos de un path (la accion principal y sus variantes). */
function esPathDef(nodo) {
  if (!nodo || !ts.isPropertyAssignment(nodo)) return false;
  const nombre = nodo.name.getText();
  if (!["paths", "irregularPaths", "rootPaths"].includes(nombre)) return false;
  if (!ts.isObjectLiteralExpression(nodo.initializer)) return false;
  return nodo.initializer.properties.some((p) => ts.isPropertyAssignment(p) && ts.isObjectLiteralExpression(p.initializer) &&
    p.initializer.properties.some((q) => ts.isPropertyAssignment(q) && q.name.getText() === "action"));
}

/** Los bloques de accion de un path: su clave y su funcion. */
function accionesDePath(nodo) {
  const salida = [];
  if (!ts.isObjectLiteralExpression(nodo.initializer)) return salida;
  for (const p of nodo.initializer.properties) {
    if (!ts.isPropertyAssignment(p)) continue;
    const clave = p.name.getText();
    if (!ts.isObjectLiteralExpression(p.initializer)) continue;
    for (const q of p.initializer.properties) {
      if (!ts.isPropertyAssignment(q) || q.name.getText() !== "action") continue;
      if (!ts.isObjectLiteralExpression(q.initializer)) continue;
      for (const a of q.initializer.properties) {
        if (!ts.isPropertyAssignment(a) || a.name.getText() !== "fn") continue;
        const fn = a.initializer;
        if (ts.isFunctionExpression(fn) && fn.name && ts.isIdentifier(fn.name)) {
          salida.push({ clave, nombre: fn.name.text, nodo: fn.name });
        }
      }
    }
  }
  return salida;
}

let tocados = 0;
let renombradas = 0;
for (const carpeta of CARPETAS) {
  const pila = [`${raiz}/${carpeta}`];
  while (pila.length) {
    const dir = pila.pop();
    for (const e of Deno.readDirSync(dir)) {
      const ruta = `${dir}/${e.name}`;
      if (e.isDirectory) {
        pila.push(ruta);
        continue;
      }
      if (!e.name.endsWith(".ts")) continue;
      const texto = readFileSync(ruta, "utf8");
      const sf = ts.createSourceFile(ruta, texto, ts.ScriptTarget.ES2022, true);
      const cambios = [];
      const visitar = (nodo) => {
        if (esPathDef(nodo)) {
          for (const a of accionesDePath(nodo)) {
            if (a.nombre === a.clave) continue;
            cambios.push({ inicio: a.nodo.getStart(sf), fin: a.nodo.getEnd(), texto: a.clave });
          }
        }
        ts.forEachChild(nodo, visitar);
      };
      visitar(sf);
      if (!cambios.length) continue;
      let salida = texto;
      for (const c of cambios.sort((x, y) => y.inicio - x.inicio)) {
        salida = salida.slice(0, c.inicio) + c.texto + salida.slice(c.fin);
      }
      writeFileSync(ruta, salida);
      tocados++;
      renombradas += cambios.length;
    }
  }
}
console.log(`ficheros con acciones alineadas: ${tocados} (${renombradas} acciones)`);
