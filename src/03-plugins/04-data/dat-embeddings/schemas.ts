/**
 * schemas.ts (plugin de embeddings) — tipos (uno por línea) y contratos Zod compartidos por client y server. Sólo `zod`.
 * Las reglas de purga son datos: identificadores con forma validada aquí y contra las entidades en `rules.ts`; nunca SQL libre.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/embeddings.md
 */
import { z } from "zod";

import { exposed, security } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { McpPluginDef, TableRename, ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** La puerta de las entidades de embeddings: se publican, pero sólo de lectura (el CRUD no las escribe). */
export const BASE_ONLY_READ = { exposed, administrable: false, security } as const
/** @deprecated Renombrado a `BASE_ONLY_READ` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const BASE_SOLO_LECTURA = BASE_ONLY_READ;
;

/** Caducidad de los embeddings: una fila de la caché con más de estos días se purga (regla `caducidad`). */
export const TTL_EMBEDDINGS_DAYS = 180
/** @deprecated Renombrado a `TTL_EMBEDDINGS_DAYS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TTL_EMBEDDINGS_DIAS = TTL_EMBEDDINGS_DAYS;
;
/** Una entrada de caché sin ningún hit en esta ventana se purga; un hit refresca la ventana (regla `cache-sin-hit`). */
export const TTL_CACHE_WITHOUT_HIT_DAYS = 15
/** @deprecated Renombrado a `TTL_CACHE_WITHOUT_HIT_DAYS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TTL_CACHE_SIN_HIT_DIAS = TTL_CACHE_WITHOUT_HIT_DAYS;
;
/** Un perfil de usuario sin interacción en esta ventana pierde su vector; la fila se conserva con sus preferencias. */
export const TTL_USUARIO_DAYS = 720
/** @deprecated Renombrado a `TTL_USUARIO_DAYS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TTL_USUARIO_DIAS = TTL_USUARIO_DAYS;
;
/** Versión del algoritmo de proyección (entra al id de la proyección): cambiarla exige subir este número. */
export const VERSION_PROJECTION = 1
/** @deprecated Renombrado a `VERSION_PROJECTION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VERSION_PROYECCION = VERSION_PROJECTION;
;

// ===================================================================================== configuración

/** Método de reducción: `ninguna` (solo decimales), `truncar` (primeras N dimensiones) o `aleatoria` (proyección dispersa con semilla, sirve a modelos no entrenados para truncarse como bge-m3). */
export type ReductionMethod = "ninguna" | "truncar" | "aleatoria";
/** Reducción por modelo: `dims` destino, `decimales` 1..4 (1-2 ocupan 1 byte por dimensión, 3-4 dos; sin decimales, float32 de 4 bytes) y `semilla` de la proyección aleatoria. */
export type ReductionConfig = z.infer<typeof ZReduction>;
/** Modelo: `id` del proveedor (columna `modelo`), `dims` que entrega, `proveedor` clave en `services`, `lote` textos por llamada, `maxTexto` caracteres y `reduccion`. */
export type ModeloCfg = z.infer<typeof ZModelo>;
/** Tipo de referencia de una fila: `documento` (un registro de una entidad) o `consulta` (texto de búsqueda, `id` vacío). */
export type TipoReference = "documento" | "consulta";
/** @deprecated Renombrado a `TipoReference` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TipoReferencia = TipoReference;

/** A qué filas aplica una regla: `entidad` (plural, o `*` en consultas sin entidad), `tipo` y `modelo` (id). Vacío = todo. */
export type Alcance = z.infer<typeof ZAlcance>;
/** Operador de una condición sobre la entidad referida; `masDeDias` compara una fecha con `ahora - valor` días. */
export type ConditionOperator = "eq" | "ne" | "lt" | "lte" | "gt" | "gte" | "in" | "nulo" | "noNulo" | "masDeDias";
/** Condición sobre una columna de la entidad referida (se valida contra su definición). */
export type Condition = z.infer<typeof ZCondition>;
/**
 * Regla de purga. Criterios en AND: `sinHitsDias` (último hit, o creación si nunca hubo, más viejo que), `edadDias`, `hitsMenorQue`,
 * `donde` (condiciones en AND sobre la entidad de `alcance.entidad`) y `huerfanos` (el registro ya no existe; junto a `donde` cuenta
 * como O: cumple `donde` o ya no existe). `todo: true` confirma borrar todo el alcance. `soloPresion` la reserva para la purga
 * por tamaño. `excluirDeGeneral` saca su alcance del tiempo general. Menor `prioridad` corre antes.
 */
export type RulePurge = z.infer<typeof ZRulePurge>;
/** @deprecated Renombrado a `RulePurge` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ReglaPurga = RulePurge;

/** Tiempo general: filas sin hits en `sinHitsDias`, salvo las de reglas con `excluirDeGeneral`. */
export type PurgeGeneral = z.infer<typeof ZPurgeGeneral>;
/** @deprecated Renombrado a `PurgeGeneral` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PurgaGeneral = PurgeGeneral;

/** Purga por tamaño: al superar `maxFilas` o `maxBytes` baja hasta `objetivoPct` %, por `orden` (reglas `soloPresion`; sin él, por prioridad) y al final `ultimoRecurso` (`lru` o `ninguno`). */
export type PressureConfig = z.infer<typeof ZPresion>;
/** Purga: `general`, `obsoletas` (filas de una proyección que ya no es la vigente de su modelo, default true), `reglas`, `presion`, `lote` filas por tanda y `maxLotes` tandas por corrida. */
export type PurgeCfg = z.infer<typeof ZPurge>;
/** @deprecated Renombrado a `PurgeCfg` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PurgaCfg = PurgeCfg;

/** Alimentación periódica de una entidad: `columnas` que forman el texto, `etiquetas` por columna, `donde` (where de DER) y `lote`. */
export type FeedingConfig = z.infer<typeof ZFeed>;
/** Búsqueda: `indice` clave en `services` (sin él, coseno sobre la caché), `exactas` columnas por entidad, `limite`, `minScore`, `maxCandidatos` de la búsqueda local. */
export type SearchCfg = z.infer<typeof ZSearch>;
/** @deprecated Renombrado a `SearchCfg` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type BusquedaCfg = SearchCfg;

/** Normalización del texto antes de la huella y del modelo: `minusculas` (default true); espacios y Unicode siempre. */
export type NormalizationConfig = z.infer<typeof ZNormalization>;
/** Perfiles de usuario embebidos: `diasSinInteraccion` para retirar el vector (720) y `limiteSimilares` por defecto. */
export type UsersCfg = z.infer<typeof ZUsers>;
/** @deprecated Renombrado a `UsersCfg` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type UsuariosCfg = UsersCfg;

/**
 * Configuración del plugin (`createServer(embeddingsServer, { db, cfg, services })`). `db` o `ruta` es el archivo SQLite
 * PROPIO de la caché (sin él, memoria); `usuarios` ajusta los perfiles de usuario, que viven en la base principal.
 */
export type EmbeddingsConfig = { modeloDefecto?: string; modelos: Record<string, ModeloCfg>; normalizacion?: NormalizationConfig; alimentacion?: Record<string, FeedingConfig> | undefined; busqueda?: SearchCfg; purga?: PurgeCfg; db?: string; ruta?: string; usuarios?: UsersCfg};

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const PLURAL = /^(\*|[A-Za-z_][A-Za-z0-9_-]*(\/[A-Za-z_][A-Za-z0-9_-]*)*)$/;
const NAME = /^[a-z0-9][a-z0-9_-]{0,59}$/;
/** Nombres de pasos de la corrida: una regla no puede llamarse así. */
export const STEPS_RESERVED: readonly string[] = ["general", "obsoletas", "presion", "lru", "usuarios"]
/** @deprecated Renombrado a `STEPS_RESERVED` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PASOS_RESERVADOS = STEPS_RESERVED;
;
/** Máximo de parámetros que suman las reglas: D1 admite 100 por sentencia y la simulación encadena todas. */
export const MAX_PARAMETERS_RULES = 90
/** @deprecated Renombrado a `MAX_PARAMETERS_RULES` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_PARAMETROS_REGLAS = MAX_PARAMETERS_RULES;
;

const ZIdent = z.string().regex(IDENT, "identificador inválido");
const ZPlural = z.string().regex(PLURAL, "entidad inválida");
const ZDays = z.number().positive().max(36500);
const ZEscalar = z.union([z.string().max(500), z.number().finite(), z.boolean()]);
const ZAlcance = z.object({ entidad: ZPlural.optional(), tipo: z.enum(["documento", "consulta"]).optional(), modelo: z.string().min(1).max(120).optional() }).strict();
const WITHOUT_VALUE: readonly string[] = ["nulo", "noNulo"];
const ZCondition = z.object({ columna: ZIdent, op: z.enum(["eq", "ne", "lt", "lte", "gt", "gte", "in", "nulo", "noNulo", "masDeDias"]), valor: z.union([ZEscalar, z.array(z.union([z.string().max(500), z.number().finite()])).min(1).max(20)]).optional() }).strict().superRefine((c, ctx) => {
  if (WITHOUT_VALUE.includes(c.op) && c.valor !== undefined) ctx.addIssue({ code: "custom", message: `${c.op} no lleva valor` });
  if (!WITHOUT_VALUE.includes(c.op) && c.valor === undefined) ctx.addIssue({ code: "custom", message: `${c.op} requiere valor` });
  if (c.op === "in" && !Array.isArray(c.valor)) ctx.addIssue({ code: "custom", message: "in requiere una lista" });
  if (c.op !== "in" && Array.isArray(c.valor)) ctx.addIssue({ code: "custom", message: `${c.op} no admite lista` });
  if (c.op === "masDeDias" && (typeof c.valor !== "number" || c.valor <= 0)) ctx.addIssue({ code: "custom", message: "masDeDias requiere días positivos" });
});
/** Zod estricto de una regla de purga (forma; las columnas se validan contra la entidad al armar y al correr). */
export const ZRulePurge = z.object({ nombre: z.string().regex(NAME, "nombre inválido: minúsculas, números, - y _"), descripcion: z.string().max(300).optional(), prioridad: z.number().int().min(0).max(100000).optional(), activa: z.boolean().optional(), alcance: ZAlcance.optional(), sinHitsDias: ZDays.optional(), edadDias: ZDays.optional(), hitsMenorQue: z.number().int().min(1).optional(), donde: z.array(ZCondition).min(1).max(10).optional(), huerfanos: z.boolean().optional(), todo: z.boolean().optional(), soloPresion: z.boolean().optional(), excluirDeGeneral: z.boolean().optional() }).strict().superRefine((r, ctx) => {
  if (STEPS_RESERVED.includes(r.nombre)) ctx.addIssue({ code: "custom", message: `"${r.nombre}" es un nombre reservado` });
  const criterio = r.sinHitsDias !== undefined || r.edadDias !== undefined || r.hitsMenorQue !== undefined || !!r.donde || !!r.huerfanos;
  if (!criterio && !r.todo && !r.soloPresion && !r.excluirDeGeneral) ctx.addIssue({ code: "custom", message: `Regla "${r.nombre}" sin criterio: use todo: true para borrar todo su alcance` });
  if (criterio && r.todo) ctx.addIssue({ code: "custom", message: `Regla "${r.nombre}": todo: true no se combina con otros criterios` });
  const cruza = !!r.donde || !!r.huerfanos;
  if (cruza && (!r.alcance?.entidad || r.alcance.entidad === "*")) ctx.addIssue({ code: "custom", message: `Regla "${r.nombre}": donde y huerfanos requieren alcance.entidad` });
  if (cruza && r.alcance?.tipo === "consulta") ctx.addIssue({ code: "custom", message: `Regla "${r.nombre}": una consulta no referencia ningún registro` });
})
/** @deprecated Renombrado a `ZRulePurge` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZReglaPurga = ZRulePurge;
;
const ZPresion = z.object({ maxFilas: z.number().int().positive().optional(), maxBytes: z.number().int().positive().optional(), objetivoPct: z.number().int().min(1).max(100).optional(), orden: z.array(z.string().min(1)).optional(), ultimoRecurso: z.enum(["lru", "ninguno"]).optional() }).strict();
const ZReduction = z.object({ metodo: z.enum(["ninguna", "truncar", "aleatoria"]).optional(), dims: z.number().int().positive().optional(), decimales: z.number().int().min(1).max(4).optional(), semilla: z.number().int().min(0).max(4294967295).optional() }).strict();
const ZModelo = z.object({ id: z.string().min(1).max(120), dims: z.number().int().positive().max(8192), proveedor: z.string().min(1), lote: z.number().int().min(1).max(500).optional(), maxTexto: z.number().int().positive().optional(), reduccion: ZReduction.optional() }).strict().superRefine((m, ctx) => {
  const r = m.reduccion;
  if (!r) return;
  const method = r.metodo ?? "aleatoria";
  if (method === "ninguna" && r.dims !== undefined && r.dims !== m.dims) ctx.addIssue({ code: "custom", message: "metodo ninguna no cambia dims" });
  if (method !== "ninguna" && (r.dims === undefined || r.dims >= m.dims)) ctx.addIssue({ code: "custom", message: `reduccion.dims debe ser menor que ${m.dims}` });
});
const ZFeed = z.object({ columnas: z.array(ZIdent).min(1), etiquetas: z.record(ZIdent, z.string()).optional(), donde: z.record(z.string(), z.unknown()).optional(), lote: z.number().int().min(1).max(500).optional() }).strict();
const ZSearch = z.object({ indice: z.string().min(1).optional(), exactas: z.record(ZPlural, z.array(ZIdent).min(1)).optional(), limite: z.number().int().min(1).max(100).optional(), minScore: z.number().min(-1).max(1).optional(), maxCandidatos: z.number().int().min(1).max(50000).optional() }).strict();
const ZUsers = z.object({ diasSinInteraccion: ZDays.optional(), limiteSimilares: z.number().int().min(1).max(100).optional() }).strict();

/** Parámetros SQL que aporta una regla en el peor caso (límite de D1). */
function parametersOf(r: RulePurge): number {
  const alcance = Object.keys(r.alcance ?? {}).length;
  const criterios = [r.sinHitsDias, r.edadDias, r.hitsMenorQue].filter((x) => x !== undefined).length;
  const donde = (r.donde ?? []).reduce((n, c) => n + (Array.isArray(c.valor) ? c.valor.length : 1), 0);
  return alcance + criterios + donde + 1;
}

/** Revisa un conjunto de reglas: nombres únicos y presupuesto de parámetros; retorna los errores. */
export function ruleErrors(rules: RulePurge[]): string[] {
  const names = rules.map((r) => r.nombre);
  const repetidos = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
  const parameters = rules.reduce((n, r) => n + parametersOf(r), 0);
  return [...repetidos.map((n) => `Regla repetida: ${n}`), ...(parameters > MAX_PARAMETERS_RULES ? [`Las reglas suman ${parameters} parámetros (máximo ${MAX_PARAMETERS_RULES})`] : [])];
}

/** Zod del tiempo general de la purga (filas sin hits). */
const ZPurgeGeneral = z.object({ sinHitsDias: ZDays }).strict();
const ZPurge = z.object({ general: ZPurgeGeneral.optional(), obsoletas: z.boolean().optional(), reglas: z.array(ZRulePurge).max(20).optional(), presion: ZPresion.optional(), lote: z.number().int().min(1).max(5000).optional(), maxLotes: z.number().int().min(1).max(1000).optional() }).strict().superRefine((p, ctx) => {
  for (const message of ruleErrors(p.reglas ?? [])) ctx.addIssue({ code: "custom", message });
  const presion = new Set((p.reglas ?? []).filter((r) => r.soloPresion).map((r) => r.nombre));
  for (const n of p.presion?.orden ?? []) if (!presion.has(n)) ctx.addIssue({ code: "custom", message: `presion.orden: "${n}" no es una regla soloPresion` });
  if (p.presion && p.presion.maxFilas === undefined && p.presion.maxBytes === undefined) ctx.addIssue({ code: "custom", message: "presion requiere maxFilas o maxBytes" });
});
/** Zod de la normalizacion del texto (minusculas por defecto). */
const ZNormalization = z.object({ minusculas: z.boolean().optional() }).strict();
/** Zod estricto de la configuración completa. */
export const ZEmbeddingsConfig: ZodOf<EmbeddingsConfig> = z.object({ modeloDefecto: z.string().min(1).optional(), modelos: z.record(z.string().min(1), ZModelo), normalizacion: ZNormalization.optional(), alimentacion: z.record(ZPlural, ZFeed).optional(), busqueda: ZSearch.optional(), purga: ZPurge.optional(), db: z.string().min(1).max(500).optional(), ruta: z.string().min(1).max(500).optional(), usuarios: ZUsers.optional() }).strict().superRefine((c, ctx) => {
  const keys = Object.keys(c.modelos);
  if (!keys.length) ctx.addIssue({ code: "custom", message: "Falta al menos un modelo" });
  if (c.modeloDefecto && !c.modelos[c.modeloDefecto]) ctx.addIssue({ code: "custom", message: `modeloDefecto "${c.modeloDefecto}" no existe` });
  if (!c.modeloDefecto && keys.length > 1) ctx.addIssue({ code: "custom", message: "Con varios modelos, modeloDefecto es obligatorio" });
  if (c.db && c.ruta) ctx.addIssue({ code: "custom", message: "Use db o ruta para la base de embeddings, no ambos" });
});

// ===================================================================================== operaciones

/** Texto a embeber con su referencia. Sin `entidad`: consulta suelta (`entidad` = `*`). Con `id`: documento. */
export type ItemEmbeber = z.infer<typeof ZItemEmbeber>;
/** Entrada de `embeber`. */
export type EmbeberInput = { items: (string | ItemEmbeber)[]; modelo?: string};
/** Resultado de `embeber`: vectores en el orden de entrada, ya reducidos (hit y miss devuelven lo mismo). */
export type EmbeberResult = { modelo: string; dims: number; iproyeccion: string; vectores: number[][]; hits: number; misses: number };
/** @deprecated Renombrado a `EmbeberResult` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EmbeberResultado = EmbeberResult;

/** Entrada de `buscar`: `filtros` where de DER por entidad; `filtroIndice` pasa tal cual al índice externo. */
export type SearchInput = { q: string; entidades?: string[]; limite?: number; modelo?: string; filtros?: Record<string, Record<string, unknown>> | undefined; filtroIndice?: Record<string, unknown> | undefined };
/** @deprecated Renombrado a `SearchInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type BuscarInput = SearchInput;

/** Resultado de búsqueda: `origen` exacta > contiene > embedding (ese orden es la prioridad). */
export type ResultSearch = { entidad: string; id: string; score: number; origen: "exacta" | "contiene" | "embedding" };
/** @deprecated Renombrado a `ResultSearch` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResultadoBusqueda = ResultSearch;

/** Respuesta de `buscar`: `semantica` false si faltó el proveedor (solo coincidencias de texto). */
export type SearchResult = { q: string; semantica: boolean; resultados: ResultSearch[] };
/** @deprecated Renombrado a `SearchResult` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type BusquedaResultado = SearchResult;

/** Entrada de `purgar`: `simular` no borra; `reglas` reemplaza las configuradas; `solo` limita a esos pasos; `ahora` fija el reloj (ISO). */
export type PurgeInput = { simular?: boolean; reglas?: RulePurge[]; solo?: string[]; ahora?: string};
/** @deprecated Renombrado a `PurgeInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PurgarInput = PurgeInput;

/** Fila de muestra de un paso de purga (nunca el vector). */
export type SamplePurge = { huella: string; entidad: string; id: string; tipo: string; modelo: string; hits: number; fultimohit: string | null };
/** @deprecated Renombrado a `SamplePurge` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MuestraPurga = SamplePurge;

/** Lo que un paso borró o borraría. `estimado`: en simulación bajo presión, la parte proporcional al exceso. */
export type StepPurge = { paso: string; fase: "regla" | "presion"; filas: number; bytes: number; estimado: boolean; muestra: SamplePurge[] };
/** @deprecated Renombrado a `StepPurge` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PasoPurga = StepPurge;

/** Tamaño de la caché. */
export type SizeCache = { filas: number; bytes: number };
/** @deprecated Renombrado a `SizeCache` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TamanoCache = SizeCache;

/** Estado de la presión en una corrida. */
export type PressureReport = { activada: boolean; maxFilas: number | null; maxBytes: number | null; objetivoFilas: number | null; objetivoBytes: number | null };
/** Informe de `purgar`. `pendiente`: se agotó el presupuesto de la corrida (`lote` × `maxLotes`); falta otra corrida. `usuarios`: paso de perfiles en la base principal. */
export type ReportPurge = { simulacion: boolean; ahora: string; inicial: SizeCache; final: SizeCache; pasos: StepPurge[]; presion: PressureReport; pendiente: boolean; usuarios: ReportUsers };
/** @deprecated Renombrado a `ReportPurge` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type InformePurga = ReportPurge;

/** Fila de estadísticas: `filas`/`bytes` actuales; `hits`/`misses`/`purgadas` acumulados (sobreviven a la purga). */
export type StatisticsGroup = { filas: number; bytes: number; hits: number; misses: number; purgadas: number; tasa: number };
/** @deprecated Renombrado a `StatisticsGroup` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadisticaGrupo = StatisticsGroup;

/** Estadística por modelo. */
export type StatisticsModelo = StatisticsGroup & { modelo: string; dims: number };
/** @deprecated Renombrado a `StatisticsModelo` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadisticaModelo = StatisticsModelo;

/** Estadística por referencia. */
export type StatisticsReference = StatisticsGroup & { tipo: string; entidad: string };
/** @deprecated Renombrado a `StatisticsReference` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadisticaReferencia = StatisticsReference;

/** Respuesta de `estadisticas`: `tasa` = hits / (hits + misses). */
export type Statistics = { total: StatisticsGroup; porModelo: StatisticsModelo[]; porReferencia: StatisticsReference[] };
/** @deprecated Renombrado a `Statistics` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Estadisticas = Statistics;

/** Entrada de `alimentar`: una `entidad` o todas las configuradas; `lote` por entidad; `reiniciar` vuelve al principio. */
export type FeedInput = { entidad?: string; lote?: number; reiniciar?: boolean};
/** @deprecated Renombrado a `FeedInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AlimentarInput = FeedInput;

/** Avance de `alimentar` por entidad. */
export type ProgressFeed = { entidad: string; procesados: number; hits: number; misses: number; cursor: string | null; terminado: boolean };
/** @deprecated Renombrado a `ProgressFeed` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AvanceAlimentar = ProgressFeed;

/** Respuesta de `alimentar`. */
export type FeedResult = { avances: ProgressFeed[] };
/** @deprecated Renombrado a `FeedResult` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AlimentarResultado = FeedResult;

/** Fila de `embeddings_usuarios` (base PRINCIPAL): el perfil embebido de un usuario; `vector` es base64url y nunca sale por CRUD. */
export type ProfileUsuario = { iusuario: string; vector: string | null; dims: number; modelo: string | null; preferencias: Record<string, unknown> | null; fhactualizado: string | null; fhinteraccion: string | null };
/** @deprecated Renombrado a `ProfileUsuario` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PerfilUsuario = ProfileUsuario;

/** Fila cruda del perfil leída de la base principal (preferencias sin tipar; la fecha ya como texto). */
export type RowProfile = { iusuario: string; vector: string | null; dims: number; modelo: string | null; preferencias: unknown; fhactualizado: string | null; fhinteraccion: string | null };
/** @deprecated Renombrado a `RowProfile` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FilaPerfil = RowProfile;

/** Entrada de `POST embeddings/s/usuarios/perfil`: `textos` o `vector` crudo del modelo (al menos uno) y `preferencias`. */
export type UpdateProfileInput = { iusuario: string; textos?: string[]; vector?: number[]; preferencias?: Record<string, unknown> | undefined; modelo?: string; interaccion?: boolean};
/** @deprecated Renombrado a `UpdateProfileInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ActualizarPerfilInput = UpdateProfileInput;

/** Resultado de `POST embeddings/s/usuarios/perfil`. */
export type ProfileResult = { iusuario: string; modelo: string | null; dims: number; iproyeccion: string | null; actualizado: boolean; fhactualizado: string | null; fhinteraccion: string | null };
/** @deprecated Renombrado a `ProfileResult` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PerfilResultado = ProfileResult;

/** Entrada de `POST embeddings/s/usuarios/similares`. */
export type SimilarUsersInput = { iusuario: string; limite?: number; minimo?: number; modelo?: string};
/** @deprecated Renombrado a `SimilarUsersInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SimilaresUsuariosInput = SimilarUsersInput;

/** Un usuario parecido por coseno, con sus preferencias para recomendar. */
export type SimilarUsuario = { iusuario: string; score: number; preferencias: Record<string, unknown> | null };
/** Resultado de `POST embeddings/s/usuarios/similares`. */
export type SimilarResult = { iusuario: string; modelo: string | null; dims: number; resultados: SimilarUsuario[] };
/** @deprecated Renombrado a `SimilarResult` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SimilaresResultado = SimilarResult;

/** Muestra del paso `usuarios` de la purga (el vector retirado; `fhinteraccion` es la última interacción). */
export type SampleUsuario = { iusuario: string; fhinteraccion: string | null };
/** @deprecated Renombrado a `SampleUsuario` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MuestraUsuario = SampleUsuario;

/** Paso `usuarios` del informe de purga: `expirados` perdieron el vector; la fila y sus preferencias se conservan. */
export type ReportUsers = { dias: number; expirados: number; muestra: SampleUsuario[] };
/** @deprecated Renombrado a `ReportUsers` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type InformeUsuarios = ReportUsers;

/** Depuración de `GET embeddings/s/reglas`: orden efectivo, errores contra las entidades y proyecciones vigentes. */
export type RulesExplanation = { orden: string[]; presion: string[]; errores: string[]; reglas: RulePurge[]; proyecciones: Projection[] };

/** Zod de un item a embeber (un documento: `entidad` + `id`; una consulta: solo el texto). */
const ZItemEmbeber = z.object({ texto: z.string(), entidad: ZPlural.optional(), id: z.union([z.string().max(200), z.number()]).optional(), tipo: z.enum(["documento", "consulta"]).optional() }).strict();
/** Zod de `POST embeddings/s/embeber`. */
export const ZEmbeberInput: ZodOf<EmbeberInput> = z.object({ items: z.array(z.union([z.string(), ZItemEmbeber])).min(1).max(500), modelo: z.string().min(1).optional() }).strict();
/** Zod de `POST embeddings/s/buscar`. */
export const ZSearchInput: ZodOf<SearchInput> = z.object({ q: z.string().trim().min(1).max(2000), entidades: z.array(ZPlural).min(1).max(50).optional(), limite: z.number().int().min(1).max(100).optional(), modelo: z.string().min(1).optional(), filtros: z.record(ZPlural, z.record(z.string(), z.unknown())).optional(), filtroIndice: z.record(z.string(), z.unknown()).optional() }).strict()
/** @deprecated Renombrado a `ZSearchInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZBuscarInput = ZSearchInput;
;
/** Zod de `POST embeddings/s/purgar`. */
export const ZPurgeInput: ZodOf<PurgeInput> = z.object({ simular: z.boolean().optional(), reglas: z.array(ZRulePurge).max(20).optional(), solo: z.array(z.string().min(1)).min(1).optional(), ahora: z.iso.datetime().optional() }).strict()
/** @deprecated Renombrado a `ZPurgeInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZPurgarInput = ZPurgeInput;
;
/** Zod de `POST embeddings/s/alimentar`. */
export const ZFeedInput: ZodOf<FeedInput> = z.object({ entidad: ZPlural.optional(), lote: z.number().int().min(1).max(500).optional(), reiniciar: z.boolean().optional() }).strict()
/** @deprecated Renombrado a `ZFeedInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAlimentarInput = ZFeedInput;
;
/** Zod de `POST embeddings/s/usuarios/perfil`: exige textos, vector o preferencias. */
export const ZUpdateProfileInput: ZodOf<UpdateProfileInput> = z.object({ iusuario: z.string().min(1).max(120), textos: z.array(z.string().trim().min(1).max(8000)).min(1).max(200).optional(), vector: z.array(z.number().finite()).min(1).max(8192).optional(), preferencias: z.record(z.string(), z.unknown()).optional(), modelo: z.string().min(1).max(120).optional(), interaccion: z.boolean().optional() }).strict().superRefine((v, ctx) => {
  if (v.textos === undefined && v.vector === undefined && v.preferencias === undefined) ctx.addIssue({ code: "custom", message: "perfil requiere textos, vector o preferencias" });
  if (v.textos !== undefined && v.vector !== undefined) ctx.addIssue({ code: "custom", message: "Use textos o vector, no ambos" });
})
/** @deprecated Renombrado a `ZUpdateProfileInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZActualizarPerfilInput = ZUpdateProfileInput;
;
/** Zod de `POST embeddings/s/usuarios/similares`. */
export const ZSimilarUsersInput: ZodOf<SimilarUsersInput> = z.object({ iusuario: z.string().min(1).max(120), limite: z.number().int().min(1).max(100).optional(), minimo: z.number().min(-1).max(1).optional(), modelo: z.string().min(1).max(120).optional() }).strict()
/** @deprecated Renombrado a `ZSimilarUsersInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZSimilaresUsuariosInput = ZSimilarUsersInput;
;

// ===================================================================================== proveedores y estado

/** Proveedor inyectable (`services`): vectores crudos de `textos`, en orden. */
export type ProviderEmbeddings = { embeber(textos: string[], modelo: string): Promise<ArrayLike<number>[]> };
/** @deprecated Renombrado a `ProviderEmbeddings` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ProveedorEmbeddings = ProviderEmbeddings;

/** Coincidencia de un índice externo. */
export type MatchIndex = { entidad: string; id: string; score: number };
/** @deprecated Renombrado a `MatchIndex` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CoincidenciaIndice = MatchIndex;

/** Documento para subir a un índice externo. */
export type DocumentIndex = { entidad: string; id: string; vector: number[]; metadata?: Record<string, unknown> | undefined };
/** @deprecated Renombrado a `DocumentIndex` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DocumentoIndice = DocumentIndex;

/** Índice inyectable (`services`): `dims` declaradas (se valida contra la reducción), `buscar` y, opcionales, `subir` y `borrar`. */
export type IndexEmbeddings = { dims?: number; buscar(vector: number[], o: { topK: number; entidades: string[] | null; filtro?: Record<string, unknown> | undefined }): Promise<MatchIndex[]>; subir?(docs: DocumentIndex[]): Promise<unknown>; borrar?(refs: { entidad: string; id: string }[]): Promise<unknown> };
/** @deprecated Renombrado a `IndexEmbeddings` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type IndiceEmbeddings = IndexEmbeddings;

/** Lo mínimo del binding de Workers AI. */
export type WorkersAiLike = { run(modelo: string, input: { text: string[] }): Promise<unknown> };
/** Lo mínimo del binding de Vectorize. */
export type VectorizeBindingLike = { query(vector: number[], o: Record<string, unknown>): Promise<{ matches?: { id: string; score: number; metadata?: Record<string, unknown> | null }[] }>; upsert(v: { id: string; values: number[]; metadata?: Record<string, unknown> }[]): Promise<unknown>; deleteByIds(ids: string[]): Promise<unknown> };
/** Proyección guardada (`embeddings_proyecciones`): lo que se aplica a documentos y consultas por igual. */
export type Projection = { iproyeccion: string; modelo: string; dimsorigen: number; dims: number; decimales: number | null; metodo: ReductionMethod; semilla: number; version: number };
/** Fila aplanada de una referencia pedida a `embeber`. */
export type ItemResolved = { texto: string; huella: string; tipo: TipoReference; entidad: string; id: string };
/** @deprecated Renombrado a `ItemResolved` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ItemResuelto = ItemResolved;

/** Conteos acumulables de `embeddings_contadores`. */
export type DeltaCounter = { hits: number; misses: number; purgadas: number };
/** @deprecated Renombrado a `DeltaCounter` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DeltaContador = DeltaCounter;

/** Clave de `embeddings_contadores`. */
export type KeyCounter = { modelo: string; dims: number; tipo: string; entidad: string };
/** @deprecated Renombrado a `KeyCounter` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ClaveContador = KeyCounter;

/** Paso interno de la corrida de purga. */
export type StepPlan<R> = { paso: string; fase: "regla" | "presion"; pred: R };
/** @deprecated Renombrado a `StepPlan` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PasoPlan<R> = StepPlan<R>;


/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_EMBEDDINGS: McpPluginDef = {
  entidades: ["cache", "proyecciones", "contadores", "cursores", "usuarios"],
  acciones: ["listar", "ver"],
  procedimientos: ["embeber", "buscar", "estadisticas", "purgar", "reglas", "alimentar", "perfil", "similares"],
  descripciones: {
    embeber: "Guarda los vectores (reducidos) con cache por huella.",
    buscar: "Busca por coincidencia exacta primero y luego por embeddings.",
    estadisticas: "Los hits, la tasa y el tamano por modelo y por referencia.",
    purgar: "Purga la cache (con `simular: true` solo informa).",
    reglas: "El orden efectivo, los errores y las proyecciones vigentes.",
    alimentar: "Alimenta una tanda por entidad desde su cursor.",
    perfil: "Guarda el perfil embebido del usuario (textos o vector) y sus preferencias.",
    similares: "Los N usuarios mas parecidos por coseno, con sus preferencias.",
  },
};

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENAMES_EMBEDDINGS: readonly TableRename[] = [
  { de: "embeddings_cache", a: "dat_embeddings_cache" },
  { de: "embeddings_proyecciones", a: "dat_embeddings_proyecciones" },
  { de: "embeddings_contadores", a: "dat_embeddings_contadores" },
  { de: "embeddings_cursores", a: "dat_embeddings_cursores" },
  { de: "embeddings_usuarios", a: "dat_embeddings_usuarios" },
]
/** @deprecated Renombrado a `RENAMES_EMBEDDINGS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const RENOMBRES_EMBEDDINGS = RENAMES_EMBEDDINGS;
;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `ReductionMethod` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MethodReduction = ReductionMethod;
/** @deprecated Renombrado a `MethodReduction` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MetodoReduccion = MethodReduction;

/** @deprecated Renombrado a `ReductionConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ReductionCfg = ReductionConfig;
/** @deprecated Renombrado a `ReductionCfg` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ReduccionCfg = ReductionCfg;

/** @deprecated Renombrado a `ConditionOperator` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OperatorCondition = ConditionOperator;
/** @deprecated Renombrado a `OperatorCondition` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OperadorCondicion = OperatorCondition;

/** @deprecated Renombrado a `Condition` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Condicion = Condition;
/** @deprecated Renombrado a `PressureConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PresionCfg = PressureConfig;
/** @deprecated Renombrado a `FeedingConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FeedCfg = FeedingConfig;
/** @deprecated Renombrado a `FeedCfg` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AlimentacionCfg = FeedCfg;

/** @deprecated Renombrado a `NormalizationConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type NormalizationCfg = NormalizationConfig;
/** @deprecated Renombrado a `NormalizationCfg` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type NormalizacionCfg = NormalizationCfg;

/** @deprecated Renombrado a `ruleErrors` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const errorsOfRules = ruleErrors
/** @deprecated Renombrado a `errorsOfRules` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const erroresDeReglas = errorsOfRules;
;
/** @deprecated Renombrado a `PressureReport` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ReportPresion = PressureReport;
/** @deprecated Renombrado a `ReportPresion` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type InformePresion = ReportPresion;

/** @deprecated Renombrado a `RulesExplanation` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ExplanationRules = RulesExplanation;
/** @deprecated Renombrado a `ExplanationRules` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ExplicacionReglas = ExplanationRules;

/** @deprecated Renombrado a `Projection` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Proyeccion = Projection;
