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
export const BASE_SOLO_LECTURA = { exposed, administrable: false, security } as const;

/** Caducidad de los embeddings: una fila de la caché con más de estos días se purga (regla `caducidad`). */
export const TTL_EMBEDDINGS_DIAS = 180;
/** Una entrada de caché sin ningún hit en esta ventana se purga; un hit refresca la ventana (regla `cache-sin-hit`). */
export const TTL_CACHE_SIN_HIT_DIAS = 15;
/** Un perfil de usuario sin interacción en esta ventana pierde su vector; la fila se conserva con sus preferencias. */
export const TTL_USUARIO_DIAS = 720;
/** Versión del algoritmo de proyección (entra al id de la proyección): cambiarla exige subir este número. */
export const VERSION_PROYECCION = 1;

// ===================================================================================== configuración

/** Método de reducción: `ninguna` (solo decimales), `truncar` (primeras N dimensiones) o `aleatoria` (proyección dispersa con semilla, sirve a modelos no entrenados para truncarse como bge-m3). */
export type ReductionMethod = "ninguna" | "truncar" | "aleatoria";
/** Reducción por modelo: `dims` destino, `decimales` 1..4 (1-2 ocupan 1 byte por dimensión, 3-4 dos; sin decimales, float32 de 4 bytes) y `semilla` de la proyección aleatoria. */
export type ReductionConfig = z.infer<typeof ZReduccion>;
/** Modelo: `id` del proveedor (columna `modelo`), `dims` que entrega, `proveedor` clave en `services`, `lote` textos por llamada, `maxTexto` caracteres y `reduccion`. */
export type ModeloCfg = z.infer<typeof ZModelo>;
/** Tipo de referencia de una fila: `documento` (un registro de una entidad) o `consulta` (texto de búsqueda, `id` vacío). */
export type TipoReferencia = "documento" | "consulta";
/** A qué filas aplica una regla: `entidad` (plural, o `*` en consultas sin entidad), `tipo` y `modelo` (id). Vacío = todo. */
export type Alcance = z.infer<typeof ZAlcance>;
/** Operador de una condición sobre la entidad referida; `masDeDias` compara una fecha con `ahora - valor` días. */
export type ConditionOperator = "eq" | "ne" | "lt" | "lte" | "gt" | "gte" | "in" | "nulo" | "noNulo" | "masDeDias";
/** Condición sobre una columna de la entidad referida (se valida contra su definición). */
export type Condition = z.infer<typeof ZCondicion>;
/**
 * Regla de purga. Criterios en AND: `sinHitsDias` (último hit, o creación si nunca hubo, más viejo que), `edadDias`, `hitsMenorQue`,
 * `donde` (condiciones en AND sobre la entidad de `alcance.entidad`) y `huerfanos` (el registro ya no existe; junto a `donde` cuenta
 * como O: cumple `donde` o ya no existe). `todo: true` confirma borrar todo el alcance. `soloPresion` la reserva para la purga
 * por tamaño. `excluirDeGeneral` saca su alcance del tiempo general. Menor `prioridad` corre antes.
 */
export type ReglaPurga = z.infer<typeof ZReglaPurga>;
/** Tiempo general: filas sin hits en `sinHitsDias`, salvo las de reglas con `excluirDeGeneral`. */
export type PurgaGeneral = z.infer<typeof ZPurgaGeneral>;
/** Purga por tamaño: al superar `maxFilas` o `maxBytes` baja hasta `objetivoPct` %, por `orden` (reglas `soloPresion`; sin él, por prioridad) y al final `ultimoRecurso` (`lru` o `ninguno`). */
export type PressureConfig = z.infer<typeof ZPresion>;
/** Purga: `general`, `obsoletas` (filas de una proyección que ya no es la vigente de su modelo, default true), `reglas`, `presion`, `lote` filas por tanda y `maxLotes` tandas por corrida. */
export type PurgaCfg = z.infer<typeof ZPurga>;
/** Alimentación periódica de una entidad: `columnas` que forman el texto, `etiquetas` por columna, `donde` (where de DER) y `lote`. */
export type FeedingConfig = z.infer<typeof ZAlimentacion>;
/** Búsqueda: `indice` clave en `services` (sin él, coseno sobre la caché), `exactas` columnas por entidad, `limite`, `minScore`, `maxCandidatos` de la búsqueda local. */
export type BusquedaCfg = z.infer<typeof ZBusqueda>;
/** Normalización del texto antes de la huella y del modelo: `minusculas` (default true); espacios y Unicode siempre. */
export type NormalizationConfig = z.infer<typeof ZNormalizacion>;
/** Perfiles de usuario embebidos: `diasSinInteraccion` para retirar el vector (720) y `limiteSimilares` por defecto. */
export type UsuariosCfg = z.infer<typeof ZUsuarios>;
/**
 * Configuración del plugin (`createServer(embeddingsServer, { db, cfg, services })`). `db` o `ruta` es el archivo SQLite
 * PROPIO de la caché (sin él, memoria); `usuarios` ajusta los perfiles de usuario, que viven en la base principal.
 */
