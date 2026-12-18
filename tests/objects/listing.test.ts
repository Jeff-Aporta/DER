/**
 * El listado de una entidad y las banderas de las definiciones:
 *
 * - `list()` devuelve las columnas que marcan `listar`, en el ORDEN DE DECLARACIÓN (no hay `listingColumns`).
 * - `orden` (la posición en la lista, contada desde 1) mueve una columna de sitio: las que lo declaran ocupan
 *   ese lugar y las demás llenan los huecos que quedan, en su orden de declaración.
 * - Sin ninguna columna marcada se listan todas las persistidas.
 * - Las banderas son constantes `true` (`src/00-common/flags.ts`): en las definiciones no queda ni un
 *   `listingColumns` ni un `true` a mano.
 */
import { assert, assertEquals } from "@std/assert";
import { list, pk } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { RowCompany, RowEvent, RowDates } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { defineEntity, defineSchema } from "@Jeff-Aporta/DER/src/01-objects/index.ts";

const ROOT = new URL("../../", import.meta.url);

Deno.test("listado: sale lo que marca `listar`, en el orden de declaración", () => {
  const entity = defineEntity({
    schema: defineSchema({
      columns: {
        id: { type: "string", pk, listar: list },
        nombre: { type: "string", length: 40, listar: list },
        precio: { type: "int" },
        fhcre: { type: "datetime", nullable: false, listar: list },
      },
    }),
    singular: "cosa",
    plural: "cosas-listado",
  });
  assertEquals(entity.listFields, ["id", "nombre", "fhcre"]);
});

Deno.test("listado: `orden` mueve una columna a su lugar (y las demás llenan los huecos)", () => {
  const entity = defineEntity({
    schema: defineSchema({
      columns: {
        ipago: { type: "string", pk, listar: list },
        fhcre: { type: "datetime", nullable: false, listar: list, orden: 3 },
        iapp: { type: "string", length: 40, listar: list },
      },
    }),
    singular: "pago",
    plural: "pagos-listado",
  });
  // `fhcre` está declarada en medio pero va al final: la lista es la de antes, no la de declaración.
  assertEquals(entity.listFields, ["ipago", "iapp", "fhcre"]);
});

Deno.test("listado: sin ninguna columna marcada se listan todas las persistidas", () => {
  const entity = defineEntity({
    schema: defineSchema({
      columns: {
        id: { type: "string", pk },
        nombre: { type: "string", length: 40 },
        fhact: { type: "datetime" },
      },
    }),
    singular: "cosa-sin",
    plural: "cosas-sin-listado",
  });
  assertEquals(entity.listFields, ["id", "nombre", "fhact"]);
});

Deno.test("listado: la bandera es la constante `true` y la columna la toma tal cual", () => {
  const entity = defineEntity({
    schema: defineSchema({ columns: { id: { type: "string", pk, listar: list } } }),
    singular: "cosa-flag",
    plural: "cosas-flag-listado",
  });
  assertEquals(entity.meta.column("id").pk, true);
  assertEquals(entity.meta.column("id").listar, true);
  assertEquals(entity.meta.column("id").orden, undefined);
});

Deno.test("tipos base: una fila hereda id, fechas, empresa y evento", () => {
  const row: RowDates & RowCompany & { id: string } = {
    id: "pg_1",
    iempresa: "riogo24",
    fhcre: "2026-11-30T10:00:00.000Z",
    fhact: null,
  };
  const event: RowEvent<string> = { id: "ev_1", clase: "creado", estadoAnterior: null, estado: "pendiente", datos: null, fhcre: "2026-11-30T10:00:00.000Z" };
  assertEquals([row.id, row.iempresa, row.fhcre, row.fhact], ["pg_1", "riogo24", "2026-11-30T10:00:00.000Z", null]);
  assertEquals([event.clase, event.estado], ["creado", "pendiente"]);
});

/** Los archivos `.ts` de una carpeta (con sus subcarpetas), sin `vendor/` ni `node_modules/`. */
async function sources(dir: URL): Promise<URL[]> {
  const out: URL[] = [];
  for await (const e of Deno.readDir(dir)) {
    if (e.isDirectory && (e.name === "vendor" || e.name === "node_modules")) continue;
    const u = new URL(`${e.name}${e.isDirectory ? "/" : ""}`, dir);
    if (e.isDirectory) out.push(...(await sources(u)));
    else if (e.name.endsWith(".ts")) out.push(u);
  }
  return out;
}

/**
 * El regex de las banderas vigiladas: las constantes `true` de `src/00-common/flags.ts` escritas con `true` a mano y las
 * constantes `false` (las que apagan un defecto `true`) escritas con `false` a mano. Si se añade una, el detector la vigila solo.
 */
