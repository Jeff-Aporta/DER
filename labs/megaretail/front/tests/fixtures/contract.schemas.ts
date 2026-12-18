/**
 * contract.schemas.ts — el contrato del lab, leído del artefacto que versiona el API (`../api/public-controllers.gen.json`):
 * el manifiesto que publica `GET public-controllers` y los schemas de las entidades que publica. Las pruebas lo usan
 * como verdad: el front ya no importa DER (los controllers llegan por HTTP al API).
 */
import type { Manifiesto, Entity, Core, ObjUtil, Registro, Schema } from "../../src/js/consts/schemas.ts";

/** Un path declarado por una entidad (lo que usan los flujos y los reportes). */
type PathEntity = { method: string; path: string };

/** La definición de una entidad tal como la publica el módulo. */
type Definition = { name?: string; singular?: string; plural?: string; exposed?: boolean; administrable?: boolean; schema?: Schema; paths?: Record<string, PathEntity>; };

/** Una entidad del contrato, con sus paths. */
type EntityContract = Entity & { paths: Record<string, PathEntity> };

/** Una ruta extra del contrato (las que publica el API fuera de las entidades). */
type RouteExtra = { metodo: string; path: string; publica: boolean };

/** El manifiesto del contrato con sus entidades y rutas extra. */
type Contract = Manifiesto & { entidades: { nombre: string; singular: string; plural: string }[]; rutasExtra: RouteExtra[]; };

/** El artefacto que versiona el API. */
type Artifact = { manifiesto: Contract; archivos: Record<string, string> };

const artifact = JSON.parse(
  await Deno.readTextFile(new URL("../../../api/public-controllers.gen.json", import.meta.url)),
) as Artifact;

/** El manifiesto del contrato. */
export const contract: Contract = artifact.manifiesto;

/** El fuente del módulo publicado (el `.js` que lo sirve el API). */
function sourceOf(name: string): string | undefined {
  const key = Object.keys(artifact.archivos).find((k) => k.startsWith(`${name}.`) && k.endsWith(".js"));
  return key ? artifact.archivos[key] : undefined;
}

/** Las entidades que declara un módulo publicado (el `const montado` que genera el servidor). */
function entitiesOf(name: string): EntityContract[] {
  const source = sourceOf(name);
  if (!source) return [];
  const brand = "const montado = ";
  const inicio = source.indexOf(brand);
  // el JSON del `montado` acaba en el primer `;\n` (da igual lo que venga detrás: `OPS` o `ACCIONES`)
  const end = inicio < 0 ? -1 : source.indexOf(";\n", inicio);
  if (inicio < 0 || end < 0) return [];
  const def = JSON.parse(source.slice(inicio + brand.length, end)) as { entities?: Record<string, Definition> };
  const out: EntityContract[] = [];
  for (const [key, d] of Object.entries(def.entities ?? {})) {
    const columns = d.schema?.columns ?? {};
    const pks = Object.entries(columns).filter(([, c]) => c.pk).map(([k]) => k);
    const meta = { columns: columns, pks };
    out.push({
      name: d.name ?? key,
      pluralPath: (d.plural ?? key).split("/"),
      def: { exposed: d.exposed, administrable: d.administrable },
      meta,
      pojo: { schema: { columns: columns, relations: d.schema?.relations }, meta },
      paths: d.paths ?? {},
    });
  }
  return out;
}

/** Todas las entidades que publica el contrato (las del dominio y las de identidad). */
const entities: EntityContract[] = [...entitiesOf("dominio"), ...entitiesOf("identity")];

/** La entidad del contrato por su plural (la ruta que usa la UI), o `undefined`. */
export function entityOf(plural: string): EntityContract | undefined {
  return entities.find((e) => e.pluralPath.join("/") === plural);
}

/** El schema del contrato de una entidad (lanza si no existe). */
export function schemaOf(plural: string): Schema {
  const e = entityOf(plural);
  if (!e) throw new Error(`El contrato no publica la entidad "${plural}"`);
  return e.pojo.schema;
}

/** Los paths que declara una entidad del contrato (los que usan los flujos y los reportes). */
export function pathsOf(plural: string): Record<string, PathEntity> { return entityOf(plural)?.paths ?? {}; }

/** Todos los paths declarados por las entidades del contrato. */
export function todosLosPaths(): Set<string> {
  const out = new Set<string>();
  for (const e of entities) for (const p of Object.values(e.paths)) out.add(p.path);
  return out;
}


/**
 * El núcleo de DER tal como lo publica el API (el `core` del artefacto), importado desde una copia local: las pruebas
 * lo fijan con `fijarNucleo` para usar `Obj.getValue` y el registro sin levantar el API.
 */
export async function coreOfContract(): Promise<Core> {
  const source = sourceOf("core");
  if (!source) throw new Error("El contrato no publica el módulo del núcleo");
  const dir = await Deno.makeTempDir();
  const file = new URL("core.js", `file://${dir}/`);
  await Deno.writeTextFile(file, source);
  const module = await import(file.href) as { registry: Registro; Obj: ObjUtil; ISO_DATETIME: RegExp };
  return { registry: module.registry, Obj: module.Obj, ISO_DATETIME: module.ISO_DATETIME };
}