export type EmbeddingsConfig = { modeloDefecto?: string; modelos: Record<string, ModeloCfg>; normalizacion?: NormalizationConfig; alimentacion?: Record<string, FeedingConfig> | undefined; busqueda?: BusquedaCfg; purga?: PurgaCfg; db?: string; ruta?: string; usuarios?: UsuariosCfg};

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const PLURAL = /^(\*|[A-Za-z_][A-Za-z0-9_-]*(\/[A-Za-z_][A-Za-z0-9_-]*)*)$/;
const NOMBRE = /^[a-z0-9][a-z0-9_-]{0,59}$/;
/** Nombres de pasos de la corrida: una regla no puede llamarse así. */
export const PASOS_RESERVADOS: readonly string[] = ["general", "obsoletas", "presion", "lru", "usuarios"];
/** Máximo de parámetros que suman las reglas: D1 admite 100 por sentencia y la simulación encadena todas. */
export const MAX_PARAMETROS_REGLAS = 90;

const ZIdent = z.string().regex(IDENT, "identificador inválido");
const ZPlural = z.string().regex(PLURAL, "entidad inválida");
const ZDias = z.number().positive().max(36500);
const ZEscalar = z.union([z.string().max(500), z.number().finite(), z.boolean()]);
const ZAlcance = z.object({ entidad: ZPlural.optional(), tipo: z.enum(["documento", "consulta"]).optional(), modelo: z.string().min(1).max(120).optional() }).strict();
const SIN_VALOR: readonly string[] = ["nulo", "noNulo"];
const ZCondicion = z.object({ columna: ZIdent, op: z.enum(["eq", "ne", "lt", "lte", "gt", "gte", "in", "nulo", "noNulo", "masDeDias"]), valor: z.union([ZEscalar, z.array(z.union([z.string().max(500), z.number().finite()])).min(1).max(20)]).optional() }).strict().superRefine((c, ctx) => {
  if (SIN_VALOR.includes(c.op) && c.valor !== undefined) ctx.addIssue({ code: "custom", message: `${c.op} no lleva valor` });
  if (!SIN_VALOR.includes(c.op) && c.valor === undefined) ctx.addIssue({ code: "custom", message: `${c.op} requiere valor` });
  if (c.op === "in" && !Array.isArray(c.valor)) ctx.addIssue({ code: "custom", message: "in requiere una lista" });
  if (c.op !== "in" && Array.isArray(c.valor)) ctx.addIssue({ code: "custom", message: `${c.op} no admite lista` });
  if (c.op === "masDeDias" && (typeof c.valor !== "number" || c.valor <= 0)) ctx.addIssue({ code: "custom", message: "masDeDias requiere días positivos" });
});
/** Zod estricto de una regla de purga (forma; las columnas se validan contra la entidad al armar y al correr). */
export const ZReglaPurga = z.object({ nombre: z.string().regex(NOMBRE, "nombre inválido: minúsculas, números, - y _"), descripcion: z.string().max(300).optional(), prioridad: z.number().int().min(0).max(100000).optional(), activa: z.boolean().optional(), alcance: ZAlcance.optional(), sinHitsDias: ZDias.optional(), edadDias: ZDias.optional(), hitsMenorQue: z.number().int().min(1).optional(), donde: z.array(ZCondicion).min(1).max(10).optional(), huerfanos: z.boolean().optional(), todo: z.boolean().optional(), soloPresion: z.boolean().optional(), excluirDeGeneral: z.boolean().optional() }).strict().superRefine((r, ctx) => {
  if (PASOS_RESERVADOS.includes(r.nombre)) ctx.addIssue({ code: "custom", message: `"${r.nombre}" es un nombre reservado` });
  const criterio = r.sinHitsDias !== undefined || r.edadDias !== undefined || r.hitsMenorQue !== undefined || !!r.donde || !!r.huerfanos;
  if (!criterio && !r.todo && !r.soloPresion && !r.excluirDeGeneral) ctx.addIssue({ code: "custom", message: `Regla "${r.nombre}" sin criterio: use todo: true para borrar todo su alcance` });
  if (criterio && r.todo) ctx.addIssue({ code: "custom", message: `Regla "${r.nombre}": todo: true no se combina con otros criterios` });
  const cruza = !!r.donde || !!r.huerfanos;
  if (cruza && (!r.alcance?.entidad || r.alcance.entidad === "*")) ctx.addIssue({ code: "custom", message: `Regla "${r.nombre}": donde y huerfanos requieren alcance.entidad` });
  if (cruza && r.alcance?.tipo === "consulta") ctx.addIssue({ code: "custom", message: `Regla "${r.nombre}": una consulta no referencia ningún registro` });
});
const ZPresion = z.object({ maxFilas: z.number().int().positive().optional(), maxBytes: z.number().int().positive().optional(), objetivoPct: z.number().int().min(1).max(100).optional(), orden: z.array(z.string().min(1)).optional(), ultimoRecurso: z.enum(["lru", "ninguno"]).optional() }).strict();
const ZReduccion = z.object({ metodo: z.enum(["ninguna", "truncar", "aleatoria"]).optional(), dims: z.number().int().positive().optional(), decimales: z.number().int().min(1).max(4).optional(), semilla: z.number().int().min(0).max(4294967295).optional() }).strict();
const ZModelo = z.object({ id: z.string().min(1).max(120), dims: z.number().int().positive().max(8192), proveedor: z.string().min(1), lote: z.number().int().min(1).max(500).optional(), maxTexto: z.number().int().positive().optional(), reduccion: ZReduccion.optional() }).strict().superRefine((m, ctx) => {
  const r = m.reduccion;
  if (!r) return;
  const metodo = r.metodo ?? "aleatoria";
  if (metodo === "ninguna" && r.dims !== undefined && r.dims !== m.dims) ctx.addIssue({ code: "custom", message: "metodo ninguna no cambia dims" });
  if (metodo !== "ninguna" && (r.dims === undefined || r.dims >= m.dims)) ctx.addIssue({ code: "custom", message: `reduccion.dims debe ser menor que ${m.dims}` });
});
const ZAlimentacion = z.object({ columnas: z.array(ZIdent).min(1), etiquetas: z.record(ZIdent, z.string()).optional(), donde: z.record(z.string(), z.unknown()).optional(), lote: z.number().int().min(1).max(500).optional() }).strict();
const ZBusqueda = z.object({ indice: z.string().min(1).optional(), exactas: z.record(ZPlural, z.array(ZIdent).min(1)).optional(), limite: z.number().int().min(1).max(100).optional(), minScore: z.number().min(-1).max(1).optional(), maxCandidatos: z.number().int().min(1).max(50000).optional() }).strict();
const ZUsuarios = z.object({ diasSinInteraccion: ZDias.optional(), limiteSimilares: z.number().int().min(1).max(100).optional() }).strict();

