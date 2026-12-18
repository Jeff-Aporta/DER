/**
 * fns/flows.ts (plugin `tks`) — la MAQUINA DE ESTADOS GENERICA: los flujos que declara la app (los pasos, en orden:
 * inicio → n intermedios → fin), el paso en el que esta cada tiquete, las transiciones que el flujo permite, el SLA de
 * cada paso y a quien se asigna al entrar en el.
 *
 * Aqui no hay SQL: la logica habla con la FUENTE que le pasa el server (`FuenteTks`: sus controllers con filas planas).
 *
 * - Un FLUJO es una lista de PASOS. El primero es el inicio y el ultimo el fin.
 * - Un PASO declara su clave (la compara la maquina), su etiqueta, su `slaMin` (los minutos que tiene para
 *   resolverse), a quien se asigna al entrar (`asignacion`) y, si quiere, a que pasos puede saltar (`siguientes`).
 *   Sin `siguientes`, del paso se pasa al siguiente de la lista.
 * - El SLA se materializa en `fhsla` del tiquete: la fecha en la que el paso vence.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { FlujoRow, FlujoInput, SourceTks, StepFlujo, Tk } from "../schemas.ts";
import { COMPANY_GLOBAL_TK, MS_MINUTE_TK } from "../schemas.ts";

/** El nombre de un flujo normalizado: MAYUSCULAS, sin espacios y con _ (asi "Delivery" y "delivery" son el mismo). */
export function normalizeFlujo(v: string): string {
  return v.trim().toUpperCase().replace(/\s+/g, "_").slice(0, 40);
}
/** @deprecated Renombrado a `normalizeFlujo` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const normalizaFlujo = normalizeFlujo;


/** La clave de un paso normalizada: MAYUSCULAS, sin espacios y con _ ("En camino" = "EN_CAMINO"). */
export function normalizeStep(v: string): string {
  return v.trim().toUpperCase().replace(/\s+/g, "_").slice(0, 40);
}
/** @deprecated Renombrado a `normalizeStep` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const normalizaPaso = normalizeStep;


/** Los pasos de un flujo (normalizados y en orden); sin pasos, la lista vacia. */
export function stepsOf(flujo: FlujoRow | null): StepFlujo[] {
  if (!flujo || !Array.isArray(flujo.pasos)) return [];
  return flujo.pasos;
}
/** @deprecated Renombrado a `stepsOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const pasosDe = stepsOf;


/** El paso de una clave (o null si el flujo no lo tiene). */
export function stepOf(flujo: FlujoRow | null, key: string): StepFlujo | null {
  const k = normalizeStep(key);
  return stepsOf(flujo).find((p) => normalizeStep(p.clave) === k) ?? null;
}
/** @deprecated Renombrado a `stepOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const pasoDe = stepOf;


/** El primer paso del flujo (el inicio). */
export function stepInitialOf(steps: StepFlujo[]): StepFlujo | null {
  return steps.length ? steps[0]! : null;
}
/** @deprecated Renombrado a `stepInitialOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const pasoInicialDe = stepInitialOf;


/** El ultimo paso del flujo (el fin). */
export function stepFinalOf(steps: StepFlujo[]): StepFlujo | null {
  return steps.length ? steps[steps.length - 1]! : null;
}
/** @deprecated Renombrado a `stepFinalOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const pasoFinalDe = stepFinalOf;


/** ¿Este paso es el fin (no se sale de el)? Lo es el ultimo de la lista o el que lo declara `final`. */
export function esFinalOf(steps: StepFlujo[], key: string): boolean {
  const p = steps.find((x) => normalizeStep(x.clave) === normalizeStep(key));
  if (!p) return false;
  if (p.final === true) return true;
  const last = stepFinalOf(steps);
  return last ? normalizeStep(last.clave) === normalizeStep(key) : false;
}
/** @deprecated Renombrado a `esFinalOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const esFinalDe = esFinalOf;


/** A que pasos se puede pasar desde este: los que declara (`siguientes`) o, si no declara, el siguiente de la lista. */
export function siguientesOf(steps: StepFlujo[], key: string): string[] {
  const p = steps.find((x) => normalizeStep(x.clave) === normalizeStep(key));
  if (!p) return [];
  if (esFinalOf(steps, key)) return [];
  if (Array.isArray(p.siguientes) && p.siguientes.length) return p.siguientes.map(normalizeStep);
  const i = steps.findIndex((x) => normalizeStep(x.clave) === normalizeStep(key));
  const siguiente = steps[i + 1];
  return siguiente ? [normalizeStep(siguiente.clave)] : [];
}
/** @deprecated Renombrado a `siguientesOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const siguientesDe = siguientesOf;


/** Cuando vence el SLA de un paso desde una fecha (null si el paso no tiene SLA). */
export function venceEnOf(step: StepFlujo | null, desde: string): string | null {
  if (!step || !step.slaMin) return null;
  const base = Date.parse(desde);
  if (Number.isNaN(base)) return null;
  return new Date(base + step.slaMin * MS_MINUTE_TK).toISOString();
}
/** @deprecated Renombrado a `venceEnOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const venceEnDe = venceEnOf;


/** Normaliza y valida los pasos de un flujo: claves unicas, al menos dos (inicio y fin) y sin saltos a pasos que no existen. */
export function validaSteps(steps: StepFlujo[]): StepFlujo[] {
  if (!Array.isArray(steps) || steps.length < 2) throw new ValidationError("Un flujo necesita al menos dos pasos (el inicio y el fin)");
  const vistos = new Set<string>();
  const salida: StepFlujo[] = [];
  for (const p of steps) {
    const key = normalizeStep(p.clave ?? "");
    if (!key) throw new ValidationError("Un paso del flujo no tiene clave");
    if (vistos.has(key)) throw new ValidationError("El paso «" + key + "» está repetido en el flujo");
    vistos.add(key);
    salida.push({
      clave: key,
      etiqueta: (p.etiqueta ?? key).trim().slice(0, 120),
      ...(p.slaMin ? { slaMin: p.slaMin } : {}),
      ...(p.asignacion ? { asignacion: p.asignacion.trim().slice(0, 120) } : {}),
      ...(Array.isArray(p.siguientes) && p.siguientes.length ? { siguientes: p.siguientes.map(normalizeStep) } : {}),
      ...(p.final === true ? { final: true } : {}),
    });
  }
  for (const p of salida) {
    for (const s of p.siguientes ?? []) if (!vistos.has(s)) throw new ValidationError("El paso «" + p.clave + "» salta a «" + s + "», que no existe en el flujo");
  }
  return salida;
}
/** @deprecated Renombrado a `validaSteps` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const validaPasos = validaSteps;


/** Los flujos de la empresa (los declara la app: `cfg.flujos` o `PUT tks/s/flujos/{flujo}`). */
export async function flujosOf(source: SourceTks, iempresa: string | null): Promise<FlujoRow[]> {
  const company = iempresa ?? COMPANY_GLOBAL_TK;
  const propias = await source.consultarFlujos({ where: { iempresa: company }, pageSize: 200 });
  return propias.filter((f) => f.bactivo !== false).sort((a, b) => a.flujo.localeCompare(b.flujo));
}
/** @deprecated Renombrado a `flujosOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const flujosDe = flujosOf;


/** El flujo de la empresa (o null si no lo tiene). */
export async function flujoOf(source: SourceTks, iempresa: string | null, flujo: string): Promise<FlujoRow | null> {
  const key = normalizeFlujo(flujo);
  const company = iempresa ?? COMPANY_GLOBAL_TK;
  const propias = await source.consultarFlujos({ where: { iempresa: company, flujo: key }, pageSize: 1 });
  if (propias.length) return propias[0]!;
  const globales = await source.consultarFlujos({ where: { iempresa: "*", flujo: key }, pageSize: 1 });
  return globales.length ? globales[0]! : null;
}
/** @deprecated Renombrado a `flujoOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const flujoDe = flujoOf;


/** Define o cambia un flujo de la empresa (declarativo, sin codigo). */
export async function defineFlujo(source: SourceTks, iempresa: string | null, flujo: string, input: FlujoInput): Promise<FlujoRow> {
  const key = normalizeFlujo(flujo);
  if (!key) throw new ValidationError("El flujo no tiene nombre");
  const company = iempresa ?? COMPANY_GLOBAL_TK;
  const previo = await source.leerFlujo({ iempresa: company, flujo: key });
  const steps = validaSteps(input.pasos ?? []);
  return source.guardarFlujo({ iempresa: company, flujo: key }, { nombre: input.nombre, descripcion: input.descripcion ?? previo?.descripcion ?? null, pasos: steps, bactivo: input.bactivo ?? previo?.bactivo ?? true, fhcre: previo?.fhcre ?? source.ahora(), fhact: previo ? source.ahora() : null });
}
/** @deprecated Renombrado a `defineFlujo` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const definirFlujo = defineFlujo;


/** Completa un tiquete con los datos de su flujo (el paso en el que entra y cuando vence su SLA). */
export async function completeStepOfFlujo(source: SourceTks, iempresa: string | null, tk: Tk): Promise<Partial<Tk>> {
  if (!tk.flujo) return {};
  const definition = await flujoOf(source, iempresa, tk.flujo);
  if (!definition) throw new ValidationError("La empresa no tiene el flujo «" + tk.flujo + "»");
  const steps = stepsOf(definition);
  const initial = stepInitialOf(steps);
  if (!initial) throw new ValidationError("El flujo «" + definition.flujo + "» no tiene pasos");
  const elegido = tk.paso ? stepOf(definition, tk.paso) : initial;
  if (!elegido) throw new ValidationError("El flujo «" + definition.flujo + "» no tiene el paso «" + (tk.paso ?? "") + "»");
  const step = normalizeStep(elegido.clave);
  const changes: Partial<Tk> = { flujo: normalizeFlujo(tk.flujo ?? ""), paso: step, estado: step, fhsla: venceEnOf(elegido, source.ahora()) };
  if (!tk.iusuarioAsignado && elegido.asignacion) changes.iusuarioAsignado = elegido.asignacion;
  return changes;
}
/** @deprecated Renombrado a `completeStepOfFlujo` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const completaPasoDeFlujo = completeStepOfFlujo;

