/**
 * Tipos y Zod de PUBLIC-CONTROLLERS: el endpoint único que sirve los controllers de cliente que DER genera del estado
 * montado en el servidor (el manifiesto, el núcleo `core.js` y un módulo ESM por plugin o por las entidades del consumidor).
 *
 * Lo que viaja a un módulo es la parte TRANSVERSAL de cada definición (schema sin columnas ocultas ni `zod`, endpoints,
 * paths, seguridad y rutas). Lo que NO viaja: columnas `hidden`, hooks, `zod` de columnas y de paths, `cfg` del plugin,
 * puertas de seguridad y seed. La `action` de los paths (y sus `variant`) sí viajan, pero como CÓDIGO (`ModuleAction`).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 */
import { z } from "zod";
import type { RouteAction, HttpMethod, Include, IrregularPath, RoutePrefix, Schema, SecurityDef, SecurityInput, VariantsRoute } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import { ZContracts } from "@Jeff-Aporta/DER/src/02-controllers/contracts/schemas.ts";

/** Un endpoint especial de una entidad tal como viaja a un módulo: su contrato, sin el `pre` (es un hook: no se emite). */
export type DefEndpoint = { method: HttpMethod; scope: "one" | "many"; returns?: "pojo" | "list" | "json"; path?: string};
/** Un path irregular tal como viaja a un módulo: su parte transversal, sin el `zod` (reglas de negocio) ni la `action` (va como código). */
export type DefPath = { method: HttpMethod; path: string; prefix?: RoutePrefix; pks?: boolean; security?: SecurityInput; returns?: "pojo" | "list" | "json" | "void"; id?: string};
/** Una entidad tal como viaja a un módulo: la parte transversal de su definición, sin hooks, sin columnas ocultas y sin `zod`; `cfg: true` = el servidor publica su `/cfg`. */
export type DefEntity = { schema: Schema; name: string; singular: string; plural: string; table: string; singularSuffix?: string; pluralSuffix?: string; getInclude?: Include; pageSize?: number; maxPageSize?: number; security?: boolean | SecurityDef; exposed: boolean; administrable: boolean; itemHooksOnLists?: boolean; cfg?: true; endpoints?: Record<string, DefEndpoint> | undefined; paths?: Record<string, DefPath> | undefined };
/** @deprecated Renombrado a `DefEntity` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DefEntidad = DefEntity;

/** La definición serializable de un módulo: el `PluginDef` del plugin montado (o el de las entidades del consumidor). */
export type DefModule = { name: string; entities?: Record<string, DefEntity> | undefined; irregularPaths?: Record<string, DefPath> | undefined; rootPaths?: Record<string, DefPath> | undefined };
/** @deprecated Renombrado a `DefModule` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DefModulo = DefModule;

/** Un path del estado montado que un módulo expone: dónde vive en la definición (`ruta` de claves), su definición y su entidad. */
export type InputPath = { ruta: string[]; def: IrregularPath; entity?: Entity<any>};
/** @deprecated Renombrado a `InputPath` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EntradaPath = InputPath;

/** Una acción que el servidor emite como código en un módulo: dónde vive, cómo se llama y su código fuente. */
export type ModuleAction = { ruta: string[]; nombre: string; codigo: string; clase: "accion" | "variante" };
/** Una acción ya evaluada en un módulo: dónde vive y su función (la principal o una variante). */
export type InstalledAction = { ruta: string[]; accion?: RouteAction; variant?: VariantsRoute };
/** Un módulo antes de generar: su nombre, su definición serializable, sus paths y los nombres de sus entidades. */
export type ModuleUnderConstruction = { nombre: string; def: DefModule; entradas: InputPath[]; entidades: string[] };
/** Lo que se resuelve de un módulo: sus acciones (para el manifiesto), sus rutas, las que se emiten como código y los nombres del núcleo que el módulo importa. */
export type ModuleActions = { acciones: PublicAction[]; rutas: PublicRoute[]; emitidas: ModuleAction[]; imports: string[] };
/** Un token del código de una op: `id` identificador, `p` puntuador o `v` valor (cadena, número o regex). */
export type ActionToken = { tipo: "id" | "p" | "v"; valor: string };
/** Un marco de análisis del código de una op: qué abre, si ya vio un `=` y si lo que contiene es un patrón (parámetros o desestructuración). */
export type ActionFrame = { tipo: "llave" | "corchete" | "paren" | "lista" | "decl"; igual: boolean; patron: boolean };
/** Lo que el análisis de una op encuentra: los identificadores que el módulo no puede resolver (`libres`) y los que salen del núcleo (`nucleo`). */
export type ActionAnalysis = { libres: string[]; nucleo: string[] };
/** Lo que declara la cabecera de `core.js`: de qué DER y de qué zod salió y qué plugins de cliente trae. */
export type HeaderCore = { der: string; zod: string; plugins: string[] };
/** @deprecated Renombrado a `HeaderCore` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CabeceraNucleo = HeaderCore;

/** El núcleo cargado: su texto, sus bytes, su ETag, lo que declara su cabecera y el nombre del archivo con hash. */
export type CoreLoaded = { texto: string; bytes: Uint8Array<ArrayBuffer>; etag: string; der: string; zod: string; plugins: ReadonlySet<string>; archivo: string };
/** @deprecated Renombrado a `CoreLoaded` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type NucleoCargado = CoreLoaded;

/** El núcleo que el manifiesto declara: su URL con hash (relativa al `basePath`), su ETag, sus bytes y de qué DER y zod salió. */
export type PublicCore = { url: string; etag: string; bytes: number; der: string; zod: string };
/** @deprecated Renombrado a `PublicCore` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PublicNucleo = PublicCore;

/** Una ruta irregular que un módulo expone por `call()`: su método, su camino (relativo al `basePath`) y si es pública. */
export type PublicRoute = { metodo: string; path: string; publica: boolean };
/** @deprecated Renombrado a `PublicRoute` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PublicRuta = PublicRoute;

/** Una acción de un módulo: su nombre, el path que envuelve, si quedó como método del plugin y qué le faltó para poder emitirse. */
export type PublicAction = { nombre: string; path: string; emitido: boolean; falta?: string[]};
/** Un módulo ESM servido: su nombre, su URL con hash, su ETag, sus bytes, sus entidades, sus rutas irregulares y sus acciones. */
export type PublicModule = { nombre: string; url: string; tipos: string; etag: string; bytes: number; entidades: string[]; rutas: PublicRoute[]; acciones: PublicAction[] };
/** @deprecated Renombrado a `PublicModule` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PublicModulo = PublicModule;

/**
 * El manifiesto de `GET public-controllers`: el contrato del servidor (como `GET contratos`) más el núcleo y los módulos de cliente.
 * El tipo SALE del Zod (`z.infer`): las props opcionales admiten `undefined` (como las produce el Zod que lo valida).
 */
