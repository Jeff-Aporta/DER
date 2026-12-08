/**
 * Triggers de errores: el sistema que convierte un montón de errores en un agente que los investiga (plan maestro §3.2).
 *
 * - `plantillaErroresDsh(ctx)`: la plantilla base del contexto que viaja al agente (app, repo, rutas, controllers,
 *   errores completos agrupados por huella, commits, pruebas, despliegue y los endpoints para informar y cerrar).
 * - `dshTrigger(opts)`: el trigger por defecto. Cuando hay `umbral` errores pendientes de los tipos indicados, TOMA el
 *   lote (atómico: dos nodos no toman lo mismo), genera el texto y lanza `dsh-trigger` (§3.1) con la huella del lote.
 *   Si `dsh-trigger` devuelve `75` (no hay MiniMax) suelta el lote con la nota «sin MiniMax: espera a medianoche».
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { saneaTexto } from "@Jeff-Aporta/DER/src/00-common/saneo.ts";
import type { ColaOperaciones, CtxPlantillaErrores, CtxTrigger, ErroresConfig, ErrorReporte, EventoTrigger, OpcionesDshTrigger, ResultadoComando, Trigger } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/schemas.ts";

/** ¿Este host puede lanzar procesos? (`Deno.Command`: PC y VPS; en Workers no, y el trigger queda de no-op). */
export function puedeLanzarProcesos(): boolean {
  return typeof Deno !== "undefined" && typeof (Deno as unknown as { Command?: unknown }).Command === "function";
}

/**
 * Lanza un comando y le pasa el contexto por la entrada estándar (`< contexto.md`, como pide §3.1).
 * Nunca lanza: si el comando no existe o falla, devuelve el código y el texto.
 */
export async function lanza(comando: string, args: string[], texto: string): Promise<ResultadoComando> {
  if (!puedeLanzarProcesos()) return { codigo: 75, salida: "este host no puede lanzar procesos" };
  try {
    const hijo = new Deno.Command(comando, { args, stdin: "piped", stdout: "piped", stderr: "piped" }).spawn();
    const escritor = hijo.stdin.getWriter();
    await escritor.write(new TextEncoder().encode(texto));
    await escritor.close();
    const salida = await hijo.output();
    return { codigo: salida.code, salida: `${new TextDecoder().decode(salida.stdout)}\n${new TextDecoder().decode(salida.stderr)}`.trim() };
  } catch (err) {
    return { codigo: 127, salida: err instanceof Error ? err.message : String(err) };
  }
}

/** El texto de un error dentro de la plantilla (recortado: el contexto no se desborda). */
function bloqueDe(e: ErrorReporte, adjuntos: { ierror: number; nombre: string; url: string; mime?: string }[]): string[] {
  const l: string[] = [];
  const ctx = (e.contexto ?? {}) as Record<string, unknown>;
  const repeticiones = Math.max(1, Number(e.repeticiones ?? 1));
  l.push(`- **${e.titulo}**`);
  l.push(`  - id: ${e.ierror} · tipo: ${e.tipo} · estado: ${e.estado} · repeticiones: ${repeticiones}`);
  l.push(`  - ruta: ${e.ruta ?? "-"} · método: ${String(ctx["metodo"] ?? "-")} · controller: ${String(ctx["controller"] ?? "-")} · schema: ${String(ctx["schema"] ?? "-")}`);
  l.push(`  - detalle: ${saneaTexto(e.descripcion ?? "-", 2000)}`);
  l.push(`  - stack: ${saneaTexto(String(ctx["stack"] ?? "-"), 2000)}`);
  l.push(`  - entrada: ${saneaTexto(JSON.stringify(ctx["entrada"] ?? null), 1000)}`);
  l.push(`  - transcripción: ${saneaTexto(e.transcripcion ?? "-", 2000)}`);
  const propios = adjuntos.filter((a) => a.ierror === e.ierror);
  l.push(`  - adjuntos: ${propios.length ? propios.map((a) => `${a.nombre}${a.mime ? ` (${a.mime})` : ""} → ${a.url}`).join("; ") : "-"}`);
  const bitacora = Array.isArray(e.avance) ? e.avance : [];
  l.push(`  - bitácora: ${bitacora.length ? bitacora.map((b) => `${b.fh} ${b.agente}: ${b.texto}`).join(" | ") : "-"}`);
  return l;
}

