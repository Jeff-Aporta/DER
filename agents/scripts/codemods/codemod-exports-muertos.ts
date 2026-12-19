/**
 * Codemod `exports-muertos`: deja el repo DER sin exports muertos.
 *
 * Qué hace (por cada hallazgo del detector `exports-muertos`):
 *  - si el símbolo se usa en su propio fichero → le QUITA la palabra `export` (sigue siendo código,
 *    pero deja de ser API);
 *  - si no lo usa nadie → lo BORRA (declaración y su comentario de documentación);
 *  - y limpia los barrels: si un `export { X } from "..."` reexportaba un símbolo muerto, lo quita
 *    (si la lista se queda vacía, borra la sentencia entera).
 *
 * Uso:
 *   deno task codemod:exports                       → informe de lo que haría (dry-run)
 *   deno task codemod:exports -- --aplicar          → lo aplica
 */
import { detectar } from "../auditoria/detector-exports-muertos.ts";
import { leer, listarFicheros } from "../auditoria/lib.ts";
import { writeFileSync } from "node:fs";

/** Fin de una declaración que empieza en `pos` (devuelve el índice DESPUÉS del final). */
export function finDeDeclaracion(texto: string, pos: number): number {
  const resto = texto.slice(pos);
  const cabecera =
    /^(?:export\s+)?(?:declare\s+)?(?:async\s+)?(function|class|const|let|var|type|interface|enum)\b/.exec(
      resto,
    );
  if (!cabecera) return pos;
  const clase = cabecera[1];
  if (clase === "function" || clase === "class") {
    // La firma puede tener paréntesis y Angle: se busca la llave del cuerpo y se empareja.
    let i = pos + cabecera[0].length;
    let prof = 0;
    let llave = -1;
    while (i < texto.length) {
      const c = texto[i];
      if (c === "(" || c === "[" || c === "<") prof++;
      else if (c === ")" || c === "]" || c === ">") prof--;
      else if (c === "{" && prof <= 0) {
        llave = i;
        break;
      } else if (c === ";" && prof <= 0) break;
      i++;
    }
    if (llave < 0) return pos;
    let profundidad = 0;
    for (let j = llave; j < texto.length; j++) {
      const c = texto[j];
      if (c === "{") profundidad++;
      else if (c === "}") {
        profundidad--;
        if (profundidad === 0) return j + 1;
      }
    }
    return texto.length;
  }
  // const / let / var / type / interface / enum: hasta el final de la sentencia.
  let prof = 0;
  for (let i = pos + cabecera[0].length; i < texto.length; i++) {
    const c = texto[i];
    if (c === "(" || c === "[" || c === "{") prof++;
    else if (c === ")" || c === "]" || c === "}") prof--;
    else if (prof <= 0 && c === ";") return i + 1;
    else if (prof <= 0 && c === "\n") {
      const prev = texto[i - 1] ?? "";
      const sig = texto[i + 1] ?? "";
      if (!"=|,&<>:(".includes(prev) && !"=|,&".includes(sig)) return i;
    }
  }
  return texto.length;
}

/** El comentario de documentación que precede a la declaración (si lo hay): devuelve su inicio. */
export function inicioDelComentario(texto: string, pos: number): number {
  let i = pos;
  while (i > 0) {
    const anterior = texto.slice(0, i).replace(/\s+$/, "");
    if (anterior.endsWith("*/")) {
      const inicio = anterior.lastIndexOf("/**");
      const inicio2 = anterior.lastIndexOf("/*");
      const desde = inicio >= 0 ? inicio : inicio2;
      if (desde < 0) return i;
      return desde;
    }
    const lineas = anterior.split("\n");
    const ultima = lineas[lineas.length - 1]!.trim();
    if (ultima.startsWith("//")) {
      i = anterior.length;
      continue;
    }
    return i;
  }
  return i;
}

/** Offset (índice) del principio de una línea (1-based). */
export function offsetDeLinea(texto: string, linea: number): number {
  let offset = 0;
  for (let i = 1; i < linea; i++) {
    const fin = texto.indexOf("\n", offset);
    if (fin < 0) return texto.length;
    offset = fin + 1;
  }
  return offset;
}