export type PublicControllers = z.infer<typeof ZPublicControllers>;
/** Lo canónico del manifiesto: todo menos `generado` (lo que build y runtime producen byte a byte igual; `generado` lo pone quien sirve). */
export type ManifiestoCanonical = Omit<PublicControllers, "generado">;
/** @deprecated Renombrado a `ManifiestoCanonical` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ManifiestoCanonico = ManifiestoCanonical;

/**
 * El artefacto de `generarControllersCliente` (lo escribe `deno task controllers:build` y lo regenera el runtime «si falta»):
 * `contrato` = la huella de lo montado (si no coincide con la del router vivo, el artefacto está viejo), `archivos` = el
 * texto de cada archivo servido (núcleo, módulos `.js` y sus `.d.ts`) y `sha256` = la integridad de todo lo anterior.
 * El tipo SALE del Zod (`z.infer`): es lo que el Zod valida y devuelve.
 */
export type ArtifactControllers = z.infer<typeof ZArtifactControllers>;
/** @deprecated Renombrado a `ArtifactControllers` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ArtefactoControllers = ArtifactControllers;

/** De dónde salió lo que se sirve: del artefacto construido o regenerado en el runtime (porque faltaba o no coincidía). */
type OriginControllers = "artefacto" | "generado";
/** Cuándo genera el runtime: «si-falta» (defecto: si el artefacto falta o no coincide), «siempre» o «nunca» (sólo el artefacto). */
type ModeRuntime = "siempre" | "si-falta" | "nunca";
/** Configuración del plugin: el módulo de las entidades propias del consumidor, la ruta (Deno) del artefacto construido y el modo del runtime. */
export type ConfigPublicControllers = { dominio: string; artefacto?: string; runtime?: ModeRuntime};
/**
 * Servicios del consumidor: `nucleo` devuelve el texto de `core.js` (para quien no puede leerlo del disco, como un Worker);
 * `artefacto` el texto del artefacto construido (`null` si no hay) y `guardar` recibe el artefacto regenerado para cachearlo.
 */