/**
 * La plantilla base del contexto que viaja al agente. El consumidor la amplía con `personalizar` (o la reemplaza
 * por su propia `plantilla`, que puede llamarla con un contexto más rico: repo, commits, despliegue…).
 */
export function plantillaErroresDsh(ctx: CtxPlantillaErrores): string {
  const l: string[] = [];
  const app = ctx.app || "app";
  l.push(`# Errores de ${app}${ctx.repo ? ` (${ctx.repo})` : ""}`);
  l.push("");
  l.push("## Contexto");
  l.push("");
  l.push(`- App: ${app}`);
  l.push(`- Repo: ${ctx.repo ?? "(lo pone el consumidor)"}`);
  l.push(`- Ruta local (PC): ${ctx.carpeta ?? "(lo pone el consumidor)"}`);
  l.push(`- Ruta en el VPS: ${ctx.carpetaVps ?? "(lo pone el consumidor)"}`);
  l.push(`- API: ${ctx.urlApi ?? "(lo pone el consumidor)"}`);
  l.push(`- API de errores: ${ctx.urlErrores ?? "(lo pone el consumidor)"}`);
  l.push(`- Nodo: ${ctx.nodo ?? "(lo pone el consumidor)"}`);
  l.push(`- Versión/SHA: ${ctx.version ?? "(lo pone el consumidor)"}`);
  l.push(`- Agente: ${ctx.agente ?? "dsh"}`);
  l.push("");
  l.push("## Controllers y schemas implicados");
  l.push("");
  if (ctx.controllers?.length) for (const c of ctx.controllers) l.push(`- \`${c.nombre}\` — ${c.archivo}${c.schema ? ` (schema: \`${c.schema}\`)` : ""}`);
  else l.push("- (lo pone el consumidor: qué controllers y schemas tocó el fallo)");
  l.push("");
  l.push("## Errores (agrupados por huella, con el número de repeticiones)");
  l.push("");
  const adjuntos = ctx.adjuntos ?? [];
  const grupos = new Map<string, ErrorReporte[]>();
  for (const e of ctx.errores) {
    const clave = e.huella || `id-${e.ierror}`;
    const grupo = grupos.get(clave) ?? [];
    grupo.push(e);
    grupos.set(clave, grupo);
  }
  if (!grupos.size) l.push("- (no hay errores)");
  for (const [huella, filas] of grupos) {
    const repeticiones = filas.reduce((n, f) => n + Math.max(1, Number(f.repeticiones ?? 1)), 0);
    l.push(`### Huella \`${huella}\` — ${repeticiones} ${repeticiones === 1 ? "repetición" : "repeticiones"}`);
    l.push("");
    for (const f of filas) l.push(...bloqueDe(f, adjuntos));
    l.push("");
  }
  l.push("## Últimos commits del repo");
  l.push("");
  if (ctx.commits?.length) for (const c of ctx.commits) l.push(`- \`${c.sha}\` ${c.mensaje}${c.autor ? ` (${c.autor}` : ""}${c.autor && c.fecha ? ", " : ""}${c.fecha ? `${c.fecha})` : ""}`);
  else l.push("- (lo pone el consumidor)");
  l.push("");
  l.push("## Cómo correr las pruebas");
  l.push("");
  l.push(ctx.pruebas ?? "- (lo pone el consumidor)");
  l.push("");
  l.push("## Cómo desplegar y reiniciar");
  l.push("");
  l.push(ctx.despliegue ?? "- (lo pone el consumidor)");
  l.push("");
  l.push("## Endpoints para informar y cerrar");
  l.push("");
  const base = ctx.urlErrores ?? "(URL de la API de errores)";
  l.push(`- Informe (latido): \`POST ${base}/error/{id}/avance\` con \`{"agente":"…","texto":"…"}\``);
  l.push(`- Listo: \`POST ${base}/error/{id}/listo\``);
  l.push(`- Cerrar (borrar lo atendido): \`DELETE ${base}/errores\` con \`[{"ierror": {id}}]\``);
  l.push("");
  return l.join("\n");
}

/**
 * El trigger por defecto: al llegar a `umbral` errores pendientes de los tipos indicados, toma el lote, genera el
 * texto con la plantilla y lanza `dsh-trigger <carpeta> --origen der-errores --huella der-<app>-<lote>`.
 *
 * A medianoche no espera al umbral: lanza con lo que haya (una pila nocturna no debe esperar a 5).
 */
