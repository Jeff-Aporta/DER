/**
 * Guardián BLOQUEANTE del área de comunicación (`src/03-plugins/03-communication`): las 4 reglas del autor sobre
 * los plugins DER (8-dic-2026):
 *
 * 1. NADA QUEMADO si ya existe su constante (las constantes están en `schemas.ts` y se reutilizan).
 * 2. TODA LA LÓGICA en el catálogo de funciones (`fns.ts` o `fns/`, cuya entrada es `fns/index.ts`): en `server.ts` e
 *    `index.ts` no
 *    queda ninguna función con lógica ni ninguna `const` de valor.
 * 3. TODAS LAS CONSTANTES en `schemas.ts`.
 * 4. EL MCP en `server.ts` (no existe ningún `mcp.ts`).
 *
 * El test mira QUÉ (la estructura del plugin), no el CÓMO.
 */
import { assertEquals } from "@std/assert";
import { detectar as cableado } from "../../../tools/audit-der/detectors/detector-plugin-wiring.mjs";
import { detectar as estructura } from "../../../tools/audit-der/detectors/detector-plugin-structure.mjs";
import { detectar as mcp } from "../../../tools/audit-der/detectors/detector-missing-mcp.mjs";
import { escanearRepo, ROOT } from "../../../tools/audit-der/lib.mjs";

/** El área que vigila este guardián. */
const AREA = "src/03-plugins/03-communication";

/** El contexto del repo con sólo los plugins del área. */
function contextArea() {
  const ctx = escanearRepo(ROOT);
  const plugins = (ctx.plugins ?? []).filter((p) => p.rel.startsWith(AREA));
  return { ...ctx, plugins };
}

/** Los hallazgos de un detector, como texto legible. */
function list(findings: { fichero: string; linea: number; mensaje: string }[]): string[] {
  return findings.map((h) => `${h.fichero}:${h.linea} · ${h.mensaje}`);
}

Deno.test({
  name: "comunicación: el server.ts y el index.ts de cada plugin son sólo cableado (bloqueante)",
  fn: () => {
    const r = cableado(contextArea());
    const l = list(r.hallazgos);
    assertEquals(l, [], `el cableado de un plugin no lleva lógica (la lógica va en fns.ts/fns/):\n${l.join("\n")}`);
  },
});

Deno.test({
  name: "comunicación: cada plugin tiene la estructura del catálogo de funciones (bloqueante)",
  fn: () => {
    const r = estructura(contextArea());
    const l = list(r.hallazgos);
    assertEquals(l, [], `la carpeta del plugin sólo lleva index.ts, schemas.ts, server.ts y fns.ts/fns/:\n${l.join("\n")}`);
  },
});

Deno.test({
  name: "comunicación: cada plugin expone su MCP en el server.ts (bloqueante)",
  fn: () => {
    const r = mcp(contextArea());
    const l = list(r.hallazgos);
    assertEquals(l, [], `el MCP del plugin vive en su server.ts:\n${l.join("\n")}`);
  },
});
