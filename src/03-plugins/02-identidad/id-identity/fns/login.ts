/**
 * fns/login.ts (plugin de identidad) — el LOGIN y su ENDURECIMIENTO: el motivo del fallo, el bloqueo por fuerza bruta, el
 * dispositivo nuevo, el viaje imposible y el refresco del último acceso. Sin base ni red: el server cablea, aquí se decide.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
 */
import type { FilaIntento, FilaUsuario, LoginReason } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/schemas.ts";
import { ULTIMO_ACCESO_MS } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/schemas.ts";
import { marcaDeTiempo } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/fns/fechas.ts";

/** Los fallos recientes que cuentan para el bloqueo por fuerza bruta (los de esta IP o los de este usuario). */
export function fallosDe(intentos: readonly FilaIntento[], ip: string, usuario: string | null, desde: number): FilaIntento[] { return intentos.filter((x) => x.resultado === "fallo" && marcaDeTiempo(x.creado) >= desde && (x.ip === ip || (usuario != null && x.iusuario === usuario))); }

/** El bloqueo activo por fuerza bruta: restante en segundos (0 = sin bloqueo). */
export function restanteDeBloqueo(fallos: readonly FilaIntento[], ahora: number, maxAttempts: number, lockSeconds: number): number {
  if (fallos.length < maxAttempts) return 0;
  const hasta = Math.max(...fallos.map((x) => marcaDeTiempo(x.creado))) + lockSeconds * 1000;
  return hasta > ahora ? Math.ceil((hasta - ahora) / 1000) : 0;
}

/** ¿Es la primera vez que este usuario entra desde este equipo? (hay sesiones previas y ninguna con esta huella). */
export function esDispositivoNuevo(hayPrevias: boolean, hayMismaHuella: boolean): boolean {
  if (!hayPrevias) return false;
  return !hayMismaHuella;
}

/** Viaje imposible básico: cambio de IP en menos de `minutos` respecto del último login correcto. */
export function esViajeImposible(ultimoIp: string | null, ip: string, haceMinutos: number, minMinutes: number, enabled: boolean): boolean {
  if (!enabled) return false;
  if (!ultimoIp || ultimoIp === ip) return false;
  return haceMinutos < minMinutes;
}

/**
 * El motivo del fallo de login: usuario inexistente, credenciales que no cuadran o usuario inactivo (`null` si el
 * login va bien). El mensaje que ve el cliente es el mismo en los tres casos (no se filtra cuál fue).
 */
export function motivoDeLogin(u: FilaUsuario | null | undefined, valido: boolean): LoginReason | null {
  if (!u) return "usuario_inexistente";
  if (!valido) return "credenciales";
  if (u.bactivo === false) return "usuario_inactivo";
  return null;
}

/** El throttle del refresco del último acceso (una escritura por minuto y sesión). */
export function tocaRefrescar(ultimoAcceso: unknown, ahora: number): boolean { return ahora - marcaDeTiempo(ultimoAcceso) > ULTIMO_ACCESO_MS; }
