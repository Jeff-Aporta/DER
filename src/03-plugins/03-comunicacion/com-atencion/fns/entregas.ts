/**
 * fns/entregas.ts (plugin de atención) — ENTREGAR UN MENSAJE AL CANAL. Un mensaje puede salir en varios envíos (la foto, las
 * opciones y el cobro): cada uno es una fila con su intento, su identificador y su estado, y el del mensaje es el del menos
 * avanzado. Un reintento manda solo las partes que faltan.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import { entregasVigentes, MOTIVOS_FALLO } from "../contrato/index.ts";
import type { MensajeAtencion } from "../contrato/index.ts";
import type { AlmacenAtencion, Canal, ClienteAtencion, FalloEntrega, MotivoFallo, ResultadoEntrega } from "../schemas.ts";
import { MOTIVOS_SIN_CONFIRMAR, ZAtencionServicios } from "../schemas.ts";
import { settleMessage } from "./mensajes.ts";

/** Un envío que no salió, con su motivo: lo lanza `services.entregar` para que el equipo sepa qué pasó y si puede reintentar. */
export class ErrorEntrega extends Error {
  /** Por qué no salió (decide si queda `fallido` o `sin_confirmar`). */
  readonly motivo: MotivoFallo;
  constructor(motivo: MotivoFallo, mensaje: string) {
    super(mensaje);
    this.name = "ErrorEntrega";
    this.motivo = motivo;
  }
}

/** Nombres de error de una conexión que se cortó: el mensaje pudo haber llegado. */
const CUT_ERRORS: readonly string[] = ["AbortError", "TimeoutError", "TimedOut", "ConnectionReset", "ConnectionAborted", "BrokenPipe", "UnexpectedEof"];

const failed = (motivo: MotivoFallo, error: string): FalloEntrega => ({ estado: MOTIVOS_SIN_CONFIRMAR.includes(motivo) ? "sin_confirmar" : "fallido", error: error.slice(0, 500), motivo });

/** Lo que se guarda de una entrega que no terminó bien: `sin_confirmar` si se cortó la conexión, `fallido` si no salió. */
function deliveryFailure(e: unknown): FalloEntrega {
  const err = e instanceof Error ? e : new Error(String(e));
  const declared = MOTIVOS_FALLO.find((m) => m === (err as { motivo?: unknown }).motivo);
  // Un `fetch` que se corta llega como TypeError sin más señas que su texto.
  const cut = CUT_ERRORS.includes(err.name) || (err instanceof TypeError && /error sending request|fetch failed|network/i.test(err.message));
  return failed(declared ?? (cut ? "conexion" : "rechazado"), err.message);
}

/** Aparta un intento: una fila en camino por cada parte que se va a mandar. */
export async function openAttempt(p: AlmacenAtencion, m: Pick<MensajeAtencion, "id" | "iempresa" | "entregas">, attempt: number, retryable: readonly string[]): Promise<void> {
  for (const e of entregasVigentes(m.entregas)) {
    if (retryable.includes(e.estado)) await p.controllers["entregas"]!.post({ imensaje: m.id, orden: e.orden, intento: attempt, iempresa: m.iempresa, estado: "pendiente" });
  }
}

/** Guarda cómo quedó una parte, salvo que el canal ya haya avisado algo más avanzado. */
async function saveResult(p: AlmacenAtencion, m: MensajeAtencion, part: { orden: number; exists: boolean }, sets: Record<string, unknown>): Promise<void> {
  const deliveries = p.controllers["entregas"]!;
  const key = { imensaje: m.id, orden: part.orden, intento: m.intentos ?? 1 };
  if (part.exists) await deliveries.change({ ...key, estado: ["pendiente", "sin_confirmar"] }, sets);
  else await deliveries.post({ ...key, iempresa: m.iempresa, ...sets });
}

/**
 * Entrega el intento en marcha de un mensaje y deja su estado al día. `services.entregar` devuelve un resultado por envío; si
 * lanza, fallan las partes que estaban en camino. Devuelve `false` si nadie entrega (el mensaje se queda en camino).
 */
export async function deliver(p: AlmacenAtencion, canal: Canal, cliente: ClienteAtencion, m: MensajeAtencion): Promise<boolean> {
  const send = ZAtencionServicios.parse(p.services ?? {}).entregar;
  if (!send) return false;
  const pending = entregasVigentes(m.entregas).filter((e) => e.estado === "pendiente").map((e) => e.orden);
  const last = Math.max(0, ...m.entregas.map((e) => e.orden));
  let results: ResultadoEntrega[];
  try {
    const r = await send(canal, cliente, m);
    results = Array.isArray(r) ? r : [r ?? {}];
  } catch (e) {
    const failure = deliveryFailure(e);
    for (const orden of pending) await saveResult(p, m, { orden, exists: true }, failure);
    await settleMessage(p, m.id);
    return true;
  }
  const seen = new Set<number>();
  for (const [i, r] of results.entries()) {
    const orden = r.orden ?? pending[i] ?? last + 1 + i - pending.length;
    seen.add(orden);
    const sets = r.error || r.motivo ? failed(r.motivo ?? "rechazado", r.error ?? "") : { estado: "enviado", iexterno: r.iexterno ?? null, error: null, motivo: null, fhenviado: r.fh ?? m.fhintento };
    await saveResult(p, m, { orden, exists: pending.includes(orden) }, sets);
  }
  // Una parte apartada de la que el canal no dijo nada no se queda en camino para siempre.
  for (const orden of pending) if (!seen.has(orden)) await saveResult(p, m, { orden, exists: true }, failed("interrumpido", "El canal no contestó por esta parte."));
  await settleMessage(p, m.id);
  return true;
}