/** Parámetros SQL que aporta una regla en el peor caso (límite de D1). */
function parametrosDe(r: ReglaPurga): number {
  const alcance = Object.keys(r.alcance ?? {}).length;
  const criterios = [r.sinHitsDias, r.edadDias, r.hitsMenorQue].filter((x) => x !== undefined).length;
  const donde = (r.donde ?? []).reduce((n, c) => n + (Array.isArray(c.valor) ? c.valor.length : 1), 0);
  return alcance + criterios + donde + 1;
}

/** Revisa un conjunto de reglas: nombres únicos y presupuesto de parámetros; retorna los errores. */
export function ruleErrors(reglas: ReglaPurga[]): string[] {
  const nombres = reglas.map((r) => r.nombre);
  const repetidos = [...new Set(nombres.filter((n, i) => nombres.indexOf(n) !== i))];
  const parametros = reglas.reduce((n, r) => n + parametrosDe(r), 0);
  return [...repetidos.map((n) => `Regla repetida: ${n}`), ...(parametros > MAX_PARAMETROS_REGLAS ? [`Las reglas suman ${parametros} parámetros (máximo ${MAX_PARAMETROS_REGLAS})`] : [])];
}

/** Zod del tiempo general de la purga (filas sin hits). */
const ZPurgaGeneral = z.object({ sinHitsDias: ZDias }).strict();
const ZPurga = z.object({ general: ZPurgaGeneral.optional(), obsoletas: z.boolean().optional(), reglas: z.array(ZReglaPurga).max(20).optional(), presion: ZPresion.optional(), lote: z.number().int().min(1).max(5000).optional(), maxLotes: z.number().int().min(1).max(1000).optional() }).strict().superRefine((p, ctx) => {
  for (const message of ruleErrors(p.reglas ?? [])) ctx.addIssue({ code: "custom", message });
  const presion = new Set((p.reglas ?? []).filter((r) => r.soloPresion).map((r) => r.nombre));
  for (const n of p.presion?.orden ?? []) if (!presion.has(n)) ctx.addIssue({ code: "custom", message: `presion.orden: "${n}" no es una regla soloPresion` });
  if (p.presion && p.presion.maxFilas === undefined && p.presion.maxBytes === undefined) ctx.addIssue({ code: "custom", message: "presion requiere maxFilas o maxBytes" });
});
/** Zod de la normalizacion del texto (minusculas por defecto). */
const ZNormalizacion = z.object({ minusculas: z.boolean().optional() }).strict();
/** Zod estricto de la configuración completa. */
export const ZEmbeddingsConfig: ZodOf<EmbeddingsConfig> = z.object({ modeloDefecto: z.string().min(1).optional(), modelos: z.record(z.string().min(1), ZModelo), normalizacion: ZNormalizacion.optional(), alimentacion: z.record(ZPlural, ZAlimentacion).optional(), busqueda: ZBusqueda.optional(), purga: ZPurga.optional(), db: z.string().min(1).max(500).optional(), ruta: z.string().min(1).max(500).optional(), usuarios: ZUsuarios.optional() }).strict().superRefine((c, ctx) => {
  const claves = Object.keys(c.modelos);
  if (!claves.length) ctx.addIssue({ code: "custom", message: "Falta al menos un modelo" });
  if (c.modeloDefecto && !c.modelos[c.modeloDefecto]) ctx.addIssue({ code: "custom", message: `modeloDefecto "${c.modeloDefecto}" no existe` });
  if (!c.modeloDefecto && claves.length > 1) ctx.addIssue({ code: "custom", message: "Con varios modelos, modeloDefecto es obligatorio" });
  if (c.db && c.ruta) ctx.addIssue({ code: "custom", message: "Use db o ruta para la base de embeddings, no ambos" });
});

