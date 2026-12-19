/**
 * Formato del informe de auditoría: pantalla, JSON y Markdown (`agents/notas/auditoria-linea-base.md`).
 *
 * @module
 */
import { formatear } from "./lib.ts";
import type { Informe, ResultadoDetector } from "./schemas.ts";

/** Máximo de hallazgos que se detallan por detector en pantalla. */
const MAX_LINEAS = 12;

/** Detectores que BLOQUEAN el gate (los vigila una prueba en `tests/arch/`). */
export const BLOQUEANTES = new Set(["undefined-opcional", "exports-muertos"]);

/** Notas de cada detector bloqueante (van en el Markdown de la línea base). */
const NOTAS: Record<string, string> = {
  "undefined-opcional":
    "Desde 7-dic-2026 este detector **bloquea**: lo vigila `tests/arch/undefined-opcional.test.ts`, que falla si\n" +
    "aparece un `?: Tipo | undefined`. El que lo arregla es el codemod\n" +
    "`deno task codemod:undefined -- --aplicar` (`agents/scripts/codemods/codemod-undefined-opcional.mjs`).",
  "exports-muertos":
    "Desde 7-dic-2026 este detector **bloquea**: lo vigila `tests/arch/exports-muertos.test.ts`, que falla si\n" +
    "queda un export que nadie importa. El que lo arregla es el codemod\n" +
    "`deno task codemod:exports -- --aplicar` (`agents/scripts/codemods/codemod-exports-muertos.mjs`).\n" +
    "\n" +
    "La regla: un export está justificado si **alguien lo importa** (dentro de DER o en un repo consumidor del\n" +
    "árbol de repos). Si nadie lo importa pero se usa en su propio fichero → **pierde el `export`**; si no lo usa\n" +
    "nadie → **se borra**. Las excepciones son explícitas y auditables: `agents/scripts/auditoria/api-publica.json` (API\n" +
    "documentada) y la regla de arquitectura (el `PluginDef` de cada plugin y su `ServerPluginDef` con `Obj.insert`).",
};

/**
 * Imprime el informe por pantalla.
 *
 * @param {{raiz: string, transversales: string, resultados: {nombre: string, titulo: string, hallazgos: any[]}[]}} informe
 */
export function imprimir(informe: Informe): void {
  console.log(`\nAuditoría de DER · ${informe.raiz}`);
  console.log(`Consumidores: ${informe.transversales}\n`);
  let total = 0;
  for (const r of informe.resultados) {
    total += r.hallazgos.length;
    const modo = BLOQUEANTES.has(r.nombre) ? " · BLOQUEANTE" : "";
    console.log(`── ${r.nombre} · ${r.titulo} → ${r.hallazgos.length}${modo}`);
    for (const h of r.hallazgos.slice(0, MAX_LINEAS)) console.log(`   ${formatear(h)}`);
    if (r.hallazgos.length > MAX_LINEAS) console.log(`   … y ${r.hallazgos.length - MAX_LINEAS} más`);
  }
  console.log(`\nTOTAL de hallazgos: ${total} (bloquean: ${[...BLOQUEANTES].join(", ")})`);
  for (const e of informe.erroresCarga ?? []) {
    console.log(`aviso: el plugin '${e.plugin}' no se pudo cargar → ${e.error}`);
  }
}

/**
 * Escribe el informe en Markdown (la línea base).
 *
 * @param {{raiz: string, transversales: string, resultados: {nombre: string, titulo: string, hallazgos: any[]}[]}} informe
 * @returns {string}
 */
export function escribirMd(informe: Informe): string {
  const lineas: string[] = [];
  lineas.push("---");
  lineas.push("title: Auditoría DER · línea base");
  lineas.push("Estado: vigente");
  lineas.push("Autor: Jeff Aporta");
  lineas.push("tags: [auditoria, detectores, der, linea-base]");
  lineas.push("aliases: [auditoria-der, linea-base]");
  lineas.push("---");
  lineas.push("");
  lineas.push("# Auditoría DER · línea base");
  lineas.push("");
  lineas.push(
    `Generado por \`deno task auditar\` (detectores en \`agents/scripts/auditoria/\`). Los detectores **informan**;\n` +
      `\`undefined-opcional\` y \`exports-muertos\` son además **BLOQUEANTES** (los vigilan\n` +
      `\`tests/arch/undefined-opcional.test.ts\` y \`tests/arch/exports-muertos.test.ts\`: si el detector encuentra algo, el gate se pone en rojo).`,
  );
  lineas.push("");
  lineas.push("| detector | qué mira | hallazgos |");
  lineas.push("|---|---|---:|");
  for (const r of informe.resultados) {
    const modo = BLOQUEANTES.has(r.nombre) ? " · BLOQUEANTE" : "";
    lineas.push(`| \`${r.nombre}\` | ${r.titulo}${modo} | ${r.hallazgos.length} |`);
  }
  const total = informe.resultados.reduce((n: number, r: ResultadoDetector) => n + r.hallazgos.length, 0);
  lineas.push(`| **TOTAL** | | **${total}** |`);
  lineas.push("");
  for (const r of informe.resultados) {
    lineas.push(`## ${r.nombre} — ${r.titulo} (${r.hallazgos.length})`);
    lineas.push("");
    const nota = NOTAS[r.nombre];
    if (nota) {
      lineas.push(nota);
      lineas.push("");
    }
    if (r.hallazgos.length === 0) {
      lineas.push("Sin hallazgos.");
      lineas.push("");
      continue;
    }
    if (r.hallazgos.length > 0) {
      lineas.push("| fichero | hallazgos |");
      lineas.push("|---|---:|");
    }
    const porFichero = new Map();
    for (const h of r.hallazgos) porFichero.set(h.fichero, (porFichero.get(h.fichero) ?? 0) + 1);
    const filas = [...porFichero.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    for (const [fichero, n] of filas) lineas.push(`| \`${fichero}\` | ${n} |`);
    if (r.hallazgos.length > 0) {
      lineas.push("");
      lineas.push(`Detalle línea a línea: \`deno task auditar -- --json\`.`);
    }
    lineas.push("");
  }
  return `${lineas.join("\n")}\n`;
}
