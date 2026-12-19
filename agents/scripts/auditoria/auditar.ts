/**
 * Auditoría de DER: lanza los detectores e INFORMA.
 *
 * El detector `undefined-opcional` es además BLOQUEANTE: lo vigila `tests/arch/undefined-opcional.test.ts`
 * (si encuentra un `?: Tipo | undefined`, el gate se pone en rojo). Los demás, solo informan.
 *
 *   deno task auditar            → informe por pantalla
 *   deno task auditar -- --json  → informe en JSON
 *   deno task auditar -- --md agents/notas/auditoria-linea-base.md → escribe el informe en Markdown
 *
 * Los detectores viven en `agents/scripts/auditoria/detector-*.mjs`; cada uno tiene su prueba (`*_test.mjs`).
 */
import { escribirMd, imprimir } from "./informe.ts";
import { cargarPlugins, escanearRepo, RAIZ } from "./lib.ts";
import { dirname } from "node:path";

import * as dUndefined from "./detector-undefined-opcional.ts";
import * as dExports from "./detector-exports-muertos.ts";
import * as dHtml from "./detector-html-quemado.ts";
import * as dNullable from "./detector-nullable.ts";
import * as dPrefijo from "./detector-prefijo-der.ts";
import * as dSnake from "./detector-snake-kebab.ts";
import * as dUnicidad from "./detector-unicidad-nombres.ts";
import * as dMcp from "./detector-mcp-faltante.ts";
import * as dConstantes from "./detector-constantes-fuera-de-schemas.ts";
import * as dEstructura from "./detector-estructura-plugin.ts";
import * as dSqlCrudo from "./detector-sql-crudo.ts";
import * as dCableado from "./detector-cableado-plugin.ts";
import * as dAliasRutas from "./detector-alias-rutas.ts";
import * as dAliasComodines from "./detector-alias-comodines.ts";
import * as dPkB36 from "./detector-pk-b36.ts";
import * as dPluralS from "./detector-plural-s-redundante.ts";
import type { ResultadoDetector } from "./schemas.ts";

/** Los detectores, en el orden del informe. */
export const DETECTORES = [
  dUndefined,
  dExports,
  dHtml,
  dNullable,
  dPrefijo,
  dSnake,
  dUnicidad,
  dMcp,
  dConstantes,
  dEstructura,
  dSqlCrudo,
  dCableado,
  dAliasRutas,
  dAliasComodines,
  dPkB36,
  dPluralS,
];

/**
 * Ejecuta la auditoría entera.
 *
 * @param {{raiz?: string, transversales?: string}} opciones
 */
export async function auditar(opciones: { raiz?: string; transversales?: string } = {}) {
  const raiz = opciones.raiz ?? RAIZ;
  const transversales = opciones.transversales ?? dirname(raiz);
  const ctx = escanearRepo(raiz);
  ctx.transversales = transversales;
  ctx.cargados = await cargarPlugins(ctx);
  const resultados: ResultadoDetector[] = [];
  for (const d of DETECTORES) {
    const r = await d.detectar(ctx);
    resultados.push({ nombre: d.nombre, titulo: d.titulo, hallazgos: r.hallazgos ?? [] });
  }
  return {
    raiz,
    transversales,
    resultados,
    erroresCarga: ctx.cargados.filter((p) => p.error).map((p) => ({ plugin: p.nombre, error: p.error })),
  };
}

/** Punto de entrada de CLI. */
async function main() {
  const args = Deno.args;
  const raiz = RAIZ;
  const transversales = dirname(raiz);
  const informe = await auditar({ raiz, transversales });
  if (args.includes("--json")) {
    console.log(JSON.stringify(informe, null, 2));
    return;
  }
  imprimir(informe);
  const iMd = args.indexOf("--md");
  if (iMd >= 0) {
    const destino = args[iMd + 1] ?? "agents/notas/auditoria-linea-base.md";
    const ruta = destino.startsWith("/") ? destino : `${raiz}/${destino}`;
    Deno.writeTextFileSync(ruta, escribirMd(informe));
    console.log(`\nInforme escrito en ${destino}`);
  }
}

if (import.meta.main) {
  await main();
}
