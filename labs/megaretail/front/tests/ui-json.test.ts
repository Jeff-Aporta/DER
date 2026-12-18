/** Los JSON de UI son válidos (Zod) y coherentes con el contrato que publica el API: entidades, paths de flujos/reportes y relaciones existen. */
import { assert, assertEquals } from "@std/assert";
import { ZAppUi, ZEntityUi, ZFlujosUi, ZReportsUi } from "../src/js/consts/schemas.ts";
import { fileEntity } from "../src/js/core/ui-config.ts";
import { APP_TAGS, esTagApp, KIT_TAGS } from "../src/js/kit-tags.ts";
import { contract, entityOf, pathsOf, todosLosPaths } from "./fixtures/contract.schemas.ts";

const ui = new URL("../ui/", import.meta.url);
const read = async (route: string) => JSON.parse(await Deno.readTextFile(new URL(route, ui)));

/** Los nombres de entidad que publica el contrato (con los que se compara una relación). */
const names = new Set(contract.entidades.map((e) => e.nombre));

/** Las claves de path que declaran las entidades del contrato (las usan los flujos y los reportes). */
const keys = new Set<string>();
for (const e of contract.entidades) for (const key of Object.keys(pathsOf(e.plural))) keys.add(key);

/** El plural del contrato al que corresponde un JSON de entidad. */
const pluralOf = (file: string): string | undefined =>
  contract.entidades.find((e) => fileEntity(e.plural) === `entities/${file}`)?.plural;

Deno.test("app.json: navegación válida; cada entidad de la nav existe en el contrato y cada flujo/reporte en su JSON", async () => {
  const app = ZAppUi.parse(await read("app.json"));
  const flujos = ZFlujosUi.parse(await read("flujos.json"));
  const reports = ZReportsUi.parse(await read("reportes.json"));
  for (const s of app.nav) {
    for (const e of s.entidades ?? []) assert(entityOf(e), `entidad ${e}`);
    for (const f of s.flujos ?? []) assert(flujos[f], `flujo ${f}`);
    for (const r of s.reportes ?? []) assert(reports[r], `reporte ${r}`);
  }
  for (const plural of Object.keys(app.entidades)) assert(entityOf(plural), `título de ${plural}`);
});

Deno.test("entities/*.json: validan y sus campos/columnas existen en el schema del contrato (o son extra declarados)", async () => {
  for await (const f of Deno.readDir(new URL("entities/", ui))) {
    const json = ZEntityUi.parse(await read(`entities/${f.name}`));
    const plural = pluralOf(f.name);
    const entity = plural ? entityOf(plural) : undefined;
    assert(entity, `${f.name} no corresponde a una entidad del contrato`);
    const columns = Object.keys(entity.pojo.schema.columns);
    const relations = Object.keys(entity.pojo.schema.relations ?? {});
    for (const [field, def] of Object.entries(json.campos ?? {})) {
      assert(columns.includes(field) || relations.includes(field) || def.extra, `${f.name}: campo ${field}`);
    }
    for (const col of Object.keys(json.grid?.columnas ?? {})) {
      assert(columns.includes(col) || relations.includes(col), `${f.name}: columna ${col}`);
    }
  }
});

Deno.test("flujos.json y reportes.json: cada path existe en el contrato y las relaciones apuntan a entidades", async () => {
  const flujos = ZFlujosUi.parse(await read("flujos.json"));
  const reports = ZReportsUi.parse(await read("reportes.json"));
  assert(todosLosPaths().size > 0, "el contrato declara paths");
  for (const [id, f] of Object.entries(flujos)) {
    assert(keys.has(f.path), `flujo ${id}: path ${f.path}`);
    for (const rel of Object.values(f.schema.relations ?? {})) {
      assert(names.has(rel.target), `flujo ${id}: relación → ${rel.target}`);
    }
    for (const [k, c] of Object.entries(f.campos ?? {})) if (c.schema) assert(k === "items", `flujo ${id}: lista ${k}`);
  }
  for (const [id, r] of Object.entries(reports)) assert(keys.has(r.path), `reporte ${id}: path ${r.path}`);
  assertEquals(Object.keys(flujos).sort(), ["ajustePrecios", "anulacion", "compra", "limpieza", "transferencia", "venta"]);
});

Deno.test("kit-tags: los tags propios llevan el prefijo y no se repiten; los del kit tienen prefijo iswc-", () => {
  for (const t of APP_TAGS) assert(esTagApp(t), t);
  assertEquals(new Set(APP_TAGS).size, APP_TAGS.length);
  for (const t of KIT_TAGS) assert(t.startsWith("iswc-"), t);
});