// ===================================================================================== operaciones

/** Texto a embeber con su referencia. Sin `entidad`: consulta suelta (`entidad` = `*`). Con `id`: documento. */
export type ItemEmbeber = z.infer<typeof ZItemEmbeber>;
/** Entrada de `embeber`. */
export type EmbeberInput = { items: (string | ItemEmbeber)[]; modelo?: string};
/** Resultado de `embeber`: vectores en el orden de entrada, ya reducidos (hit y miss devuelven lo mismo). */
export type EmbeberResultado = { modelo: string; dims: number; iproyeccion: string; vectores: number[][]; hits: number; misses: number };
/** Entrada de `buscar`: `filtros` where de DER por entidad; `filtroIndice` pasa tal cual al índice externo. */
export type BuscarInput = { q: string; entidades?: string[]; limite?: number; modelo?: string; filtros?: Record<string, Record<string, unknown>> | undefined; filtroIndice?: Record<string, unknown> | undefined };
/** Resultado de búsqueda: `origen` exacta > contiene > embedding (ese orden es la prioridad). */
export type ResultadoBusqueda = { entidad: string; id: string; score: number; origen: "exacta" | "contiene" | "embedding" };
/** Respuesta de `buscar`: `semantica` false si faltó el proveedor (solo coincidencias de texto). */
export type BusquedaResultado = { q: string; semantica: boolean; resultados: ResultadoBusqueda[] };
/** Entrada de `purgar`: `simular` no borra; `reglas` reemplaza las configuradas; `solo` limita a esos pasos; `ahora` fija el reloj (ISO). */
export type PurgarInput = { simular?: boolean; reglas?: ReglaPurga[]; solo?: string[]; ahora?: string};
/** Fila de muestra de un paso de purga (nunca el vector). */
export type MuestraPurga = { huella: string; entidad: string; id: string; tipo: string; modelo: string; hits: number; fultimohit: string | null };
/** Lo que un paso borró o borraría. `estimado`: en simulación bajo presión, la parte proporcional al exceso. */
export type PasoPurga = { paso: string; fase: "regla" | "presion"; filas: number; bytes: number; estimado: boolean; muestra: MuestraPurga[] };
/** Tamaño de la caché. */
export type TamanoCache = { filas: number; bytes: number };
/** Estado de la presión en una corrida. */
export type PressureReport = { activada: boolean; maxFilas: number | null; maxBytes: number | null; objetivoFilas: number | null; objetivoBytes: number | null };
/** Informe de `purgar`. `pendiente`: se agotó el presupuesto de la corrida (`lote` × `maxLotes`); falta otra corrida. `usuarios`: paso de perfiles en la base principal. */
export type InformePurga = { simulacion: boolean; ahora: string; inicial: TamanoCache; final: TamanoCache; pasos: PasoPurga[]; presion: PressureReport; pendiente: boolean; usuarios: InformeUsuarios };
/** Fila de estadísticas: `filas`/`bytes` actuales; `hits`/`misses`/`purgadas` acumulados (sobreviven a la purga). */
export type EstadisticaGrupo = { filas: number; bytes: number; hits: number; misses: number; purgadas: number; tasa: number };
/** Estadística por modelo. */
export type EstadisticaModelo = EstadisticaGrupo & { modelo: string; dims: number };
/** Estadística por referencia. */
export type EstadisticaReferencia = EstadisticaGrupo & { tipo: string; entidad: string };
/** Respuesta de `estadisticas`: `tasa` = hits / (hits + misses). */
export type Estadisticas = { total: EstadisticaGrupo; porModelo: EstadisticaModelo[]; porReferencia: EstadisticaReferencia[] };
/** Entrada de `alimentar`: una `entidad` o todas las configuradas; `lote` por entidad; `reiniciar` vuelve al principio. */
export type AlimentarInput = { entidad?: string; lote?: number; reiniciar?: boolean};
/** Avance de `alimentar` por entidad. */
export type AvanceAlimentar = { entidad: string; procesados: number; hits: number; misses: number; cursor: string | null; terminado: boolean };
/** Respuesta de `alimentar`. */
export type AlimentarResultado = { avances: AvanceAlimentar[] };
/** Fila de `embeddings_usuarios` (base PRINCIPAL): el perfil embebido de un usuario; `vector` es base64url y nunca sale por CRUD. */
export type PerfilUsuario = { iusuario: string; vector: string | null; dims: number; modelo: string | null; preferencias: Record<string, unknown> | null; fhactualizado: string | null; fhinteraccion: string | null };
/** Fila cruda del perfil leída de la base principal (preferencias sin tipar; la fecha ya como texto). */
export type FilaPerfil = { iusuario: string; vector: string | null; dims: number; modelo: string | null; preferencias: unknown; fhactualizado: string | null; fhinteraccion: string | null };
/** Entrada de `POST embeddings/s/usuarios/perfil`: `textos` o `vector` crudo del modelo (al menos uno) y `preferencias`. */
export type ActualizarPerfilInput = { iusuario: string; textos?: string[]; vector?: number[]; preferencias?: Record<string, unknown> | undefined; modelo?: string; interaccion?: boolean};
/** Resultado de `POST embeddings/s/usuarios/perfil`. */
export type PerfilResultado = { iusuario: string; modelo: string | null; dims: number; iproyeccion: string | null; actualizado: boolean; fhactualizado: string | null; fhinteraccion: string | null };
/** Entrada de `POST embeddings/s/usuarios/similares`. */
export type SimilaresUsuariosInput = { iusuario: string; limite?: number; minimo?: number; modelo?: string};
/** Un usuario parecido por coseno, con sus preferencias para recomendar. */
export type SimilarUsuario = { iusuario: string; score: number; preferencias: Record<string, unknown> | null };
/** Resultado de `POST embeddings/s/usuarios/similares`. */
export type SimilaresResultado = { iusuario: string; modelo: string | null; dims: number; resultados: SimilarUsuario[] };
/** Muestra del paso `usuarios` de la purga (el vector retirado; `fhinteraccion` es la última interacción). */
export type MuestraUsuario = { iusuario: string; fhinteraccion: string | null };
/** Paso `usuarios` del informe de purga: `expirados` perdieron el vector; la fila y sus preferencias se conservan. */
export type InformeUsuarios = { dias: number; expirados: number; muestra: MuestraUsuario[] };
/** Depuración de `GET embeddings/s/reglas`: orden efectivo, errores contra las entidades y proyecciones vigentes. */
export type RulesExplanation = { orden: string[]; presion: string[]; errores: string[]; reglas: ReglaPurga[]; proyecciones: Projection[] };

