/**
 * Tareas programadas declaradas UNA vez y servidas por el host que toque: `Deno.cron` en el VPS (Deno), cron triggers en
 * Cloudflare Workers (`scheduled`) y temporizadores en Azure (un reloj por minuto). El plugin solo declara
 * `{ nombre, cron, handler }`; el host decide cómo dispararlo. Cron de 5 campos en UTC (`*`, número, lista `a,b`, rango
 * `a-b`, paso `a-b/n`; día de la semana 0–6, domingo = 0).
 *
 * ```ts
 * const tareas = declararTareas("cloudflare", errores.tareas());          // o "deno" | "azure"
 * export default { fetch: router.fetch, scheduled: tareas.scheduled };    // Cloudflare
 * // wrangler.toml → [triggers] crons = tareas.crons
 * ```
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import type { HostTasks, TaskScheduled, TasksDeclared } from "./schemas.ts";

/** Conjunto de valores de un campo del cron dentro de `[min, max]`; lanza si el campo no es válido. */
function field(text: string, min: number, max: number): Set<number> {
  const values = new Set<number>();
  for (const part of text.split(",")) {
    const [rango, stepTxt] = part.split("/");
    const step = stepTxt === undefined ? 1 : Number(stepTxt);
    if (!Number.isInteger(step) || step < 1) throw new Error(`Cron inválido: paso «${part}»`);
    let desde = min;
    let hasta = max;
    if (rango !== "*") {
      const [a, b] = rango!.split("-");
      desde = Number(a);
      hasta = b === undefined ? (stepTxt === undefined ? desde : max) : Number(b);
    }
    if (!Number.isInteger(desde) || !Number.isInteger(hasta) || desde < min || hasta > max || desde > hasta) throw new Error(`Cron inválido: «${part}» fuera de ${min}-${max}`);
    for (let v = desde; v <= hasta; v += step) values.add(v);
  }
  return values;
}

/** Valida un cron de 5 campos (lanza si no lo es). */
export function validateCron(cron: string): void {
  const p = cron.trim().split(/\s+/);
  if (p.length !== 5) throw new Error(`Cron inválido «${cron}»: se esperan 5 campos`);
  [[0, 59], [0, 23], [1, 31], [1, 12], [0, 6]].forEach(([min, max], i) => field(p[i]!, min!, max!));
}

/** ¿El cron (UTC) dispara en el minuto de `fecha`? */
export function cronMatches(cron: string, date: Date): boolean {
  validateCron(cron);
  const [mi, h, d, mes, dow] = cron.trim().split(/\s+/);
  return field(mi!, 0, 59).has(date.getUTCMinutes()) && field(h!, 0, 23).has(date.getUTCHours()) && field(d!, 1, 31).has(date.getUTCDate()) && field(mes!, 1, 12).has(date.getUTCMonth() + 1) && field(dow!, 0, 6).has(date.getUTCDay());
}
/** @deprecated Renombrado a `cronMatches` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cronCoincide = cronMatches;


/**
 * Declara las tareas para un host: `deno` (`Deno.cron`), `cloudflare` (usa `crons` en el trigger y `scheduled` como handler),
 * `azure` (un reloj por minuto; `detener()` lo apaga) o `manual` (pruebas: solo `ejecutar`). Siempre devuelve `ejecutar(nombre)`.
 */
export function declareTasks(host: HostTasks, tasks: TaskScheduled[]): TasksDeclared {
  for (const t of tasks) validateCron(t.cron);
  const porName = new Map(tasks.map((t) => [t.nombre, t]));
  const execute = async (nombre: string): Promise<unknown> => {
    const t = porName.get(nombre);
    if (!t) throw new Error(`No hay tarea «${nombre}»`);
    return await t.handler();
  };
  const crons = [...new Set(tasks.map((t) => t.cron))];
  const base: TasksDeclared = { host, crons, ejecutar: execute, detener: () => {}, scheduled: async () => {} };
  if (host === "deno") {
    const cron = (globalThis as unknown as { Deno?: { cron?: (nombre: string, cron: string, h: () => unknown) => void } }).Deno?.cron;
    if (!cron) throw new Error("Este runtime no tiene Deno.cron");
    for (const t of tasks) cron(cronName(t.nombre), t.cron, () => t.handler());
    return base;
  }
  if (host === "cloudflare") {
    return { ...base, scheduled: async (event: { cron?: string; scheduledTime?: number }) => {
      for (const t of tasks) if (t.cron === event.cron) await t.handler();
    } };
  }
  if (host === "azure") {
    const clock = setInterval(() => {
      const ahora = new Date();
      for (const t of tasks) if (cronMatches(t.cron, ahora)) void Promise.resolve(t.handler()).catch((e) => console.error("[tareas]", t.nombre, e));
    }, 60_000);
    (clock as unknown as { unref?: () => void }).unref?.();
    return { ...base, detener: () => clearInterval(clock) };
  }
  return base;
}
/** @deprecated Renombrado a `declareTasks` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const declararTareas = declareTasks;


/** Nombre apto para `Deno.cron` (solo letras, números, espacios, guiones y guiones bajos): «errores:purgar-atendidos» → «errores-purgar-atendidos». */
export function cronName(name: string): string { return name.replace(/[^A-Za-z0-9 _-]+/g, "-"); }