/** Quita un nombre de un `export { ... }` (con `from` o sin él): si la lista queda vacía, borra la sentencia. */
export function limpiarReexport(texto: string, nombre: string): string {
  const re = /export\s*(?:type\s*)?\{([^}]*)\}\s*(from\s*(["'][^"']+["'])\s*)?;/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto)) !== null) {
    const partes = m[1]!.split(",").map((p) => p.trim()).filter((p) => p.length > 0);
    const queda = partes.filter((p) => {
      const origen = p.split(/\s+as\s+/)[0]!.trim().replace(/^type\s+/, "");
      return origen !== nombre;
    });
    if (queda.length === partes.length) continue;
    if (queda.length === 0) {
      const desde = m.index;
      const hasta = m.index + m[0].length;
      return texto.slice(0, desde) + texto.slice(hasta).replace(/^\n/, "");
    }
    const sufijo = m[2] ? ` from ${m[3]!}` : "";
    return texto.slice(0, m.index) + `export { ${queda.join(", ")} }${sufijo};` +
      texto.slice(m.index + m[0].length);
  }
  return texto;
}

/**
 * Aplica los fixes de un repo.
 *
 * @param {string} raiz
 * @param {boolean} escribir
 * @param {string} [raizVPS] raíz del árbol de repos consumidores (por defecto, la de la máquina)
 * @returns {{hechos: string[], archivos: string[]}}
 */
export function aplicarCambios(raiz: string, escribir: boolean, raizVPS?: string): { hechos: string[]; archivos: string[] } {
  const r = detectar(raizVPS === undefined ? { raiz } : { raiz, raizVPS });
  const hechos: string[] = [];
  const archivos = new Set<string>();
  const porFichero = new Map<string, typeof r.hallazgos>();
  for (const h of r.hallazgos) {
    if (!porFichero.has(h.fichero)) porFichero.set(h.fichero, []);
    porFichero.get(h.fichero)!.push(h);
  }
  const nuevosTextos = new Map<string, string>();
  for (const [fichero, hallazgos] of porFichero) {
    const ruta = `${raiz}/${fichero}`;
    let texto = nuevosTextos.get(fichero) ?? leer(ruta);
    // De atrás hacia delante: las posiciones no se mueven al editar antes.
    const ordenados = [...hallazgos].sort((a, b) => b.linea - a.linea);
    for (const h of ordenados) {
      const lineas = texto.split("\n");
      const idx = h.linea - 1;
      const linea = lineas[idx] ?? "";
      if (
        !new RegExp(
          `export\\s+(?:declare\\s+)?(?:async\\s+)?(?:const|let|var|function|class|type|interface|enum)\\s+${h.detalle}\\b`,
        ).test(linea)
      ) {
        continue;
      }
      if (h.uso === "propio") {
        lineas[idx] = linea.replace(/^(\s*)export\s+/, "$1");
        texto = lineas.join("\n");
        hechos.push(`${fichero}:${h.linea} · '${h.detalle}' pierde el export`);
      } else {
        const pos = offsetDeLinea(texto, h.linea);
        const inicio = inicioDelComentario(texto, pos);
        const fin = finDeDeclaracion(texto, pos);
        texto = texto.slice(0, inicio) + texto.slice(fin).replace(/^\n/, "");
        hechos.push(`${fichero}:${h.linea} · '${h.detalle}' se borra`);
      }
      archivos.add(fichero);
    }
    nuevosTextos.set(fichero, texto);
  }
  // Los barrels: si reexportaban un símbolo muerto, fuera (en TODOS los ficheros del repo).
  const muertos = new Set(r.hallazgos.map((h) => h.detalle));
  const todos = new Set(nuevosTextos.keys());
  for (const f of listarFicheros(raiz, [".ts", ".tsx", ".mts", ".js", ".mjs"])) {
    const rel = f.slice(raiz.length + 1).replace(/\\/g, "/");
    if (!/(^|\/)src\//.test(rel) && !/(^|\/)labs\//.test(rel) && !rel.endsWith("index.ts")) continue;
    todos.add(rel);
  }
  for (const fichero of todos) {
    const texto = nuevosTextos.get(fichero) ?? leer(`${raiz}/${fichero}`);
    let nuevo = texto;
    for (const nombre of muertos) nuevo = limpiarReexport(nuevo, nombre!);
    if (nuevo !== texto) {
      archivos.add(fichero);
      hechos.push(`${fichero} · barrels ajustados`);
      nuevosTextos.set(fichero, nuevo);
    }
  }
  if (escribir) {
    for (const [fichero, texto] of nuevosTextos) {
      writeFileSync(`${raiz}/${fichero}`, texto);
    }
  }
  return { hechos, archivos: [...archivos] };
}

/** Punto de entrada de CLI. */
function main() {
  const raiz = new URL("../../../", import.meta.url).pathname.replace(/\/$/, "");
  const escribir = Deno.args.includes("--aplicar");
  const { hechos, archivos } = aplicarCambios(raiz, escribir);
  console.log(
    `${escribir ? "APLICADO" : "DRY-RUN"}: ${hechos.length} cambios en ${archivos.length} ficheros`,
  );
  for (const h of hechos) console.log(`  ${h}`);
}

if (import.meta.main) main();
