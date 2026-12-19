/**
 * El listado de una entidad y las banderas de las definiciones:
 *
 * - `list()` devuelve las columnas que marcan `listar`, en el ORDEN DE DECLARACIÓN (no hay `listColumns`).
 * - `orden` (la posición en la lista, contada desde 1) mueve una columna de sitio: las que lo declaran ocupan
 *   ese lugar y las demás llenan los huecos que quedan, en su orden de declaración.
 * - Sin ninguna columna marcada se listan todas las persistidas.
 * - Las banderas son constantes `true` (`src/00-common/banderas.ts`): en las definiciones no queda ni un
 *   `listColumns` ni un `true` a mano.
 */
import { assert, assertEquals } from "@std/assert";
import { listar, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { FilaEmpresa, FilaEvento, FilaFechas } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { defineEntity, defineSchema } from "@Jeff-Aporta/DER/src/01-objects/index.ts";

const RAIZ = new URL("../../", import.meta.url);

Deno.test("listado: sale lo que marca `listar`, en el orden de declaración", () => {
  const entidad = defineEntity({
    schema: defineSchema({
      columns: {
        id: { type: "string", pk, listar },
        nombre: { type: "string", length: 40, listar },
        precio: { type: "int" },
        fhcre: { type: "datetime", nullable: false, listar },
      },
    }),
    singular: "cosa",
    plural: "cosas-listado",
  });
  assertEquals(entidad.listFields, ["id", "nombre", "fhcre"]);
});

Deno.test("listado: `orden` mueve una columna a su lugar (y las demás llenan los huecos)", () => {
  const entidad = defineEntity({
    schema: defineSchema({
      columns: {
        ipago: { type: "string", pk, listar },
        fhcre: { type: "datetime", nullable: false, listar, orden: 3 },
        iapp: { type: "string", length: 40, listar },
      },
    }),
    singular: "pago",
    plural: "pagos-listado",
  });
  // `fhcre` está declarada en medio pero va al final: la lista es la de antes, no la de declaración.
  assertEquals(entidad.listFields, ["ipago", "iapp", "fhcre"]);
});

Deno.test("listado: sin ninguna columna marcada se listan todas las persistidas", () => {
  const entidad = defineEntity({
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
  assertEquals(entidad.listFields, ["id", "nombre", "fhact"]);
});

Deno.test("listado: la bandera es la constante `true` y la columna la toma tal cual", () => {
  const entidad = defineEntity({
    schema: defineSchema({ columns: { id: { type: "string", pk, listar } } }),
    singular: "cosa-flag",
    plural: "cosas-flag-listado",
  });
  assertEquals(entidad.meta.column("id").pk, true);
  assertEquals(entidad.meta.column("id").listar, true);
  assertEquals(entidad.meta.column("id").orden, undefined);
});

Deno.test("tipos base: una fila hereda id, fechas, empresa y evento", () => {
  const fila: FilaFechas & FilaEmpresa & { id: string } = {
    id: "pg_1",
    iempresa: "riogo24",
    fhcre: "2026-11-30T10:00:00.000Z",
    fhact: null,
  };
  const evento: FilaEvento<string> = { id: "ev_1", clase: "creado", estadoAnterior: null, estado: "pendiente", datos: null, fhcre: "2026-11-30T10:00:00.000Z" };
  assertEquals([fila.id, fila.iempresa, fila.fhcre, fila.fhact], ["pg_1", "riogo24", "2026-11-30T10:00:00.000Z", null]);
  assertEquals([evento.clase, evento.estado], ["creado", "pendiente"]);
});

/** Los archivos `.ts` de una carpeta (con sus subcarpetas), sin `vendor/` ni `node_modules/`. */
async function fuentes(dir: URL): Promise<URL[]> {
  const out: URL[] = [];
  for await (const e of Deno.readDir(dir)) {
    if (e.isDirectory && (e.name === "vendor" || e.name === "node_modules")) continue;
    const u = new URL(`${e.name}${e.isDirectory ? "/" : ""}`, dir);
    if (e.isDirectory) out.push(...(await fuentes(u)));
    else if (e.name.endsWith(".ts")) out.push(u);
  }
  return out;
}

/**
 * El regex de las banderas vigiladas: las constantes `true` de `src/00-common/banderas.ts` escritas con `true` a mano y las
 * constantes `false` (las que apagan un defecto `true`) escritas con `false` a mano. Si se añade una, el detector la vigila solo.
 */
async function regexBanderas(): Promise<RegExp> {
  const texto = await Deno.readTextFile(new URL("src/00-common/banderas.ts", RAIZ));
  const verdaderas = [...texto.matchAll(/^export const (\w+) = true;$/gm)].map((m) => m[1]!);
  const falsas = [...texto.matchAll(/^export const (\w+) = false;$/gm)].map((m) => m[1]!);
  const conTrue = `\\b(${verdaderas.join("|")})\\s*:\\s*true\\b`;
  const conFalse = `\\b(${falsas.join("|")})\\s*:\\s*false\\b`;
  return new RegExp(`${conTrue}|${conFalse}`);
}

/** Lo que queda de una línea sin comentarios (de bloque ni de línea), y si sigue dentro de un comentario de bloque. */
function codigoDe(linea: string, enComentario: boolean): [string, boolean] {
  let codigo = linea;
  if (enComentario) {
    const fin = codigo.indexOf("*/");
    if (fin < 0) return ["", true];
    codigo = codigo.slice(fin + 2);
    enComentario = false;
  }
  const abre = codigo.indexOf("/*");
  if (abre >= 0) {
    const cierra = codigo.indexOf("*/", abre + 2);
    if (cierra < 0) return [codigo.slice(0, abre), true];
    codigo = codigo.slice(0, abre) + codigo.slice(cierra + 2);
  }
  const comentario = codigo.indexOf("//");
  return [comentario >= 0 ? codigo.slice(0, comentario) : codigo, enComentario];
}

/** Las líneas malas de un archivo (`n  texto`): `listColumns`, un `true` a mano en una bandera o `nullable: true`. */
function malasDe(texto: string, banderas: RegExp): string[] {
  const malas: string[] = [];
  let enComentario = false;
  texto.split("\n").forEach((linea, i) => {
    const [codigo, sigue] = codigoDe(linea, enComentario);
    enComentario = sigue;
    if (codigo.includes("listColumns")) malas.push(`${i + 1} listColumns`);
    if (banderas.test(codigo)) malas.push(`${i + 1} ${linea.trim()}`);
    if (codigo.includes("nullable: true")) malas.push(`${i + 1} ${linea.trim()}`);
  });
  return malas;
}

/**
 * Deuda conocida que este guardián no puede arreglar (está fuera del alcance de quien lo escribió): se quita de aquí cuando
 * se migre. Si una entrada deja de existir, el test falla para que la lista no se quede obsoleta.
 */
const PENDIENTES: string[] = [];

Deno.test("definiciones: no queda `listColumns` ni un `true` a mano en las banderas (src/ y agents/labs/)", async () => {
  const banderas = await regexBanderas();
  const malos: string[] = [];
  for (const raiz of ["src/", "agents/labs/"]) {
    for (const archivo of await fuentes(new URL(raiz, RAIZ))) {
      const donde = decodeURIComponent(archivo.href.slice(RAIZ.href.length));
      for (const mala of malasDe(await Deno.readTextFile(archivo), banderas)) malos.push(`${donde}:${mala}`);
    }
  }
  const nuevos = malos.filter((m) => !PENDIENTES.some((p) => m.startsWith(`${p} `)));
  const obsoletos = PENDIENTES.filter((p) => !malos.some((m) => m.startsWith(`${p} `)));
  assertEquals({ nuevos, obsoletos }, { nuevos: [], obsoletos: [] });
});

Deno.test("definiciones: el detector falla con un `true` a mano, pasa con la constante y vigila TODAS las banderas", async () => {
  const banderas = await regexBanderas();
  const texto = await Deno.readTextFile(new URL("src/00-common/banderas.ts", RAIZ));
  const exportadas = [...texto.matchAll(/^export const (\w+) = true;$/gm)].map((m) => m[1]!);
  const apagan = [...texto.matchAll(/^export const (\w+) = false;$/gm)].map((m) => m[1]!);
  assert(exportadas.length >= 15, `banderas.ts exporta ${exportadas.length} constantes true`);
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
  assertEquals(malasDe("/** security: true */\n// pk: true\nconst x = { pk };\n", banderas), []);
  assertEquals(malasDe("const x = { pk: true };\n", banderas), ["1 const x = { pk: true };"]);
});
