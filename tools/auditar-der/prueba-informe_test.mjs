import { assertEquals, assertStringIncludes } from "@std/assert";
import { escribirMd } from "./informe.mjs";
import { DETECTORES } from "./auditar.mjs";

Deno.test("informe: el Markdown recoge los conteos de cada detector", () => {
  const informe = {
    raiz: "/repo",
    transversales: "/transversales",
    resultados: DETECTORES.map((d) => ({ nombre: d.nombre, titulo: d.titulo, hallazgos: [] })),
    erroresCarga: [],
  };
  const md = escribirMd(informe);
  assertStringIncludes(md, "| detector | qué mira | hallazgos |");
  for (const d of DETECTORES) assertStringIncludes(md, `\`${d.nombre}\``);
  assertStringIncludes(md, "| **TOTAL** | | **0** |");
});

Deno.test("informe: los hallazgos se listan en el Markdown", () => {
  const informe = {
    raiz: "/repo",
    transversales: "/transversales",
    resultados: [
      {
        nombre: "ejemplo",
        titulo: "Ejemplo",
        hallazgos: [{ regla: "ejemplo", fichero: "src/a.ts", linea: 7, mensaje: "algo" }],
      },
    ],
    erroresCarga: [],
  };
  const md = escribirMd(informe);
  assertStringIncludes(md, "| `src/a.ts` | 1 |");
  assertEquals(md.includes("Sin hallazgos."), false);
});
