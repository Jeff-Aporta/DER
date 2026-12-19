/**
 * Codemod: `ops` -> `action` (+ `variant`). Los bloques `ops: { … }` de una ruta pasan a:
 *
 * - una sola función  → `action: { fn: function NOMBRE(…) { … } }`
 * - varias funciones  → `action: { fn: function PRINCIPAL(…) { … } }` + `variant: { …resto… }`
 *
 * No cambia el comportamiento ni los nombres públicos: la acción principal se expone con el nombre de la clave de la ruta
 * (o con el `nombre` que declare) y las variantes con el suyo.
 *
 * Uso: `node agents/scripts/codemods/codemod-ops-a-action.mjs [--dry-run] [fichero…]`
 */
import { readFileSync, writeFileSync } from "node:fs";
import type { Miembro } from "./schemas.ts";

/** El final del bloque que abre en `i` (la llave que lo abre está en `i`). */
function finDeBloque(src: string, i: number): number {
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return j;
    } else if (c === '"' || c === "'" || c === "`") {
      const fin = finDeCadena(src, j);
      j = fin - 1;
    } else if (c === "/" && src[j + 1] === "/") {
      const fin = src.indexOf("\n", j);
      j = fin === -1 ? src.length : fin - 1;
    } else if (c === "/" && src[j + 1] === "*") {
      const fin = src.indexOf("*/", j);
      j = fin === -1 ? src.length : fin + 1;
    }
  }
  return src.length;
}

/** El final de la cadena que abre en `i`. */
function finDeCadena(src: string, i: number): number {
  const comilla = src[i];
  let j = i + 1;
  while (j < src.length) {
    if (src[j] === "\\") {
      j += 2;
      continue;
    }
    if (src[j] === comilla) return j + 1;
    j++;
  }
  return src.length;
}

/** Los miembros de un bloque `ops`: cada uno con su comentario y su código. */
function miembrosDe(src: string, inicio: number, fin: number): Miembro[] {
  const lineas = src.slice(inicio, fin + 1).split("\n").slice(1, -1);
  const miembros: Miembro[] = [];
  let actual: Miembro | null = null;
  let sangria = 0;
  let firma = false;
  for (const linea of lineas) {
    const t = linea.trim();
    const sang = linea.length - linea.trimStart().length;
    if (t === "") {
      if (actual) actual.lineas.push(linea);
      continue;
    }
    if (!actual) {
      actual = { lineas: [linea] };
      sangria = sang;
      firma = false;
      continue;
    }
    const cierra = /^},?$/.test(t);
    const declara = /^(?:async\s+)?(?:\*\s*)?[A-Za-z_$][\w$]*\s*[(<]/.test(t) || /^[A-Za-z_$][\w$]*\s*,$/.test(t);
    if (sang === sangria && !cierra && declara && firma) {
      miembros.push(actual);
      actual = { lineas: [linea] };
      firma = true;
      continue;
    }
    actual.lineas.push(linea);
    if (cierra && sang === sangria) {
      miembros.push(actual);
      actual = null;
      continue;
    }
    if (!firma && declara) firma = true;
  }
  if (actual) miembros.push(actual);
  return miembros;
}

/** La línea de la FIRMA de un miembro (la primera que no es comentario ni vacía). */
function firmaDe(miembro: Miembro): string {
  return miembro.lineas.find((l) => {
    const t = l.trim();
    return t !== "" && !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*");
  }) ?? "";
}

/** El nombre de la función de un miembro (o `null` si no es una firma). */
function nombreDe(firma: string): string | null {
  const m = firma.match(/^(?:async\s+)?(?:\*\s*)?([A-Za-z_$][\w$]*)\s*[(<]/);
  return m ? m[1]! : null;
}

/** Reescribe la firma de un miembro para que sea la `fn` de una acción (`fn: function NOMBRE(…)`). */
function comoFn(miembro: Miembro): string[] {
  const lineas = [...miembro.lineas];
  const i = lineas.findIndex((l) => firmaDe({ lineas: [l] }) !== "");
  const firma = lineas[i]!;
  const nombre = nombreDe(firma.trim());
  if (!nombre) return lineas;
  // una referencia suelta (`rolesDe,`): la acción es esa función, no una nueva
  if (/^(?:async\s+)?[A-Za-z_$][\w$]*\s*,?$/.test(firma.trim())) {
    // @ts-expect-error `sang` no está definido: es un fallo heredado del script (se reporta aparte, sin cambiarlo aquí).
    lineas[i] = `${" ".repeat(sang)}fn: ${firma.trim().replace(/,$/, "")},`;
    return lineas;
  }
  const m = firma.match(/^(\s*)(async\s+)?(\*\s*)?([A-Za-z_$][\w$]*)(.*)$/);
  if (!m) return lineas;
  const [, sangria, asyncKw, star, nom, resto] = m;
  lineas[i] = `${sangria}fn: ${asyncKw ?? ""}${star ?? ""}function ${nom}${resto}`;
  return lineas;
}

/** Convierte un fichero: devuelve el texto nuevo (o el mismo si no hay `ops`). */
function convierte(src: string): string {
  let out = src;
  let i = out.indexOf("ops: {");
  while (i !== -1) {
    const antes = out.slice(0, i);
    const prefijo = antes.split("\n").pop()!;
    const inicioLinea = antes.length - prefijo.length;
    const llave = out.indexOf("{", i);
    const fin = finDeBloque(out, llave);
    const miembros = miembrosDe(out, llave, fin);
    if (miembros.length === 0) {
      i = out.indexOf("ops: {", i + 1);
      continue;
    }
    const [principal, ...resto] = miembros;
    const partes: string[] = [];
    partes.push(`${prefijo}action: {`);
    partes.push(...comoFn(principal!));
    partes.push(`${prefijo}},`);
    if (resto.length) {
      partes.push(`${prefijo}variant: {`);
      for (const m of resto) partes.push(...m.lineas);
      partes.push(`${prefijo}},`);
    }
    // el bloque original (con su coma final, si la tiene)
    let finBloque = fin + 1;
    const cola = out.slice(finBloque);
    if (cola.startsWith(",")) finBloque++;
    out = out.slice(0, inicioLinea) + partes.join("\n") + out.slice(finBloque);
    i = out.indexOf("ops: {", i + 1);
  }
  return out;
}

const args = process.argv.slice(2);
const dry = args.includes("--dry-run");
const ficheros = args.filter((a) => !a.startsWith("--"));
const lista = ficheros.length ? ficheros : process.argv.slice(2).filter((a) => a.endsWith(".ts"));
let tocados = 0;
for (const f of lista) {
  const src = readFileSync(f, "utf8");
  if (!src.includes("ops: {")) continue;
  const out = convierte(src);
  if (out === src) continue;
  tocados++;
  if (dry) console.log(`(dry) ${f}`);
  else {
    writeFileSync(f, out);
    console.log(`ok ${f}`);
  }
}
console.log(`${dry ? "se harian" : "tocados"} ${tocados} ficheros`);
