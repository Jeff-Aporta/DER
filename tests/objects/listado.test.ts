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
import { assertEquals } from "@std/assert";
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

/** Los archivos `.ts` de una carpeta (con sus subcarpetas). */
async function fuentes(dir: URL): Promise<URL[]> {
  const out: URL[] = [];
  for await (const e of Deno.readDir(dir)) {
    const u = new URL(`${e.name}${e.isDirectory ? "/" : ""}`, dir);
    if (e.isDirectory) out.push(...(await fuentes(u)));
    else if (e.name.endsWith(".ts")) out.push(u);
  }
  return out;
}

Deno.test("definiciones: no queda `listColumns` ni un `true` a mano en las banderas", async () => {
  const malos: string[] = [];
  const banderas = /\b(pk|unique|autoincrement|virtual|sequence|exposed|administrable|listar|security|pks)\s*:\s*true\b/;
  for (const raiz of ["src/", "labs/examples/"]) {
    for (const archivo of await fuentes(new URL(raiz, RAIZ))) {
      const donde = decodeURIComponent(archivo.href.slice(RAIZ.href.length));
      const texto = await Deno.readTextFile(archivo);
      texto.split("\n").forEach((linea, i) => {
        const dondeLinea = `${donde}:${i + 1}`;
        if (linea.includes("listColumns")) malos.push(`${dondeLinea} listColumns`);
        if (banderas.test(linea)) malos.push(`${dondeLinea} ${linea.trim()}`);
        if (linea.includes("nullable: true")) malos.push(`${dondeLinea} ${linea.trim()}`);
      });
    }
  }
  assertEquals(malos, []);
});
