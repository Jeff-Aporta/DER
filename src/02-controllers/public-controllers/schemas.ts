/**
 * Tipos y Zod de PUBLIC-CONTROLLERS: el endpoint único que sirve los controllers de cliente que DER genera del estado
 * montado en el servidor (el manifiesto, el núcleo `core.js` y un módulo ESM por plugin o por las entidades del consumidor).
 *
 * Lo que viaja a un módulo es la parte TRANSVERSAL de cada definición (schema sin columnas ocultas ni `zod`, endpoints,
 * paths, seguridad y rutas). Lo que NO viaja: columnas `hidden`, hooks, `zod` de columnas y de paths, `cfg` del plugin,
 * puertas de seguridad y seed. La `action` de los paths (y sus `variant`) sí viajan, pero como CÓDIGO (`AccionModulo`).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 */
import { z } from "zod";
import type { AccionRuta, HttpMethod, Include, IrregularPath, RoutePrefix, Schema, SecurityDef, SecurityInput, VariantesRuta } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import type { JsonSchema } from "@Jeff-Aporta/DER/src/02-controllers/contratos/schemas.ts";
import { ZContratos, ZJsonSchema } from "@Jeff-Aporta/DER/src/02-controllers/contratos/schemas.ts";

/** Un endpoint especial de una entidad tal como viaja a un módulo: su contrato, sin el `pre` (es un hook: no se emite). */
export type DefEndpoint = { method: HttpMethod; scope: "one" | "many"; returns?: "pojo" | "list" | "json"; path?: string};
/** Un path irregular tal como viaja a un módulo: su parte transversal, sin el `zod` (reglas de negocio) ni la `action` (va como código). */
export type DefPath = { method: HttpMethod; path: string; prefix?: RoutePrefix; pks?: boolean; security?: SecurityInput; returns?: "pojo" | "list" | "json" | "void"; id?: string};
/** Una entidad tal como viaja a un módulo: la parte transversal de su definición, sin hooks, sin columnas ocultas y sin `zod`; `cfg: true` = el servidor publica su `/cfg`. */
export type DefEntidad = { schema: Schema; name: string; singular: string; plural: string; table: string; singularSuffix?: string; pluralSuffix?: string; getInclude?: Include; pageSize?: number; maxPageSize?: number; security?: boolean | SecurityDef; exposed: boolean; administrable: boolean; itemHooksOnLists?: boolean; cfg?: true; endpoints?: Record<string, DefEndpoint> | undefined; paths?: Record<string, DefPath> | undefined };
/** La definición serializable de un módulo: el `PluginDef` del plugin montado (o el de las entidades del consumidor). */
export type DefModulo = { name: string; entities?: Record<string, DefEntidad> | undefined; irregularPaths?: Record<string, DefPath> | undefined; rootPaths?: Record<string, DefPath> | undefined };
/** Un path del estado montado que un módulo expone: dónde vive en la definición (`ruta` de claves), su definición y su entidad. */
export type EntradaPath = { ruta: string[]; def: IrregularPath; entity?: Entity<any>};
/** Una acción que el servidor emite como código en un módulo: dónde vive, cómo se llama y su código fuente. */
export type AccionModulo = { ruta: string[]; nombre: string; codigo: string; clase: "accion" | "variante" };
/** Una acción ya evaluada en un módulo: dónde vive y su función (la principal o una variante). */
export type AccionInstalada = { ruta: string[]; accion?: AccionRuta; variant?: VariantesRuta };
/** Un módulo antes de generar: su nombre, su definición serializable, sus paths y los nombres de sus entidades. */
export type ModuloEnConstruccion = { nombre: string; def: DefModulo; entradas: EntradaPath[]; entidades: string[] };
/** Lo que se resuelve de un módulo: sus acciones (para el manifiesto), sus rutas, las que se emiten como código y los nombres del núcleo que el módulo importa. */
export type AccionesDeModulo = { acciones: PublicAccion[]; rutas: PublicRuta[]; emitidas: AccionModulo[]; imports: string[] };
/** Un token del código de una op: `id` identificador, `p` puntuador o `v` valor (cadena, número o regex). */
export type TokenAccion = { tipo: "id" | "p" | "v"; valor: string };
/** Un marco de análisis del código de una op: qué abre, si ya vio un `=` y si lo que contiene es un patrón (parámetros o desestructuración). */
export type MarcoAccion = { tipo: "llave" | "corchete" | "paren" | "lista" | "decl"; igual: boolean; patron: boolean };
/** Lo que el análisis de una op encuentra: los identificadores que el módulo no puede resolver (`libres`) y los que salen del núcleo (`nucleo`). */
export type AnalisisAccion = { libres: string[]; nucleo: string[] };
/** Lo que declara la cabecera de `core.js`: de qué DER y de qué zod salió y qué plugins de cliente trae. */
export type CabeceraNucleo = { der: string; zod: string; plugins: string[] };
/** El núcleo cargado: su texto, sus bytes, su ETag, lo que declara su cabecera y el nombre del archivo con hash. */
export type NucleoCargado = { texto: string; bytes: Uint8Array<ArrayBuffer>; etag: string; der: string; zod: string; plugins: ReadonlySet<string>; archivo: string };
/** El núcleo que el manifiesto declara: su URL con hash (relativa al `basePath`), su ETag, sus bytes y de qué DER y zod salió. */
export type PublicNucleo = { url: string; etag: string; bytes: number; der: string; zod: string };
/** Una ruta irregular que un módulo expone por `call()`: su método, su camino (relativo al `basePath`) y si es pública. */
export type PublicRuta = { metodo: string; path: string; publica: boolean };
/** Una acción de un módulo: su nombre, el path que envuelve, si quedó como método del plugin y qué le faltó para poder emitirse. */
export type PublicAccion = { nombre: string; path: string; emitido: boolean; falta?: string[]};
/** Un módulo ESM servido: su nombre, su URL con hash, su ETag, sus bytes, sus entidades, sus rutas irregulares y sus acciones. */
export type PublicModulo = { nombre: string; url: string; tipos: string; etag: string; bytes: number; entidades: string[]; rutas: PublicRuta[]; acciones: PublicAccion[]; def: DefModulo };
/**
 * Una op PUBLICADA: una ruta del API con su entrada y su salida tipadas (los JSON Schema que salen del Zod del servidor).
 * `emitido` dice si el cliente puede ofrecerla con su firma exacta: una op que no se puede emitir NO se publica (queda en
 * `call()`), así que todas las ops del manifiesto se pueden usar.
 */
