/**
 * fns/vistas.ts (plugin de identidad) — las VISTAS que ve el front: las sesiones del usuario y los eventos de auditoría,
 * ya en su formato. Sin base ni red: el server cablea, aquí se decide.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
 */
import type { AuditEventInfo, AuditQuery, FilaEvento, FilaSesion, SessionInfoView } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/schemas.ts";
import { isoDe, marcaDeTiempo } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/fns/fechas.ts";

/** Las sesiones del usuario, ya en el formato del front (marcando la actual y sin las vencidas). */
export function vistasDeSesion(filas: readonly FilaSesion[], jtiActual: string, ahora: number): SessionInfoView[] {
  return filas.filter((s) => marcaDeTiempo(s.expira) > ahora).map((s): SessionInfoView => ({ jti: s.jti ?? "", emitido: isoDe(s.emitido), expira: isoDe(s.expira), ultimoAcceso: isoDe(s.ultimo_acceso), ip: s.ip ?? null, userAgent: s.user_agent ?? null, dispositivo: s.dispositivo ?? null, so: s.so ?? null, navegador: s.navegador ?? null, actual: s.jti === jtiActual }));
}

/** El filtro SQL de los eventos de auditoría (por usuario, acción y rango de fechas). */
export function whereDeEventos(query: AuditQuery): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  if (query.iusuario) where["iusuario"] = query.iusuario;
  if (query.accion) where["accion"] = query.accion;
  const desde = query.desde ? new Date(query.desde) : null;
  const hasta = query.hasta ? new Date(query.hasta) : null;
  if (desde && !Number.isNaN(desde.getTime())) where["creado"] = { ...(where["creado"] as object ?? {}), gte: desde };
  if (hasta && !Number.isNaN(hasta.getTime())) where["creado"] = { ...(where["creado"] as object ?? {}), lte: hasta };
  return where;
}

/** Los eventos de auditoría, ya en el formato del front. */
export function eventosDe(filas: readonly FilaEvento[]): AuditEventInfo[] {
  return filas.map((e): AuditEventInfo => ({ ievento: e.ievento ?? "", iusuario: e.iusuario ?? null, accion: e.accion ?? "", entidad: e.entidad ?? null, entidadId: e.entidad_id ?? null, ip: e.ip ?? null, userAgent: e.user_agent ?? null, dispositivo: e.dispositivo ?? null, jdata: e.jdata ?? null, creado: isoDe(e.creado) }));
}
