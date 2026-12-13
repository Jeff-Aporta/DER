/**
 * contrato.schemas.ts — el contrato del lab, leído del artefacto que versiona el API (`../api/public-controllers.gen.json`):
 * el manifiesto que publica `GET public-controllers` y los schemas de las entidades que publica. Las pruebas lo usan
 * como verdad: el front ya no importa DER (los controllers llegan por HTTP al API).
 */
import type { Manifiesto, Entidad, Nucleo, ObjUtil, Registro, Schema } from "../../src/js/consts/schemas.ts";

/** Un path declarado por una entidad (lo que usan los flujos y los reportes). */
type PathEntidad = { method: string; path: string };

/** La definición de una entidad tal como la publica el módulo. */
type Definicion = {
  name?: string;
  singular?: string;
  plural?: string;
  exposed?: boolean;
  administrable?: boolean;
  schema?: Schema;
  paths?: Record<string, PathEntidad>;
};

/** Una entidad del contrato, con sus paths. */
type EntidadContrato = Entidad & { paths: Record<string, PathEntidad> };

/** Una ruta extra del contrato (las que publica el API fuera de las entidades). */
type RutaExtra = { metodo: string; path: string; publica: boolean };

/** El manifiesto del contrato con sus entidades y rutas extra. */
type Contrato = Manifiesto & {
  entidades: { nombre: string; singular: string; plural: string }[];
  rutasExtra: RutaExtra[];
};

/** El artefacto que versiona el API. */
type Artefacto = { manifiesto: Contrato; archivos: Record<string, string> };

const artefacto = JSON.parse(
  await Deno.readTextFile(new URL("../../../api/public-controllers.gen.json", import.meta.url)),
) as Artefacto;

/** El manifiesto del contrato. */
export const contrato: Contrato = artefacto.manifiesto;

/** El fuente del módulo publicado (el `.js` que lo sirve el API). */
function fuenteDe(nombre: string): string | undefined {
  const clave = Object.keys(artefacto.archivos).find((k) => k.startsWith(`${nombre}.`) && k.endsWith(".js"));
  return clave ? artefacto.archivos[clave] : undefined;
}

/** Las entidades que declara un módulo publicado (el `const montado` que genera el servidor). */
function entidadesDe(nombre: string): EntidadContrato[] {
  const fuente = fuenteDe(nombre);
  if (!fuente) return [];
  const marca = "const montado = ";
  const inicio = fuente.indexOf(marca);
  // el JSON del `montado` acaba en el primer `;\n` (da igual lo que venga detrás: `OPS` o `ACCIONES`)
  const fin = inicio < 0 ? -1 : fuente.indexOf(";\n", inicio);
  if (inicio < 0 || fin < 0) return [];
  const def = JSON.parse(fuente.slice(inicio + marca.length, fin)) as { entities?: Record<string, Definicion> };
  const out: EntidadContrato[] = [];
  for (const [clave, d] of Object.entries(def.entities ?? {})) {
    const columnas = d.schema?.columns ?? {};
    const pks = Object.entries(columnas).filter(([, c]) => c.pk).map(([k]) => k);
    const meta = { columns: columnas, pks };
    out.push({
      name: d.name ?? clave,
      pluralPath: (d.plural ?? clave).split("/"),
      def: { exposed: d.exposed, administrable: d.administrable },
      meta,
      pojo: { schema: { columns: columnas, relations: d.schema?.relations }, meta },
      paths: d.paths ?? {},
    });
  }
  return out;
}

/** Todas las entidades que publica el contrato (las del dominio y las de identidad). */
const entidades: EntidadContrato[] = [...entidadesDe("dominio"), ...entidadesDe("identity")];

/** La entidad del contrato por su plural (la ruta que usa la UI), o `undefined`. */
export function entidadDe(plural: string): EntidadContrato | undefined {
  return entidades.find((e) => e.pluralPath.join("/") === plural);
}

/** El schema del contrato de una entidad (lanza si no existe). */
export function schemaDe(plural: string): Schema {
  const e = entidadDe(plural);
  if (!e) throw new Error(`El contrato no publica la entidad "${plural}"`);
  return e.pojo.schema;
}

/** Los paths que declara una entidad del contrato (los que usan los flujos y los reportes). */
export function pathsDe(plural: string): Record<string, PathEntidad> {
  return entidadDe(plural)?.paths ?? {};
}

/** Todos los paths declarados por las entidades del contrato. */
export function todosLosPaths(): Set<string> {
  const out = new Set<string>();
  for (const e of entidades) for (const p of Object.values(e.paths)) out.add(p.path);
  return out;
}


/**
 * El núcleo de DER tal como lo publica el API (el `core` del artefacto), importado desde una copia local: las pruebas
 * lo fijan con `fijarNucleo` para usar `Obj.getValue` y el registro sin levantar el API.
 */
export async function nucleoDelContrato(): Promise<Nucleo> {
  const fuente = fuenteDe("core");
  if (!fuente) throw new Error("El contrato no publica el módulo del núcleo");
  const dir = await Deno.makeTempDir();
  const archivo = new URL("core.js", `file://${dir}/`);
  await Deno.writeTextFile(archivo, fuente);
  const modulo = await import(archivo.href) as { registry: Registro; Obj: ObjUtil; ISO_DATETIME: RegExp };
  return { registry: modulo.registry, Obj: modulo.Obj, ISO_DATETIME: modulo.ISO_DATETIME };
}
