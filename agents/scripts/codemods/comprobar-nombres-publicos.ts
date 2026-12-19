/**
 * Comprobación de los NOMBRES PÚBLICOS: el conjunto de métodos que el plugin expone (la `action` de cada ruta con el
 * nombre de su clave o con el `nombre` que declare, más sus `variant` y las del `enProceso` del server) tiene que ser
 * EXACTAMENTE el mismo que el de las `ops` antes de la migración (el nombre público no cambia).
 *
 * Compara el `HEAD` (antes) con el árbol de trabajo (ahora), fichero a fichero.
 *
 * Uso: `node agents/scripts/codemods/comprobar-nombres-publicos.ts [--json]`
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import type { Miembro } from "./schemas.ts";

/** Los ficheros que pueden declarar rutas. */
const FICHEROS = execSync("git ls-files 'src/**/*.ts' 'tests/**/*.ts'", { encoding: "utf8" })
  .split("\n")
  .filter((f) => f.endsWith(".ts"));

/** El final del bloque que abre en `i`. */
function finDeBloque(src: string, i: number): number {
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return j;
    } else if (c === '"' || c === "'" || c === "`") {
      let k = j + 1;
      while (k < src.length && src[k] !== c) k += src[k] === "\\" ? 2 : 1;
      j = k;
    }
  }
  return src.length;
}

/** Los miembros de un bloque: cada uno con su comentario y su código (sólo los de primer nivel). */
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
      firma = /^(?:async\s+)?(?:\*\s*)?[A-Za-z_$][\w$]*\s*[(<]/.test(t) || /^[A-Za-z_$][\w$]*\s*,$/.test(t);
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

/** La línea de la firma de un miembro (la primera que no es comentario). */
function firmaDe(lineas: string[]): string {
  return lineas.find((l) => {
    const t = l.trim();
    return t !== "" && !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*");
  }) ?? "";
}

/** El nombre de la función de un miembro (o `null`). */
function nombreDe(miembro: Miembro): string | null {
  const firma = firmaDe(miembro.lineas).trim();
  const m = firma.match(/^(?:async\s+)?(?:\*\s*)?(?:function\s+)?([A-Za-z_$][\w$]*)\s*[(<]/) ?? firma.match(/^([A-Za-z_$][\w$]*)\s*,$/);
  return m ? m[1]! : null;
}

/** Los nombres que expone un fichero: las `ops` (antes) o las `action`/`variant`/`enProceso` (ahora). */
function nombresDe(src: string, antes: boolean): string[] {
  const out: string[] = [];
  const bloques = antes ? ["ops: {"] : ["action: {", "variant: {", "enProceso: {"];
  for (const marca of bloques) {
    let i = src.indexOf(marca);
    while (i !== -1) {
      const llave = src.indexOf("{", i);
      const fin = finDeBloque(src, llave);
      const bloque = src.slice(llave, fin + 1);
      if (antes) {
        for (const m of miembrosDe(src, llave, fin)) {
          const n = nombreDe(m);
          if (n) out.push(n);
        }
      } else if (marca === "action: {") {
        const declarado = /nombre:\s*"([^"]+)"/.exec(bloque);
        const m = bloque.match(/fn:\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/) ?? bloque.match(/fn:\s*([A-Za-z_$][\w$]*)\s*,/);
        const clave = claveDe(src, i);
        out.push(declarado ? declarado[1]! : (m ? m[1]! : clave));
      } else {
        for (const m of miembrosDe(src, llave, fin)) {
          const n = nombreDe(m);
          if (n) out.push(n);
        }
      }
      i = src.indexOf(marca, i + 1);
    }
  }
  return out;
}

/** La clave de la ruta que contiene la declaración que empieza en `i`. */
function claveDe(src: string, i: number): string {
  const antes = src.slice(0, i);
  const prefijo = antes.split("\n").pop()!;
  const sangria = prefijo.length - prefijo.trimStart().length;
  for (const linea of antes.split("\n").reverse()) {
    const m = linea.match(/^(\s*)(\w+): \{\s*$/);
    if (m && m[1]!.length === sangria - 2) return m[2]!;
  }
  return "?";
}

const faltan: string[] = [];
const sobran: string[] = [];
for (const f of FICHEROS) {
  let viejo = "";
  try {
    viejo = execSync(`git show HEAD:${f}`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    continue;
  }
  const antes = new Set(nombresDe(viejo, true));
  if (!antes.size) continue;
  const ahora = new Set(nombresDe(readFileSync(f, "utf8"), false));
  for (const n of antes) if (!ahora.has(n)) faltan.push(`${f}::${n}`);
  for (const n of ahora) if (!antes.has(n)) sobran.push(`${f}::${n}`);
}

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ faltan, sobran }, null, 2));
} else {
  for (const x of faltan) console.log(`FALTA (el nombre público desapareció): ${x}`);
  for (const x of sobran) console.log(`SOBRA (nombre público nuevo): ${x}`);
  console.log(`comprobar-nombres-publicos: ${faltan.length} falta(n) y ${sobran.length} sobra(n)`);
}
if (faltan.length) process.exit(1);