export type PublicOp = z.infer<typeof ZPublicOp>;
/** Una ruta candidata a op: su nombre, su clase, su definición y el path final que se sirve. */
export type CandidatoOp = { nombre: string; clase: "ruta" | "extra"; def: IrregularPath; path: string; entidad: string | null; modulo: string | null };
/**
 * El manifiesto de `GET public-controllers`: el contrato del servidor (como `GET contratos`) más el núcleo y los módulos de cliente.
 * El tipo SALE del Zod (`z.infer`): las props opcionales admiten `undefined` (como las produce el Zod que lo valida).
 */
export type PublicControllers = z.infer<typeof ZPublicControllers>;
/** Lo canónico del manifiesto: todo menos `generado` (lo que build y runtime producen byte a byte igual; `generado` lo pone quien sirve). */
export type ManifiestoCanonico = Omit<PublicControllers, "generado">;
/**
 * El artefacto de `generarControllersCliente` (lo escribe `deno task controllers:build` y lo regenera el runtime «si falta»):
 * `contrato` = la huella de lo montado (si no coincide con la del router vivo, el artefacto está viejo), `archivos` = el
 * texto de cada archivo servido (núcleo, módulos `.js` y sus `.d.ts`) y `sha256` = la integridad de todo lo anterior.
 * El tipo SALE del Zod (`z.infer`): es lo que el Zod valida y devuelve.
 */