/** Zod de un item a embeber (un documento: `entidad` + `id`; una consulta: solo el texto). */
const ZItemEmbeber = z.object({ texto: z.string(), entidad: ZPlural.optional(), id: z.union([z.string().max(200), z.number()]).optional(), tipo: z.enum(["documento", "consulta"]).optional() }).strict();
/** Zod de `POST embeddings/s/embeber`. */
export const ZEmbeberInput: ZodOf<EmbeberInput> = z.object({ items: z.array(z.union([z.string(), ZItemEmbeber])).min(1).max(500), modelo: z.string().min(1).optional() }).strict();
/** Zod de `POST embeddings/s/buscar`. */
export const ZBuscarInput: ZodOf<BuscarInput> = z.object({ q: z.string().trim().min(1).max(2000), entidades: z.array(ZPlural).min(1).max(50).optional(), limite: z.number().int().min(1).max(100).optional(), modelo: z.string().min(1).optional(), filtros: z.record(ZPlural, z.record(z.string(), z.unknown())).optional(), filtroIndice: z.record(z.string(), z.unknown()).optional() }).strict();
/** Zod de `POST embeddings/s/purgar`. */
export const ZPurgarInput: ZodOf<PurgarInput> = z.object({ simular: z.boolean().optional(), reglas: z.array(ZReglaPurga).max(20).optional(), solo: z.array(z.string().min(1)).min(1).optional(), ahora: z.iso.datetime().optional() }).strict();
/** Zod de `POST embeddings/s/alimentar`. */
export const ZAlimentarInput: ZodOf<AlimentarInput> = z.object({ entidad: ZPlural.optional(), lote: z.number().int().min(1).max(500).optional(), reiniciar: z.boolean().optional() }).strict();
/** Zod de `POST embeddings/s/usuarios/perfil`: exige textos, vector o preferencias. */
export const ZActualizarPerfilInput: ZodOf<ActualizarPerfilInput> = z.object({ iusuario: z.string().min(1).max(120), textos: z.array(z.string().trim().min(1).max(8000)).min(1).max(200).optional(), vector: z.array(z.number().finite()).min(1).max(8192).optional(), preferencias: z.record(z.string(), z.unknown()).optional(), modelo: z.string().min(1).max(120).optional(), interaccion: z.boolean().optional() }).strict().superRefine((v, ctx) => {
  if (v.textos === undefined && v.vector === undefined && v.preferencias === undefined) ctx.addIssue({ code: "custom", message: "perfil requiere textos, vector o preferencias" });
  if (v.textos !== undefined && v.vector !== undefined) ctx.addIssue({ code: "custom", message: "Use textos o vector, no ambos" });
});
/** Zod de `POST embeddings/s/usuarios/similares`. */
export const ZSimilaresUsuariosInput: ZodOf<SimilaresUsuariosInput> = z.object({ iusuario: z.string().min(1).max(120), limite: z.number().int().min(1).max(100).optional(), minimo: z.number().min(-1).max(1).optional(), modelo: z.string().min(1).max(120).optional() }).strict();

