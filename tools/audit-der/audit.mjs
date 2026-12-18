/**
 * Auditoría de DER: lanza los detectores e INFORMA.
 *
 * El detector `undefined-opcional` es además BLOQUEANTE: lo vigila `tests/arch/code/optional-undefined.test.ts`
 * (si encuentra un `?: Tipo | undefined`, el gate se pone en rojo). Los demás, solo informan.
 *
 *   deno task audit            → informe por pantalla
 *   deno task audit -- --json  → informe en JSON
 *   deno task audit -- --md agents/notas/auditoria-linea-base.md → escribe el informe en Markdown
 *
 * Los detectores viven en `tools/audit-der/detector-*.mjs`; cada uno tiene su prueba (`*_test.mjs`).
 */
import { escribirMd, imprimir } from "./report.mjs";
import { loadPlugins, escanearRepo, ROOT } from "./lib.mjs";
import { dirname } from "node:path";

import * as dUndefined from "./detectors/detector-optional-undefined.mjs";
import * as dExports from "./detectors/detector-dead-exports.mjs";
import * as dHtml from "./detectors/detector-hardcoded-html.mjs";
import * as dNullable from "./detectors/detector-nullable.mjs";
import * as dPrefijo from "./detectors/detector-der-prefix.mjs";
import * as dSnake from "./detectors/detector-snake-kebab.mjs";
import * as dUnicidad from "./detectors/detector-name-uniqueness.mjs";
import * as dMcp from "./detectors/detector-missing-mcp.mjs";
import * as dConstantes from "./detectors/detector-constants-outside-schemas.mjs";
import * as dEstructura from "./detectors/detector-plugin-structure.mjs";
import * as dSqlCrudo from "./detectors/detector-raw-sql.mjs";
import * as dCableado from "./detectors/detector-plugin-wiring.mjs";
import * as dAliasRutas from "./detectors/detector-alias-routes.mjs";
import * as dAliasComodines from "./detectors/detector-alias-wildcards.mjs";
import * as dPkB36 from "./detectors/detector-pk-b36.mjs";
import * as dPluralS from "./detectors/detector-redundant-plural-s.mjs";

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
  const raiz = opciones.raiz ?? ROOT;
  const transversales = opciones.transversales ?? dirname(raiz);
  const ctx = escanearRepo(raiz);
  ctx.transversales = transversales;
  ctx.cargados = await loadPlugins(ctx);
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
  const raiz = ROOT;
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