export type ArtefactoControllers = z.infer<typeof ZArtefactoControllers>;
/** De dónde salió lo que se sirve: del artefacto construido o regenerado en el runtime (porque faltaba o no coincidía). */
type OrigenControllers = "artefacto" | "generado";
/** Cuándo genera el runtime: «si-falta» (defecto: si el artefacto falta o no coincide), «siempre» o «nunca» (sólo el artefacto). */
type ModoRuntime = "siempre" | "si-falta" | "nunca";
/** Configuración del plugin: el módulo de las entidades propias del consumidor, la ruta (Deno) del artefacto construido y el modo del runtime. */
export type ConfigPublicControllers = { dominio: string; artefacto?: string; runtime?: ModoRuntime};
/** Una op que se puede revisar (sin salida o sin emitir): lo que el API tiene que corregir. */
export type OpRevisable = { nombre: string; salida?: JsonSchema; emitido?: boolean };
/** Las opciones de una llamada: la cancelación y las cabeceras propias de esa petición. */
export type OpcionesOp = { signal?: AbortSignal; headers?: HeadersInit };
/** Las opciones de una subida (la op de clase `archivo`): las llaves de la ruta, el campo del formulario, los datos extra, las cabeceras, la cancelación y el progreso. */
export type OpcionesSubida = OpcionesOp & { params?: Record<string, string>; campo?: string; datos?: Record<string, string>; onProgreso?: (porcentaje: number) => void };
/** Las opciones de un evento en vivo (la op de clase `evento`): las llaves de la ruta y la cancelación del flujo. */
export type OpcionesEventos = { params?: Record<string, string>; signal?: AbortSignal };
/**
 * Una op DEL CLIENTE: se llama como una función (la entrada y las llaves de la ruta) y lleva los datos de la op (su método,
 * su path, su entrada y su salida). Las ops de clase `archivo` traen `subir` (con progreso y cancelación) o, si son un GET, `bajar` (los bytes); las de clase
 * `evento` traen `eventos` (el flujo en vivo).
 */
export type OpCliente = { (entrada?: unknown, params?: Record<string, string>, opciones?: OpcionesOp): Promise<unknown>; metodo: string; path: string; clase: string; entrada?: JsonSchema; salida: JsonSchema; subir?: (archivo: Blob, opciones?: OpcionesSubida) => Promise<unknown>; bajar?: (entrada?: unknown, params?: Record<string, string>, opciones?: OpcionesOp) => Promise<Blob>; eventos?: (opciones?: OpcionesEventos) => AsyncIterable<unknown> };
/** El cliente que arma `crearControllers`: los controllers por entidad, las ops tipadas, `call`, el token y las cabeceras. */
export type ClienteControllers = { name: string; controllers: Record<string, unknown>; ops: Record<string, OpCliente>; call: (path: string, body?: unknown, keys?: Record<string, string>) => Promise<unknown>; token: string | null; setToken: (token: string | null) => void; headers: () => Promise<HeadersInit>; request: (method: string, path: string, body?: unknown) => Promise<Response> };
/**
 * Servicios del consumidor: `nucleo` devuelve el texto de `core.js` (para quien no puede leerlo del disco, como un Worker);
 * `artefacto` el texto del artefacto construido (`null` si no hay) y `guardar` recibe el artefacto regenerado para cachearlo.
 */