export function dshTrigger(opts: OpcionesDshTrigger): Trigger {
  const umbral = opts.umbral ?? 5;
  const tipos = opts.tipos ?? ["sistema", "reportado"];
  const comando = opts.comando ?? "dsh-trigger";
  // Las huellas ya lanzadas: el mismo lote no se lanza dos veces (a medianoche sí se reintenta).
  const lanzados = new Set<string>();
  return {
    nombre: opts.nombre ?? "dshTrigger",
    en: ["creado", "listo", "umbral", "medianoche"],
    async ejecutar(evt: EventoTrigger, ctx: CtxTrigger): Promise<void> {
      if (!puedeLanzarProcesos()) return;
      const minimo = evt === "medianoche" ? 1 : umbral;
      const pendientes = await ctx.cola.pendientes(tipos);
      // Los errores ACUMULADOS (cada fila con sus repeticiones): un fallo que se repite 5 veces son 5 errores.
      const acumulados = pendientes.reduce((n, e) => n + Math.max(1, Number(e.repeticiones ?? 1)), 0);
      if (acumulados < minimo) return;
      const agente = opts.agente ?? `dsh-${ctx.app}`;
      // La toma es ATÓMICA: si otro nodo ganó estos errores, no aparecen aquí y no se lanza dos veces.
      const lote = await ctx.cola.tomar({ agente, tipos, limite: pendientes.length });
      if (!lote.length) return;
      const primero = lote.reduce((m, e) => Math.min(m, Number(e.ierror)), Number(lote[0]?.ierror ?? 0));
      const huella = `der-${ctx.app}-${primero}-${lote.length}`;
      if (evt !== "medianoche" && lanzados.has(huella)) {
        await ctx.cola.soltar({ agente, ids: lote.map((e) => Number(e.ierror)), nota: "el mismo lote ya se lanzó" });
        return;
      }
      lanzados.add(huella);
      const ctxPlantilla: CtxPlantillaErrores = { app: ctx.app ?? "app", errores: lote, agente };
      const base = opts.plantilla ? await opts.plantilla(ctxPlantilla) : plantillaErroresDsh(ctxPlantilla);
      const texto = opts.personalizar ? await opts.personalizar(base, ctxPlantilla) : base;
      const titulo = `Errores de ${ctx.app}: ${lote.length} pendientes`;
      const salida = await lanza(comando, [opts.carpeta, "--origen", "der-errores", "--huella", huella, "--titulo", titulo], texto);
      if (salida.codigo !== 0) {
        const nota = salida.codigo === 75 ? "sin MiniMax: espera a medianoche" : `no se pudo lanzar ${comando} (código ${salida.codigo})`;
        await ctx.cola.soltar({ agente, ids: lote.map((e) => Number(e.ierror)), nota });
      }
    },
  };
}

/**
 * Dispara los triggers del `cfg` para un evento. UN TRIGGER QUE FALLA NUNCA ROMPE EL REPORTE: se registra y sigue.
 * Devuelve cuántos corrieron (para las pruebas).
 */
export async function dispararTriggers(cfg: ErroresConfig, cola: ColaOperaciones, evento: EventoTrigger, extra: Partial<CtxTrigger> = {}): Promise<number> {
  const lista = cfg.triggers ?? [];
  if (!lista.length) return 0;
  const ctx: CtxTrigger = { ...extra, evento, app: extra.app ?? cfg.app ?? "app", cfg, ahora: new Date(), cola };
  let corridos = 0;
  for (const t of lista) {
    if (!t.en.includes(evento)) continue;
    try {
      if (t.cuando && !(await t.cuando(evento, ctx))) continue;
      await t.ejecutar(evento, ctx);
      corridos++;
    } catch (err) {
      console.error(`[errores] trigger "${t.nombre}" (${evento})`, err instanceof Error ? err.message : String(err));
    }
  }
  return corridos;
}

/** Dispara el evento `umbral` si los pendientes de `sistema`/`reportado` llegan al umbral del `cfg`. */
export async function disparaUmbral(cfg: ErroresConfig, cola: ColaOperaciones): Promise<void> {
  if (!cfg.triggers?.length) return;
  const pendientes = await cola.pendientes(["sistema", "reportado"]);
  if (pendientes.length < cfg.umbral) return;
  await dispararTriggers(cfg, cola, "umbral", { pendientes: pendientes.length, errores: pendientes });
}