// ===================================================================================== proveedores y estado

/** Proveedor inyectable (`services`): vectores crudos de `textos`, en orden. */
export type ProveedorEmbeddings = { embeber(textos: string[], modelo: string): Promise<ArrayLike<number>[]> };
/** Coincidencia de un índice externo. */
export type CoincidenciaIndice = { entidad: string; id: string; score: number };
/** Documento para subir a un índice externo. */
export type DocumentoIndice = { entidad: string; id: string; vector: number[]; metadata?: Record<string, unknown> | undefined };
/** Índice inyectable (`services`): `dims` declaradas (se valida contra la reducción), `buscar` y, opcionales, `subir` y `borrar`. */
export type IndiceEmbeddings = { dims?: number; buscar(vector: number[], o: { topK: number; entidades: string[] | null; filtro?: Record<string, unknown> | undefined }): Promise<CoincidenciaIndice[]>; subir?(docs: DocumentoIndice[]): Promise<unknown>; borrar?(refs: { entidad: string; id: string }[]): Promise<unknown> };
/** Lo mínimo del binding de Workers AI. */
export type WorkersAiLike = { run(modelo: string, input: { text: string[] }): Promise<unknown> };
/** Lo mínimo del binding de Vectorize. */
export type VectorizeBindingLike = { query(vector: number[], o: Record<string, unknown>): Promise<{ matches?: { id: string; score: number; metadata?: Record<string, unknown> | null }[] }>; upsert(v: { id: string; values: number[]; metadata?: Record<string, unknown> }[]): Promise<unknown>; deleteByIds(ids: string[]): Promise<unknown> };
/** Proyección guardada (`embeddings_proyecciones`): lo que se aplica a documentos y consultas por igual. */
export type Projection = { iproyeccion: string; modelo: string; dimsorigen: number; dims: number; decimales: number | null; metodo: ReductionMethod; semilla: number; version: number };
/** Fila aplanada de una referencia pedida a `embeber`. */
export type ItemResuelto = { texto: string; huella: string; tipo: TipoReferencia; entidad: string; id: string };
/** Conteos acumulables de `embeddings_contadores`. */
export type DeltaContador = { hits: number; misses: number; purgadas: number };
/** Clave de `embeddings_contadores`. */
export type ClaveContador = { modelo: string; dims: number; tipo: string; entidad: string };
/** Paso interno de la corrida de purga. */
export type PasoPlan<R> = { paso: string; fase: "regla" | "presion"; pred: R };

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
export const RENOMBRES_EMBEDDINGS: readonly TableRename[] = [
  { de: "embeddings_cache", a: "dat_embeddings_cache" },
  { de: "embeddings_proyecciones", a: "dat_embeddings_proyecciones" },
  { de: "embeddings_contadores", a: "dat_embeddings_contadores" },
  { de: "embeddings_cursores", a: "dat_embeddings_cursores" },
  { de: "embeddings_usuarios", a: "dat_embeddings_usuarios" },
];

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `ReductionMethod` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MetodoReduccion = ReductionMethod;
/** @deprecated Renombrado a `ReductionConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ReduccionCfg = ReductionConfig;
/** @deprecated Renombrado a `ConditionOperator` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OperadorCondicion = ConditionOperator;
/** @deprecated Renombrado a `Condition` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Condicion = Condition;
/** @deprecated Renombrado a `PressureConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PresionCfg = PressureConfig;
/** @deprecated Renombrado a `FeedingConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AlimentacionCfg = FeedingConfig;
/** @deprecated Renombrado a `NormalizationConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type NormalizacionCfg = NormalizationConfig;
/** @deprecated Renombrado a `ruleErrors` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const erroresDeReglas = ruleErrors;
/** @deprecated Renombrado a `PressureReport` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type InformePresion = PressureReport;
/** @deprecated Renombrado a `RulesExplanation` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ExplicacionReglas = RulesExplanation;
/** @deprecated Renombrado a `Projection` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Proyeccion = Projection;