export type ServiciosPublicControllers = { nucleo?: (() => string | Promise<string>); artefacto?: (() => string | null | Promise<string | null>); guardar?: ((texto: string, version: string) => void | Promise<void>)};
/** Un archivo que sirve `GET public-controllers/{*ruta}`: sus bytes, su ETag, su tipo MIME y (en un `.js`) el nombre de su `.d.ts`. */
export type ArchivoServido = { bytes: Uint8Array<ArrayBuffer>; etag: string; tipo: string; tipos?: string};
/** Lo publicado por un router: el manifiesto canónico, los archivos por su nombre y de dónde salió. */
export type Publicado = { manifiesto: ManifiestoCanonico; archivos: Map<string, ArchivoServido>; origen: OrigenControllers; generado: string };
/** Un módulo ya generado: su manifiesto y sus dos archivos (el `.js` y su `.d.ts`) por nombre. */
export type ModuloGenerado = { publico: PublicModulo; archivos: Record<string, string> };

/** Zod del núcleo que declara el manifiesto. */
const ZPublicNucleo = z.object({ url: z.string(), etag: z.string(), bytes: z.number().int().nonnegative(), der: z.string(), zod: z.string() });
/** Zod de una ruta irregular de un módulo. */
const ZPublicRuta = z.object({ metodo: z.string(), path: z.string(), publica: z.boolean() });
/** Zod de una acción de un módulo. */
const ZPublicAccion = z.object({ nombre: z.string(), path: z.string(), emitido: z.boolean(), falta: z.array(z.string()).optional() });
/** Zod de un módulo servido. */
const ZPublicModulo = z.object({ nombre: z.string(), url: z.string(), tipos: z.string(), etag: z.string(), bytes: z.number().int().nonnegative(), entidades: z.array(z.string()), rutas: z.array(ZPublicRuta), acciones: z.array(ZPublicAccion), def: z.custom<DefModulo>((v) => typeof v === "object" && v !== null && "name" in v) });
/** Zod de una op publicada (su salida es OBLIGATORIA: una op sin salida no se publica). */
const ZPublicOp = z.object({ nombre: z.string().min(1), metodo: z.string().min(1), path: z.string().min(1), clase: z.enum(["crud", "ruta", "extra", "archivo", "evento"]), entidad: z.string().optional(), publica: z.boolean(), entrada: ZJsonSchema.optional(), salida: ZJsonSchema, emitido: z.boolean(), modulo: z.string().optional() });
/** Zod del manifiesto completo (lo que valida quien lo descarga). */
export const ZPublicControllers = ZContratos.extend({ basePath: z.string(), core: ZPublicNucleo, modulos: z.array(ZPublicModulo), ops: z.array(ZPublicOp) });
/** Zod del artefacto construido (lo que valida el runtime antes de servirlo). */
export const ZArtefactoControllers = z.object({ formato: z.literal(1), version: z.string(), contrato: z.string(), manifiesto: ZPublicControllers.omit({ generado: true }), archivos: z.record(z.string(), z.string()), sha256: z.string() });
/** Zod del artefacto sin validar su forma interna (deja las claves en el orden en que llegaron, para medir su integridad). */
export const ZCrudoArtefacto = z.looseObject({ formato: z.unknown(), version: z.unknown(), contrato: z.unknown(), manifiesto: z.unknown(), archivos: z.unknown() });
/** Zod de la configuración del plugin. */
export const ZPublicControllersConfig = z.strictObject({ dominio: z.string().trim().min(1).max(60).regex(/^[A-Za-z0-9_-]+$/).default("dominio"), artefacto: z.string().min(1).optional(), runtime: z.enum(["siempre", "si-falta", "nunca"]).default("si-falta") });

/** Un hallazgo de `agents/scripts/codemods/detectar-vendor-controllers.ts`: qué regla, en qué archivo (relativo al front) y por qué. */
export type HallazgoVendor = { tipo: "vendor-der" | "vendor-cliente" | "import-der" | "schemas-duplicados"; archivo: string; detalle: string };
/** Zod de lo mínimo que el detector lee del manifiesto (o de `GET contratos`): los nombres de las entidades. */
export const ZContratoMinimo = z.object({ entidades: z.array(z.looseObject({ singular: z.string().optional(), plural: z.string().optional() })) });
