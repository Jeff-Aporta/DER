/** Los JSON de UI son válidos (Zod) y coherentes con el contrato que publica el API: entidades, paths de flujos/reportes y relaciones existen. */
import { assert, assertEquals } from "@std/assert";
import { ZAppUi, ZEntidadUi, ZFlujosUi, ZReportesUi } from "../src/js/consts/schemas/ui.schemas.ts";
import { archivoEntidad } from "../src/js/core/ui-config.ts";
import { APP_TAGS, esTagApp, KIT_TAGS } from "../src/js/kit-tags.ts";
import { contrato, entidadDe, pathsDe, todosLosPaths } from "./fixtures/contrato.schemas.ts";

const ui = new URL("../ui/", import.meta.url);
const leer = async (ruta: string) => JSON.parse(await Deno.readTextFile(new URL(ruta, ui)));

/** Los nombres de entidad que publica el contrato (con los que se compara una relación). */
const nombres = new Set(contrato.entidades.map((e) => e.nombre));

/** Las claves de path que declaran las entidades del contrato (las usan los flujos y los reportes). */
const claves = new Set<string>();
for (const e of contrato.entidades) for (const clave of Object.keys(pathsDe(e.plural))) claves.add(clave);

/** El plural del contrato al que corresponde un JSON de entidad. */
const pluralDe = (archivo: string): string | undefined =>
  contrato.entidades.find((e) => archivoEntidad(e.plural) === `entidades/${archivo}`)?.plural;

Deno.test("app.json: navegación válida; cada entidad de la nav existe en el contrato y cada flujo/reporte en su JSON", async () => {
  const app = ZAppUi.parse(await leer("app.json"));
  const flujos = ZFlujosUi.parse(await leer("flujos.json"));
  const reportes = ZReportesUi.parse(await leer("reportes.json"));
  for (const s of app.nav) {
    for (const e of s.entidades ?? []) assert(entidadDe(e), `entidad ${e}`);
    for (const f of s.flujos ?? []) assert(flujos[f], `flujo ${f}`);
    for (const r of s.reportes ?? []) assert(reportes[r], `reporte ${r}`);
  }
  for (const plural of Object.keys(app.entidades)) assert(entidadDe(plural), `título de ${plural}`);
});

Deno.test("entidades/*.json: validan y sus campos/columnas existen en el schema del contrato (o son extra declarados)", async () => {
  for await (const f of Deno.readDir(new URL("entidades/", ui))) {
    const json = ZEntidadUi.parse(await leer(`entidades/${f.name}`));
    const plural = pluralDe(f.name);
    const entidad = plural ? entidadDe(plural) : undefined;
    assert(entidad, `${f.name} no corresponde a una entidad del contrato`);
    const columnas = Object.keys(entidad.pojo.schema.columns);
    const relaciones = Object.keys(entidad.pojo.schema.relations ?? {});
    for (const [campo, def] of Object.entries(json.campos ?? {})) {
      assert(columnas.includes(campo) || relaciones.includes(campo) || def.extra, `${f.name}: campo ${campo}`);
    }
    for (const col of Object.keys(json.grid?.columnas ?? {})) {
      assert(columnas.includes(col) || relaciones.includes(col), `${f.name}: columna ${col}`);
    }
  }
});

Deno.test("flujos.json y reportes.json: cada path existe en el contrato y las relaciones apuntan a entidades", async () => {
  const flujos = ZFlujosUi.parse(await leer("flujos.json"));
  const reportes = ZReportesUi.parse(await leer("reportes.json"));
  assert(todosLosPaths().size > 0, "el contrato declara paths");
  for (const [id, f] of Object.entries(flujos)) {
    assert(claves.has(f.path), `flujo ${id}: path ${f.path}`);
    for (const rel of Object.values(f.schema.relations ?? {})) {
      assert(nombres.has(rel.target), `flujo ${id}: relación → ${rel.target}`);
    }
    for (const [k, c] of Object.entries(f.campos ?? {})) if (c.schema) assert(k === "items", `flujo ${id}: lista ${k}`);
  }
  for (const [id, r] of Object.entries(reportes)) assert(claves.has(r.path), `reporte ${id}: path ${r.path}`);
  assertEquals(Object.keys(flujos).sort(), ["ajustePrecios", "anulacion", "compra", "limpieza", "transferencia", "venta"]);
});

Deno.test("kit-tags: los tags propios llevan el prefijo y no se repiten; los del kit tienen prefijo iswc-", () => {
  for (const t of APP_TAGS) assert(esTagApp(t), t);
  assertEquals(new Set(APP_TAGS).size, APP_TAGS.length);
  for (const t of KIT_TAGS) assert(t.startsWith("iswc-"), t);
});