async function regexBanderas(): Promise<RegExp> {
  const text = await Deno.readTextFile(new URL("src/00-common/flags.ts", ROOT));
  const verdaderas = [...text.matchAll(/^export const (\w+) = true;$/gm)].map((m) => m[1]!);
  const falsas = [...text.matchAll(/^export const (\w+) = false;$/gm)].map((m) => m[1]!);
  const conTrue = `\\b(${verdaderas.join("|")})\\s*:\\s*true\\b`;
  const conFalse = `\\b(${falsas.join("|")})\\s*:\\s*false\\b`;
  return new RegExp(`${conTrue}|${conFalse}`);
}

/** Lo que queda de una línea sin comentarios (de bloque ni de línea), y si sigue dentro de un comentario de bloque. */
function codeOf(line: string, enComentario: boolean): [string, boolean] {
  let code = line;
  if (enComentario) {
    const end = code.indexOf("*/");
    if (end < 0) return ["", true];
    code = code.slice(end + 2);
    enComentario = false;
  }
  const abre = code.indexOf("/*");
  if (abre >= 0) {
    const cierra = code.indexOf("*/", abre + 2);
    if (cierra < 0) return [code.slice(0, abre), true];
    code = code.slice(0, abre) + code.slice(cierra + 2);
  }
  const comentario = code.indexOf("//");
  return [comentario >= 0 ? code.slice(0, comentario) : code, enComentario];
}

/** Las líneas malas de un archivo (`n  texto`): `listingColumns`, un `true` a mano en una bandera o `nullable: true`. */
function malasOf(text: string, banderas: RegExp): string[] {
  const malas: string[] = [];
  let enComentario = false;
  text.split("\n").forEach((line, i) => {
    const [code, sigue] = codeOf(line, enComentario);
    enComentario = sigue;
    if (code.includes("listColumns")) malas.push(`${i + 1} listingColumns`);
    if (banderas.test(code)) malas.push(`${i + 1} ${line.trim()}`);
    if (code.includes("nullable: true")) malas.push(`${i + 1} ${line.trim()}`);
  });
  return malas;
}

/**
 * Deuda conocida que este guardián no puede arreglar (está fuera del alcance de quien lo escribió): se quita de aquí cuando
 * se migre. Si una entrada deja de existir, el test falla para que la lista no se quede obsoleta.
 */
const PENDING: string[] = [];

Deno.test("definiciones: no queda `listingColumns` ni un `true` a mano en las banderas (src/ y labs/)", async () => {
  const banderas = await regexBanderas();
  const malos: string[] = [];
  for (const root of ["src/", "labs/"]) {
    for (const file of await sources(new URL(root, ROOT))) {
      const donde = decodeURIComponent(file.href.slice(ROOT.href.length));
      for (const mala of malasOf(await Deno.readTextFile(file), banderas)) malos.push(`${donde}:${mala}`);
    }
  }
  const nuevos = malos.filter((m) => !PENDING.some((p) => m.startsWith(`${p} `)));
  const obsoletos = PENDING.filter((p) => !malos.some((m) => m.startsWith(`${p} `)));
  assertEquals({ nuevos, obsoletos }, { nuevos: [], obsoletos: [] });
});

Deno.test("definiciones: el detector falla con un `true` a mano, pasa con la constante y vigila TODAS las banderas", async () => {
  const banderas = await regexBanderas();
  const text = await Deno.readTextFile(new URL("src/00-common/flags.ts", ROOT));
  const exportadas = [...text.matchAll(/^export const (\w+) = true;$/gm)].map((m) => m[1]!);
  const apagan = [...text.matchAll(/^export const (\w+) = false;$/gm)].map((m) => m[1]!);
  assert(exportadas.length >= 15, `flags.ts exporta ${exportadas.length} constantes true`);
  assertEquals(apagan, ["autoIndexes", "itemHooksOnLists"]);
  for (const nombre of exportadas) assert(banderas.test(`  ${nombre}: true,`), `el detector no vigila la bandera "${nombre}"`);
  for (const nombre of apagan) assert(banderas.test(`  ${nombre}: false,`), `el detector no vigila la bandera que apaga "${nombre}"`);
  assert(!banderas.test("  autoIndexes: true,"), "autoIndexes: true es el defecto: no es una bandera a mano");
  for (const nombre of apagan) assert(banderas.test(`  ${nombre}: false,`), `el detector no vigila la bandera que apaga "${nombre}"`);
  assert(!banderas.test("  autoIndexes: true,"), "autoIndexes: true es el defecto, no una bandera a mano");
  assert(banderas.test('    iproducto: { type: "int", pk: true, autoincrement: true },'), "no detecta pk: true");
  assert(banderas.test("  security: true,"), "no detecta security: true");
  assert(banderas.test('  sequence: { name: "x", mayus: true },'), "no detecta mayus: true");
  assert(!banderas.test('    iproducto: { type: "int", pk, autoincrement },'), "falso positivo con la constante");
  assert(!banderas.test("  sse: false,"), "falso positivo con false");
  // los comentarios no cuentan
  assertEquals(malasOf("/** security: true */\n// pk: true\nconst x = { pk };\n", banderas), []);
  assertEquals(malasOf("const x = { pk: true };\n", banderas), ["1 const x = { pk: true };"]);
});
