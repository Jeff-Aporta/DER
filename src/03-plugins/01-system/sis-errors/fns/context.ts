/**
 * fns/context.ts (plugin `errores`) — el CONTEXTO de un fallo: qué versión corre, en qué nodo, quién lo reportó y la huella
 * que deduplica las repeticiones. Sin base de datos: sólo lee el entorno y normaliza texto.
 *
 * - La huella: hash de controller + mensaje normalizado + primera línea propia del stack. Dos fallos con la misma huella
 *   son el mismo fallo (se cuentan, no se multiplican).
 * - El contexto: lo MÁXIMO y SANEADO que se guarda (nunca secretos).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { sanitize } from "@Jeff-Aporta/DER/src/00-common/saneo.ts";
import type { ClientFail, ClientPlugin } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { BaseCtx } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { EnlacesErrors, ErrorReport, FailureRegisterable, LineProgress, ReportClient } from "../schemas.ts";
import { CATEGORY_UI, HTTP_SERVER, MAX_LINE_STACK, MAX_MESSAGE_NORMALIZED, MAX_REPORTS_POR_MINUTE, LONG_HUELLA, MAX_TITLE, MS_MINUTE, ORIGIN_CLIENT, ORIGIN_SERVER, SEVERITY_SIGNUP, SEVERITY_MEDIA, TIPO_CLIENT, TIPO_SYSTEM } from "../schemas.ts";

/** Una variable del entorno (Deno o Node); sin permiso de entorno, `null`. */
function entornoGet(name: string): string | undefined {
  const g = globalThis as { Deno?: { env?: { get(n: string): string | undefined } }; process?: { env?: Record<string, string | undefined> } };
  try {
    const v = g.Deno?.env?.get(name);
    if (v) return v;
  } catch { /* sin permiso de entorno */ }
  return g.process?.env?.[name];
}

/** La versión/SHA de la app (del entorno); `null` si no se sabe. */
export function versionOf(): string | null {
  for (const name of ["APP_SHA", "GIT_SHA", "COMMIT_SHA", "VERSION_COMMIT", "DER_SHA", "APP_VERSION", "VERSION"]) {
    const v = entornoGet(name);
    if (v) return v;
  }
  return null;
}

/** El nombre del nodo (del entorno o del host); `null` si no se sabe. */
export function nodeOf(): string | null {
  const v = entornoGet("DSH_NODO") ?? entornoGet("NODO") ?? entornoGet("HOSTNAME");
  if (v) return v;
  try {
    return (globalThis as { Deno?: { hostname?: () => string } }).Deno?.hostname?.() ?? null;
  } catch {
    return null;
  }
}
/** @deprecated Renombrado a `nodeOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const nodoDe = nodeOf;


/** El usuario de una sesión (del JWT: `sub`, `id` o `usuario`); `null` si no hay o no se puede leer. */
export function userOf(token: string | null | undefined): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length < 2) return null;
  try {
    const b64 = (parts[1] ?? "").replace(/-/g, "+").replace(/_/g, "/");
    const data = JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "="))) as Record<string, unknown>;
    const id = data["sub"] ?? data["id"] ?? data["usuario"];
    return typeof id === "string" || typeof id === "number" ? String(id) : null;
  } catch {
    return null;
  }
}

/** El mensaje normalizado (para comparar fallos): sin espacios de más y recortado. */
function messageNormalized(message: string): string { return message.trim().replace(/\s+/g, " ").slice(0, MAX_MESSAGE_NORMALIZED); }

/** La primera línea del stack que es de la app (no de `node_modules` ni del runtime). */
function lineOwn(stack: string | undefined): string {
  if (!stack) return "";
  const lines = stack.split("\n").map((l) => l.trim()).filter(Boolean);
  const own = lines.find((l) => !/node_modules|deno[\\/]|ext:|internal[\\/]|<anonymous>|at async/.test(l));
  return (own ?? lines[0] ?? "").replace(/:\d+:\d+$/, "").slice(0, MAX_LINE_STACK);
}