export type ServicesPublicControllers = { nucleo?: (() => string | Promise<string>); artefacto?: (() => string | null | Promise<string | null>); guardar?: ((text: string, version: string) => void | Promise<void>)};
/** @deprecated Renombrado a `ServicesPublicControllers` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ServiciosPublicControllers = ServicesPublicControllers;

/** Un archivo que sirve `GET public-controllers/{*ruta}`: sus bytes, su ETag, su tipo MIME y (en un `.js`) el nombre de su `.d.ts`. */
export type FileServed = { bytes: Uint8Array<ArrayBuffer>; etag: string; tipo: string; tipos?: string};
/** @deprecated Renombrado a `FileServed` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ArchivoServido = FileServed;

/** Lo publicado por un router: el manifiesto canónico, los archivos por su nombre y de dónde salió. */
export type Published = { manifiesto: ManifiestoCanonical; archivos: Map<string, FileServed>; origen: OriginControllers; generado: string };
/** @deprecated Renombrado a `Published` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Publicado = Published;

/** Un módulo ya generado: su manifiesto y sus dos archivos (el `.js` y su `.d.ts`) por nombre. */
export type ModuleGenerated = { publico: PublicModule; archivos: Record<string, string> };
/** @deprecated Renombrado a `ModuleGenerated` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ModuloGenerado = ModuleGenerated;


/** Zod del núcleo que declara el manifiesto. */
const ZPublicCore = z.object({ url: z.string(), etag: z.string(), bytes: z.number().int().nonnegative(), der: z.string(), zod: z.string() });
/** Zod de una ruta irregular de un módulo. */
const ZPublicRoute = z.object({ metodo: z.string(), path: z.string(), publica: z.boolean() });
/** Zod de una acción de un módulo. */
const ZPublicAction = z.object({ nombre: z.string(), path: z.string(), emitido: z.boolean(), falta: z.array(z.string()).optional() });
/** Zod de un módulo servido. */
const ZPublicModule = z.object({ nombre: z.string(), url: z.string(), tipos: z.string(), etag: z.string(), bytes: z.number().int().nonnegative(), entidades: z.array(z.string()), rutas: z.array(ZPublicRoute), acciones: z.array(ZPublicAction) });
/** Zod del manifiesto completo (lo que valida quien lo descarga). */
export const ZPublicControllers = ZContracts.extend({ basePath: z.string(), core: ZPublicCore, modulos: z.array(ZPublicModule) });
/** Zod del artefacto construido (lo que valida el runtime antes de servirlo). */
export const ZArtifactControllers = z.object({ formato: z.literal(1), version: z.string(), contrato: z.string(), manifiesto: ZPublicControllers.omit({ generado: true }), archivos: z.record(z.string(), z.string()), sha256: z.string() })
/** @deprecated Renombrado a `ZArtifactControllers` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZArtefactoControllers = ZArtifactControllers;
;
/** Zod del artefacto sin validar su forma interna (deja las claves en el orden en que llegaron, para medir su integridad). */
export const ZCrudoArtifact = z.looseObject({ formato: z.unknown(), version: z.unknown(), contrato: z.unknown(), manifiesto: z.unknown(), archivos: z.unknown() })
/** @deprecated Renombrado a `ZCrudoArtifact` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCrudoArtefacto = ZCrudoArtifact;
;
/** Zod de la configuración del plugin. */
export const ZPublicControllersConfig = z.strictObject({ dominio: z.string().trim().min(1).max(60).regex(/^[A-Za-z0-9_-]+$/).default("dominio"), artefacto: z.string().min(1).optional(), runtime: z.enum(["siempre", "si-falta", "nunca"]).default("si-falta") });

/** Un hallazgo de `tools/detect-vendor-controllers.ts`: qué regla, en qué archivo (relativo al front) y por qué. */
export type FindingVendor = { tipo: "vendor-der" | "vendor-cliente" | "import-der" | "schemas-duplicados"; archivo: string; detalle: string };
/** @deprecated Renombrado a `FindingVendor` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type HallazgoVendor = FindingVendor;

/** Zod de lo mínimo que el detector lee del manifiesto (o de `GET contratos`): los nombres de las entidades. */
export const ZContractMin = z.object({ entidades: z.array(z.looseObject({ singular: z.string().optional(), plural: z.string().optional() })) })
/** @deprecated Renombrado a `ZContractMin` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZContratoMinimo = ZContractMin;
;
