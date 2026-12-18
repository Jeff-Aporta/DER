/**
 * Corrida de purga: pasos normales (`obsoletas`, reglas por prioridad, `general`) y, si la caché supera el umbral, pasos de presión
 * (`orden` de reglas `soloPresion`, luego `lru`); al final el paso `usuarios`, que retira el vector de quien no interactúa desde
 * hace 720 días (en la base principal). Las reglas con `donde`/`huerfanos` cruzan con la base principal por tabla temporal
 * (`crossing.ts`). La simulación recorre el mismo plan contando en vez de borrar y excluye de cada paso lo que ya tomaron los
 * anteriores, así informa lo mismo que borraría. `lote` × `maxLotes` acota lo que hace una invocación.
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/embeddings.md
 */
import { sql } from "kysely";
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { Raw, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { cacheOf, cfgDe, currentProjections, addCounter, trozos } from "./cache.ts";
import { kyselyOf } from "./connection.ts";
import { cleanCrossings, resolveCrossing } from "./crossing.ts";
import { errorsAgainstEntities, orderLru, predicateGeneral, predicateObsoletas, predicateRule } from "./rules.ts";
import type { EmbeddingsConfig, RulesExplanation, ReportPurge, SamplePurge, StepPlan, StepPurge, PressureConfig, PurgeInput, PurgeCfg, RulePurge, SizeCache } from "../schemas.ts";
import { ruleErrors, TTL_CACHE_WITHOUT_HIT_DAYS, TTL_EMBEDDINGS_DAYS, TTL_USUARIO_DAYS, ZPurgeInput } from "../schemas.ts";
import { purgeProfiles } from "./users.ts";

const SAMPLE = 5;

/** Reglas de caducidad que el plugin trae puestas: caché sin hit 15 días y caducidad de embeddings a 180 días. Se reemplazan por nombre. */
const RULES_TTL: RulePurge[] = [
  { nombre: "cache-sin-hit", descripcion: "entradas sin ningún hit en 15 días; un hit refresca la ventana", prioridad: 10, sinHitsDias: TTL_CACHE_WITHOUT_HIT_DAYS },
  { nombre: "caducidad", descripcion: "embeddings con más de 180 días", prioridad: 20, edadDias: TTL_EMBEDDINGS_DAYS },
];

/** Configuración efectiva de purga: `obsoletas` encendida, tiempo general de 180 días y las reglas de caducidad puestas si no las reemplaza el consumidor. */
export function purgeEfectiva(c: EmbeddingsConfig): PurgeCfg {
  const propias = c.purga?.reglas ?? [];
  const names = new Set(propias.map((r) => r.nombre));
  const rules = [...RULES_TTL.filter((d) => !names.has(d.nombre)), ...propias];
  // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
  const presion = c.purga?.presion;
  const batch = c.purga?.lote;
  const maxBatches = c.purga?.maxLotes;
  return { obsoletas: c.purga?.obsoletas ?? true, general: c.purga?.general ?? { sinHitsDias: TTL_EMBEDDINGS_DAYS }, reglas: rules, ...(presion === undefined ? {} : { presion }), ...(batch === undefined ? {} : { lote: batch }), ...(maxBatches === undefined ? {} : { maxLotes: maxBatches }) };
}
/** @deprecated Renombrado a `purgeEfectiva` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const purgaEfectiva = purgeEfectiva;


/** Reglas activas ordenadas por prioridad (y nombre, para que el orden sea estable). */
function ordenadas(rules: RulePurge[]): RulePurge[] {
  return rules.filter((r) => r.activa !== false).sort((a, b) => (a.prioridad ?? 100) - (b.prioridad ?? 100) || a.nombre.localeCompare(b.nombre));
}

/** Reglas de presión en su orden efectivo. */
function orderPresion(rules: RulePurge[], presion: PressureConfig | undefined): RulePurge[] {
  const propias = ordenadas(rules).filter((r) => r.soloPresion);
  if (!presion?.orden) return propias;
  return presion.orden.flatMap((n) => propias.filter((r) => r.nombre === n));
}

/** Todos los errores de un conjunto de reglas contra las entidades de la base principal. */
function errorsOf(p: ServerPlugin, rules: RulePurge[]): string[] {
  return [...ruleErrors(rules), ...rules.flatMap((r) => errorsAgainstEntities(r, p.db))];
}

/** Explica la configuración sin tocar datos: orden real de los pasos (con las caducidades puestas), errores y proyecciones vigentes. */
export async function explainRules(p: ServerPlugin): Promise<RulesExplanation> {
  const c = purgeEfectiva(cfgDe(p));
  const rules = c.reglas ?? [];
  const normales = ordenadas(rules).filter((r) => !r.soloPresion).map((r) => r.nombre);
  const order = [...(c.obsoletas === false ? [] : ["obsoletas"]), ...normales, ...(c.general ? ["general"] : []), "usuarios"];
  const presion = [...orderPresion(rules, c.presion).map((r) => r.nombre), ...((c.presion?.ultimoRecurso ?? "lru") === "lru" && c.presion ? ["lru"] : [])];
  return { orden: order, presion, errores: errorsOf(p, rules), reglas: rules, proyecciones: await currentProjections(p) };
}
/** @deprecated Renombrado a `explainRules` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const explicarReglas = explainRules;


/** Falla si alguna regla no coincide con las entidades. */
export function requireRulesValidas(p: ServerPlugin, rules: RulePurge[]): void {
  const errors = errorsOf(p, rules);
  if (errors.length) throw new ValidationError(errors.join("; "));
}
/** @deprecated Renombrado a `requireRulesValidas` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const exigirReglasValidas = requireRulesValidas;


/** Filas y bytes de la caché. */
async function medir(p: ServerPlugin): Promise<SizeCache> {
  const cache = cacheOf(p);
  const r = await sql<{ filas: number; bytes: number | null }>`select count(*) as ${sql.id("filas")}, sum(${cache.col("c", "bytes")}) as ${sql.id("bytes")} from ${sql.table(cache.table)} as c`.execute(kyselyOf(p));
  return { filas: Number(r.rows[0]?.filas ?? 0), bytes: Number(r.rows[0]?.bytes ?? 0) };
}

/** Predicado de un paso sin lo que ya tomaron los anteriores (simulación). */
function withoutPrevios(pred: Raw, previos: Raw[]): Raw {
  return previos.length ? sql`${pred} and not (${sql.join(previos, sql` or `)})` : pred;
}

/** Cuenta lo que un paso tomaría y trae la muestra. */
async function contar(p: ServerPlugin, pred: Raw, previos: Raw[]): Promise<{ filas: number; bytes: number; muestra: SamplePurge[] }> {
  const cache = cacheOf(p);
  const col = (f: string) => cache.col("c", f);
  const donde = withoutPrevios(pred, previos);
  const table = sql.table(cache.table);
  const r = await sql<{ filas: number; bytes: number | null }>`select count(*) as ${sql.id("filas")}, sum(${col("bytes")}) as ${sql.id("bytes")} from ${table} as c where ${donde}`.execute(kyselyOf(p));
  const fields = ["huella", "entidad", "id", "tipo", "modelo", "hits", "fultimohit"];
  const seleccion = sql.join(fields.map((f) => sql`${col(f)} as ${sql.id(f)}`));
  const page = cache.engine.page(SAMPLE, undefined) ?? sql``;
  const m = await sql<SamplePurge>`select ${seleccion} from ${table} as c where ${donde} order by ${orderLru(cache)} ${page}`.execute(kyselyOf(p));
  const sample = m.rows.map((f) => ({ ...f, hits: Number(f.hits), fultimohit: f.fultimohit ? String(f.fultimohit) : null }));
  return { filas: Number(r.rows[0]?.filas ?? 0), bytes: Number(r.rows[0]?.bytes ?? 0), muestra: sample };
}

/** Falta por quitar para llegar al objetivo. */
function exceso(t: SizeCache, objetivoRows: number | null, objetivoBytes: number | null): SizeCache {
  return { filas: objetivoRows === null ? 0 : Math.max(0, t.filas - objetivoRows), bytes: objetivoBytes === null ? 0 : Math.max(0, t.bytes - objetivoBytes) };
}

/** Purga: `simular` informa sin borrar. Reglas ajenas a la configuración llegan en `reglas` y pasan la misma validación. */
export async function purge(p: ServerPlugin, entrada: unknown = {}): Promise<ReportPurge> {
  const input = validado<PurgeInput>(ZPurgeInput, entrada ?? {});
  const c = purgeEfectiva(cfgDe(p));
  const rules = input.reglas ?? c.reglas ?? [];
  requireRulesValidas(p, rules);
  const cache = cacheOf(p);
  const simulate = input.simular ?? false;
  const ahora = input.ahora ? new Date(input.ahora) : new Date();
  const incluido = (step: string) => !input.solo || input.solo.includes(step);
  const tables: string[] = [];
  try {
    const stepOf = async (r: RulePurge, phase: "regla" | "presion"): Promise<StepPlan<Raw>> => ({
      paso: r.nombre,
      fase: phase,
      pred: predicateRule(r, cache, ahora, r.donde || r.huerfanos ? await resolveCrossing(p, r, cache, ahora, tables) : undefined),
    });
    const normales: StepPlan<Raw>[] = [];
    if (c.obsoletas !== false && incluido("obsoletas")) normales.push({ paso: "obsoletas", fase: "regla", pred: predicateObsoletas(await currentProjections(p), cache) });
    for (const r of ordenadas(rules).filter((r) => !r.soloPresion)) if (incluido(r.nombre)) normales.push(await stepOf(r, "regla"));
    if (c.general && incluido("general")) normales.push({ paso: "general", fase: "regla", pred: predicateGeneral(c.general.sinHitsDias, rules, cache, ahora) });
    const presion = c.presion;
    const planPresion: StepPlan<Raw>[] = [];
    if (incluido("presion")) {
      for (const r of orderPresion(rules, presion)) planPresion.push(await stepOf(r, "presion"));
      if (presion && (presion.ultimoRecurso ?? "lru") === "lru") planPresion.push({ paso: "lru", fase: "presion", pred: sql`1 = 1` });
    }

    const initial = await medir(p);
    const actual: SizeCache = { ...initial };
    const steps: StepPurge[] = [];
    const previos: Raw[] = [];
    const batch = c.lote ?? 500;
    let presupuesto = batch * (c.maxLotes ?? 20);
    let pending = false;
    const purgadas = new Map<string, { modelo: string; dims: number; tipo: string; entidad: string; n: number }>();

    /** Borra por tandas, lo menos usado primero, hasta `basta`; acumula por contador. */
    const borrar = async (plan: StepPlan<Raw>, basta: () => boolean): Promise<StepPurge> => {
      const col = (f: string) => cache.col("c", f);
      const salida: StepPurge = { paso: plan.paso, fase: plan.fase, filas: 0, bytes: 0, estimado: false, muestra: [] };
      const fields = sql.join(["icache", "bytes", "modelo", "dims", "tipo", "entidad", "huella", "id", "hits", "fultimohit"].map((f) => sql`${col(f)} as ${sql.id(f)}`));
      while (!basta()) {
        if (presupuesto <= 0) {
          pending = true;
          break;
        }
        const pedido = Math.min(batch, presupuesto);
        const page = cache.engine.page(pedido, undefined) ?? sql``;
        const r = await sql<SamplePurge & { icache: number; bytes: number; dims: number }>`select ${fields} from ${sql.table(cache.table)} as c where ${plan.pred} order by ${orderLru(cache)} ${page}`.execute(kyselyOf(p));
        if (!r.rows.length) break;
        const ids: number[] = [];
        for (const f of r.rows) {
          if (basta()) break;
          ids.push(Number(f.icache));
          salida.filas++;
          salida.bytes += Number(f.bytes);
          actual.filas--;
          actual.bytes -= Number(f.bytes);
          presupuesto--;
          if (salida.muestra.length < SAMPLE) salida.muestra.push({ huella: f.huella, entidad: f.entidad, id: f.id, tipo: f.tipo, modelo: f.modelo, hits: Number(f.hits), fultimohit: f.fultimohit ? String(f.fultimohit) : null });
          const k = `${f.modelo}|${f.dims}|${f.tipo}|${f.entidad}`;
          const g = purgadas.get(k) ?? { modelo: f.modelo, dims: Number(f.dims), tipo: f.tipo, entidad: f.entidad, n: 0 };
          g.n++;
          purgadas.set(k, g);
        }
        for (const t of trozos(ids)) await sql`delete from ${sql.table(cache.table)} where ${cache.col(null, "icache")} in (${sql.join(t)})`.execute(kyselyOf(p));
        if (r.rows.length < pedido) break;
      }
      return salida;
    };

    for (const plan of normales) {
      if (simulate) {
        const n = await contar(p, plan.pred, previos);
        actual.filas -= n.filas;
        actual.bytes -= n.bytes;
        previos.push(plan.pred);
        steps.push({ paso: plan.paso, fase: plan.fase, estimado: false, ...n });
        continue;
      }
      steps.push(await borrar(plan, () => false));
    }

    const maxRows = presion?.maxFilas ?? null;
    const maxBytes = presion?.maxBytes ?? null;
    const pct = (presion?.objetivoPct ?? 80) / 100;
    const objetivoRows = maxRows === null ? null : Math.floor(maxRows * pct);
    const objetivoBytes = maxBytes === null ? null : Math.floor(maxBytes * pct);
    const activada = incluido("presion") && ((maxRows !== null && actual.filas > maxRows) || (maxBytes !== null && actual.bytes > maxBytes));
    if (activada) {
      const sobra = () => exceso(actual, objetivoRows, objetivoBytes);
      const ready = () => sobra().filas === 0 && sobra().bytes === 0;
      for (const plan of planPresion) {
        if (ready()) break;
        if (!simulate) {
          const hecho = await borrar(plan, ready);
          steps.push(hecho);
          continue;
        }
        const n = await contar(p, plan.pred, previos);
        if (!n.filas) continue;
        const porRow = n.bytes / n.filas;
        const rows = Math.min(n.filas, Math.max(sobra().filas, Math.ceil(sobra().bytes / (porRow || 1))));
        const bytes = Math.round(rows * porRow);
        actual.filas -= rows;
        actual.bytes -= bytes;
        previos.push(plan.pred);
        steps.push({ paso: plan.paso, fase: plan.fase, filas: rows, bytes, estimado: rows < n.filas, muestra: n.muestra.slice(0, rows) });
      }
    }
    for (const g of purgadas.values()) await addCounter(p, { modelo: g.modelo, dims: g.dims, tipo: g.tipo, entidad: g.entidad }, { hits: 0, misses: 0, purgadas: g.n });
    const users = incluido("usuarios") ? await purgeProfiles(p, simulate) : { dias: cfgDe(p).usuarios?.diasSinInteraccion ?? TTL_USUARIO_DAYS, expirados: 0, muestra: [] };
    return { simulacion: simulate, ahora: ahora.toISOString(), inicial: initial, final: actual, pasos: steps, presion: { activada, maxFilas: maxRows, maxBytes, objetivoFilas: objetivoRows, objetivoBytes }, pendiente: pending, usuarios: users };
  } finally {
    await cleanCrossings(p, tables);
  }
}
/** @deprecated Renombrado a `purge` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const purgar = purge;