/**
 * La huella de un fallo: hash de controller + mensaje normalizado + primera línea propia del stack.
 * Dos fallos con la misma huella son el mismo fallo (se cuentan, no se multiplican).
 */
export async function huellaOfError(controller: string, message: string, stack?: string): Promise<string> {
  const input = `${controller}|${messageNormalized(message)}|${lineOwn(stack)}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, LONG_HUELLA);
}
/** @deprecated Renombrado a `huellaOfError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const huellaDeError = huellaOfError;


/** Título por defecto: el comienzo de la descripción o la ruta. */
export function titleOf(title: string | undefined, description: string, route: string | undefined): string { return (title ?? (description.trim().split("\n")[0] || `Reporte en ${route ?? "la app"}`)).slice(0, MAX_TITLE); }

/** El contexto MÁXIMO y SANEADO de un fallo: lo que se guarda en `contexto` (nunca secretos). */
export function contextFailure(failure: FailureRegisterable): Record<string, unknown> {
  return {
    origen: ORIGIN_SERVER,
    metodo: failure.metodo,
    status: failure.status,
    causa: failure.causa ?? null,
    controller: failure.controller ?? null,
    schema: failure.schema ?? null,
    stack: failure.stack ?? null,
    entrada: sanitize(failure.entrada ?? null),
    version: failure.version ?? versionOf(),
    nodo: failure.nodo ?? nodeOf(),
    usuario: failure.usuario ?? null,
  };
}
/** @deprecated Renombrado a `contextFailure` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contextoFallo = contextFailure;


/** Columna json como arreglo (puede llegar como texto). */
export function bitacora(v: unknown): LineProgress[] {
  const dato = typeof v === "string" ? JSON.parse(v) : v;
  return Array.isArray(dato) ? dato as LineProgress[] : [];
}

/**
 * `onFail` listo para un controller o plugin de cliente: reporta a `errores` los fallos de la app (≥ 500 y errores de red;
 * los 4xx son del usuario y no se reportan) como `tipo: "sistema"` y con el contexto MÁXIMO y SANEADO (app, ruta, método,
 * controller, entrada sin secretos, stack, versión/SHA, nodo y usuario si lo hay). Sin sesión pide la llave pública del día.
 * Máx. 5 por minuto, sin repetir el mismo fallo en 60 s y sin reportar los de `errores/` (no se reporta a sí mismo). Nunca lanza.
 *
 * ```ts
 * const errores = createClient(errorsPlugin, { baseUrl: "/api", headers: auth.headers });
 * const crm = createClient(crmPlugin, { baseUrl: "/api", headers: auth.headers, onFail: reportarFallosCon(errores, { apporigin: "crm" }) });
 * ```
 */
export function reportFailuresCon(errors: ClientPlugin, opts: { apporigin?: string; ruta?: () => string } = {}): (fallo: ClientFail) => void {
  const vistos = new Map<string, number>();
  const envios: number[] = [];
  return (fallo) => {
    if (fallo.path.startsWith("errores/") || fallo.path.startsWith("error/")) return;
    if (fallo.status !== 0 && fallo.status < HTTP_SERVER) return;
    const ahora = Date.now();
    const key = `${fallo.method} ${fallo.path} ${fallo.status}`;
    while (envios.length && envios[0]! < ahora - MS_MINUTE) envios.shift();
    if (envios.length >= MAX_REPORTS_POR_MINUTE || (vistos.get(key) ?? 0) > ahora - MS_MINUTE) return;
    vistos.set(key, ahora);
    envios.push(ahora);
    void (async () => {
      try {
        const llave = errors.token ? undefined : (await errors["llaveReportes"]()).llave;
        await errors["reportarError"]({
          titulo: `${fallo.method} ${fallo.path} → ${fallo.status || "sin conexión"}`,
          descripcion: fallo.message,
          severidad: SEVERITY_SIGNUP,
          tipo: TIPO_SYSTEM,
          ruta: opts.ruta?.() ?? fallo.path,
          contexto: {
            origen: ORIGIN_CLIENT,
            metodo: fallo.method,
            status: fallo.status,
            controller: fallo.controller ?? fallo.path.split("/")[0] ?? "",
            url: fallo.url ?? null,
            stack: fallo.stack ?? null,
            entrada: fallo.body ?? null,
            version: versionOf(),
            nodo: nodeOf(),
            usuario: userOf(errors.token),
          },
          ...(opts.apporigin ? { apporigin: opts.apporigin } : {}),
          ...(llave ? { llave } : {}),
        });
      } catch { /* reportar un fallo nunca causa otro */ }
    })();
  };
}
/** @deprecated Renombrado a `reportFailuresCon` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const reportarFallosCon = reportFailuresCon;


/**
 * El helper del CLIENTE para reportar un fallo de UI/UX o de comportamiento: entra en la tabla como `tipo: "cliente"`
 * con su categoría (`ui`, `ux` o `comportamiento`). Sin sesión pide la llave pública del día. Nunca lanza.
 *
 * ```ts
 * const errores = createClient(errorsPlugin, { baseUrl: "/api", headers: auth.headers });
 * await reportarCliente(errores, { apporigin: "crm" })({ titulo: "El botón no guarda", categoria: "ui", descripcion: "…" });
 * ```
 */
export function reportClient(errors: ClientPlugin, opts: { apporigin?: string } = {}): (reporte: ReportClient) => Promise<void> {
  return async (reporte) => {
    try {
      const llave = errors.token ? undefined : (await errors["llaveReportes"]()).llave;
      await errors["reportarError"]({
        titulo: reporte.titulo,
        descripcion: reporte.descripcion ?? "",
        severidad: reporte.severidad ?? SEVERITY_MEDIA,
        tipo: TIPO_CLIENT,
        categoria: reporte.categoria ?? CATEGORY_UI,
        ...(reporte.ruta ? { ruta: reporte.ruta } : {}),
        ...(reporte.url ? { url: reporte.url } : {}),
        contexto: { origen: ORIGIN_CLIENT, version: versionOf(), nodo: nodeOf(), usuario: userOf(errors.token), ...(reporte.contexto ?? {}) },
        ...(opts.apporigin ? { apporigin: opts.apporigin } : {}),
        ...(llave ? { llave } : {}),
      });
    } catch { /* reportar un fallo nunca causa otro */ }
  };
}
/** @deprecated Renombrado a `reportClient` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const reportarCliente = reportClient;


/** Petición con el token de un reporte (sin sesión). */
export async function conToken(p: ClientPlugin, route: string, token: string, init: RequestInit = {}): Promise<unknown> {
  const headers = new Headers(await p.headers());
  new Headers(init.headers).forEach((v, k) => headers.set(k, v));
  headers.set("x-reporte-token", token);
  const base = String(p.config.baseUrl).replace(/\/+$/, "");
  const hacer = (p.config.fetch ?? fetch) as typeof fetch;
  const res = await hacer(`${base}/${route}`, { ...init, headers });
  const data = await res.json().catch(() => null) as { error?: string } | null;
  if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data;
}

/** Avisa al consumidor sin tumbar el reporte: el dato ya quedó guardado. */
export async function avisaA(enlaces: EnlacesErrors, row: ErrorReport, ctx: BaseCtx): Promise<void> {
  try {
    await enlaces.alReportar?.(row, ctx);
  } catch (err) {
    console.error("[errores] alReportar", err instanceof Error ? err.message : String(err));
  }
}

/** Avisa al consumidor de que alguien pidió la solución (el que lanza el agente). */
export async function avisaRequest(enlaces: EnlacesErrors, row: ErrorReport, ctx: BaseCtx): Promise<void> {
  try {
    await enlaces.alSolicitarSolucion?.(row, ctx);
  } catch (err) {
    console.error("[errores] alSolicitarSolucion", err instanceof Error ? err.message : String(err));
  }
}
/** @deprecated Renombrado a `avisaRequest` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const avisaSolicitud = avisaRequest;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `versionOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const versionDe = versionOf;
/** @deprecated Renombrado a `userOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const usuarioOf = userOf
/** @deprecated Renombrado a `usuarioOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const usuarioDe = usuarioOf;
;
/** @deprecated Renombrado a `titleOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tituloDe = titleOf;
