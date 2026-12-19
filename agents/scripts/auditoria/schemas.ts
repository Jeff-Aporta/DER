/**
 * Los tipos COMPARTIDOS de la auditoría de DER (la biblioteca, los detectores y el informe).
 *
 * Los tipos que usa un solo fichero viven en ese fichero; los que usa el grupo, aquí.
 *
 * @module
 */
import type { ColumnDef, PluginDef } from "../../../src/00-common/schemas.ts";

/** Una ruta declarada por un plugin (la irregular, la de raíz o la de una entidad). */
export type RutaAuditada = { method?: string; path: string; alias?: string; pks?: boolean; prefix?: string; security?: unknown };

/** Una entidad de un plugin, vista como la necesitan los detectores (en las pruebas puede ser de mentira). */
export type EntidadAuditada = { clave?: string; name?: string; singular?: string; plural?: string; table?: string; schema?: { columns?: Record<string, Partial<ColumnDef>>; primaryKey?: readonly string[] }; paths?: Record<string, RutaAuditada>; endpoints?: Record<string, { path?: string; alias?: string }>; exposed?: boolean; expose?: readonly string[] };

/** La `PluginDef` de un plugin, vista como la necesitan los detectores (en las pruebas puede ser de mentira). */
export type DefAuditado = { name: string; singular?: string; plural?: string; alias?: Record<string, string>; entities?: Record<string, EntidadAuditada>; irregularPaths?: Record<string, RutaAuditada>; rootPaths?: Record<string, RutaAuditada>; mcp?: unknown };

/** Un plugin descubierto en el repo (su carpeta y sus ficheros). */
export type Plugin = { grupo?: string; nombre: string; dir: string; rel: string; ficheros: string[] };

/** Un plugin con su `def` ya cargada (o el error con el que no se pudo cargar). */
export type PluginCargado = Plugin & { def: PluginDef | null; error: string | null };

/** El contexto que comparten los detectores: el repo barrido y los plugins cargados. */
export type Ctx = { raiz: string; transversales?: string; raizVPS?: string; ficheros: string[]; plugins: Plugin[]; textos: Map<string, string>; cargados?: PluginCargado[] };

/** Cómo se usa el símbolo de un export muerto (en su propio fichero, en ninguno o es un reexport). */
export type UsoHallazgo = "propio" | "ninguno" | "reexport";

/** Un hallazgo de un detector: la regla que se rompió, el fichero, la línea y el porqué. */
export type Hallazgo = { regla: string; fichero: string; linea: number; mensaje: string; detalle: string; uso?: UsoHallazgo; campo?: string; clave?: string; viejo?: string; nuevo?: string };

/** Lo que devuelve un detector: sus hallazgos. */
export type Resultado = { hallazgos: Hallazgo[] };

/** Lo que dice un detector en el informe: su nombre, su título y sus hallazgos. */
export type ResultadoDetector = { nombre: string; titulo: string; hallazgos: Hallazgo[] };

/** Un plugin que no se pudo cargar (el informe lo avisa). */
export type ErrorCarga = { plugin: string; error: string | null };

/** El informe completo de la auditoría. */
export type Informe = { raiz: string; transversales: string; resultados: ResultadoDetector[]; erroresCarga: ErrorCarga[] };

/** Un `export` declarado en un texto (con su clase, su nombre y su posición). */
export type ExportDeclarado = { clase: string; nombre: string; pos: number; linea: number };

/** Un miembro de una unión de tipos (un trozo del tipo). */
export type MiembroUnion = { inicio: number; fin: number; texto: string };

/** Una prop opcional hallada en un texto (con su tipo y sus miembros). */
export type PropOpcional = { prop: string; tipo: string; pos: number; linea: number; inicio: number; fin: number; miembros: MiembroUnion[]; indiceUndefined: number };

/** Una columna de una entidad en la forma plana de la auditoría. */
export type ColumnaPlana = { nombre: string; col: Partial<ColumnDef> };

/** Una entidad en la forma plana de la auditoría. */
export type EntidadPlana = { clave: string; name: string; singular: string; plural: string; table: string; columnas: ColumnaPlana[] };

/** Una ruta ya resuelta de un plugin (su singular, su plural o el de una entidad). */
export type RutaResuelta = { campo: string; valor: string; clave: string };

/** El contexto que recibe un detector (lo mínimo que usa: la raíz y, si los hay, los plugins cargados). */
export type CtxDetector = { raiz: string; plugins?: Plugin[]; cargados?: PluginCargado[]; ficheros?: string[]; textos?: Map<string, string>; transversales?: string; raizVPS?: string };
