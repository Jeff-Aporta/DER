/**
 * Formato del informe de auditoría: pantalla, JSON y Markdown (`docs/auditoria-linea-base.md`).
 *
 * @module
 */
import { formatear } from "./lib.mjs";

/** Máximo de hallazgos que se detallan por detector en pantalla. */
const MAX_LINEAS = 12;

/**
 * Imprime el informe por pantalla.
 *
 * @param {{raiz: string, transversales: string, resultados: {nombre: string, titulo: string, hallazgos: any[]}[]}} informe
 */
export function imprimir(informe) {
  console.log(`\nAuditoría de DER · ${informe.raiz}`);
  console.log(`Consumidores: ${informe.transversales}\n`);
  let total = 0;
  for (const r of informe.resultados) {
    total += r.hallazgos.length;
    console.log(`── ${r.nombre} · ${r.titulo} → ${r.hallazgos.length}`);
    for (const h of r.hallazgos.slice(0, MAX_LINEAS)) console.log(`   ${formatear(h)}`);
    if (r.hallazgos.length > MAX_LINEAS) console.log(`   … y ${r.hallazgos.length - MAX_LINEAS} más`);
  }
  console.log(`\nTOTAL de hallazgos: ${total} (modo informe: no bloquea)`);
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
export function escribirMd(informe) {
  const lineas = [];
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
    `Generado por \`deno task auditar\` (detectores en \`tools/auditar-der/\`). **Modo informe**: los detectores no bloquean todavía.`,
  );
  lineas.push("");
  lineas.push("| detector | qué mira | hallazgos |");
  lineas.push("|---|---|---:|");
  for (const r of informe.resultados) {
    lineas.push(`| \`${r.nombre}\` | ${r.titulo} | ${r.hallazgos.length} |`);
  }
  const total = informe.resultados.reduce((n, r) => n + r.hallazgos.length, 0);
  lineas.push(`| **TOTAL** | | **${total}** |`);
  lineas.push("");
  for (const r of informe.resultados) {
    lineas.push(`## ${r.nombre} — ${r.titulo} (${r.hallazgos.length})`);
    lineas.push("");
    if (r.hallazgos.length === 0) {
      lineas.push("Sin hallazgos.");
      lineas.push("");
      continue;
    }
    lineas.push("| fichero | hallazgos |");
    lineas.push("|---|---:|");
    const porFichero = new Map();
    for (const h of r.hallazgos) porFichero.set(h.fichero, (porFichero.get(h.fichero) ?? 0) + 1);
    const filas = [...porFichero.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    for (const [fichero, n] of filas) lineas.push(`| \`${fichero}\` | ${n} |`);
    lineas.push("");
    lineas.push(`Detalle línea a línea: \`deno task auditar -- --json\`.`);
    lineas.push("");
  }
  return `${lineas.join("\n")}\n`;
}
