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
 * Los detectores viven en `tools/auditar-der/detector-*.mjs`; cada uno tiene su prueba (`*_test.mjs`).
 */
import { escribirMd, imprimir } from "./informe.mjs";
import { cargarPlugins, escanearRepo, RAIZ } from "./lib.mjs";
import { dirname } from "node:path";

import * as dUndefined from "./detector-undefined-opcional.mjs";
import * as dExports from "./detector-exports-muertos.mjs";
import * as dHtml from "./detector-html-quemado.mjs";
import * as dNullable from "./detector-nullable.mjs";
import * as dPrefijo from "./detector-prefijo-der.mjs";
import * as dSnake from "./detector-snake-kebab.mjs";
import * as dUnicidad from "./detector-unicidad-nombres.mjs";
import * as dMcp from "./detector-mcp-faltante.mjs";
import * as dConstantes from "./detector-constantes-fuera-de-schemas.mjs";
import * as dEstructura from "./detector-estructura-plugin.mjs";
import * as dSqlCrudo from "./detector-sql-crudo.mjs";
import * as dCableado from "./detector-cableado-plugin.mjs";
import * as dAliasRutas from "./detector-alias-rutas.mjs";
import * as dAliasComodines from "./detector-alias-comodines.mjs";
import * as dPkB36 from "./detector-pk-b36.mjs";
import * as dPluralS from "./detector-plural-s-redundante.mjs";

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
export async function auditar(opciones = {}) {
  const raiz = opciones.raiz ?? RAIZ;
  const transversales = opciones.transversales ?? dirname(raiz);
  const ctx = escanearRepo(raiz);
  ctx.transversales = transversales;
  ctx.cargados = await cargarPlugins(ctx);
  const resultados = [];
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
