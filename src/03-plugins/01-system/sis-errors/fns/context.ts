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
import { sanea } from "@Jeff-Aporta/DER/src/00-common/saneo.ts";
import type { ClientFail, ClientPlugin } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { BaseCtx } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { EnlacesErrores, ErrorReporte, FalloRegistrable, LineaAvance, ReporteCliente } from "../schemas.ts";
import { CATEGORIA_UI, HTTP_SERVIDOR, MAX_LINEA_STACK, MAX_MENSAJE_NORMALIZADO, MAX_REPORTES_POR_MINUTO, LARGO_HUELLA, MAX_TITULO, MS_MINUTO, ORIGEN_CLIENT, ORIGEN_SERVER, SEVERIDAD_ALTA, SEVERIDAD_MEDIA, TIPO_CLIENTE, TIPO_SISTEMA } from "../schemas.ts";

/** Una variable del entorno (Deno o Node); sin permiso de entorno, `null`. */
function entornoGet(nombre: string): string | undefined {
  const g = globalThis as { Deno?: { env?: { get(n: string): string | undefined } }; process?: { env?: Record<string, string | undefined> } };
  try {
    const v = g.Deno?.env?.get(nombre);
    if (v) return v;
  } catch { /* sin permiso de entorno */ }
  return g.process?.env?.[nombre];
}

/** La versión/SHA de la app (del entorno); `null` si no se sabe. */
export function versionOf(): string | null {
  for (const nombre of ["APP_SHA", "GIT_SHA", "COMMIT_SHA", "VERSION_COMMIT", "DER_SHA", "APP_VERSION", "VERSION"]) {
    const v = entornoGet(nombre);
    if (v) return v;
  }
  return null;
}

/** El nombre del nodo (del entorno o del host); `null` si no se sabe. */
export function nodoDe(): string | null {
  const v = entornoGet("DSH_NODO") ?? entornoGet("NODO") ?? entornoGet("HOSTNAME");
  if (v) return v;
  try {
    return (globalThis as { Deno?: { hostname?: () => string } }).Deno?.hostname?.() ?? null;
  } catch {
    return null;
  }
}

/** El usuario de una sesión (del JWT: `sub`, `id` o `usuario`); `null` si no hay o no se puede leer. */
export function userOf(token: string | null | undefined): string | null {
  if (!token) return null;
  const partes = token.split(".");
  if (partes.length < 2) return null;
  try {
    const b64 = (partes[1] ?? "").replace(/-/g, "+").replace(/_/g, "/");
    const datos = JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "="))) as Record<string, unknown>;
    const id = datos["sub"] ?? datos["id"] ?? datos["usuario"];
    return typeof id === "string" || typeof id === "number" ? String(id) : null;
  } catch {
    return null;
  }
}

/** El mensaje normalizado (para comparar fallos): sin espacios de más y recortado. */
function mensajeNormalizado(mensaje: string): string { return mensaje.trim().replace(/\s+/g, " ").slice(0, MAX_MENSAJE_NORMALIZADO); }

/** La primera línea del stack que es de la app (no de `node_modules` ni del runtime). */
function lineaPropia(stack: string | undefined): string {
  if (!stack) return "";
  const lineas = stack.split("\n").map((l) => l.trim()).filter(Boolean);
  const propia = lineas.find((l) => !/node_modules|deno[\\/]|ext:|internal[\\/]|<anonymous>|at async/.test(l));
  return (propia ?? lineas[0] ?? "").replace(/:\d+:\d+$/, "").slice(0, MAX_LINEA_STACK);
}

/**
 * La huella de un fallo: hash de controller + mensaje normalizado + primera línea propia del stack.
 * Dos fallos con la misma huella son el mismo fallo (se cuentan, no se multiplican).
 */
export async function huellaDeError(controller: string, mensaje: string, stack?: string): Promise<string> {
  const entrada = `${controller}|${mensajeNormalizado(mensaje)}|${lineaPropia(stack)}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(entrada));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, LARGO_HUELLA);
}

/** Título por defecto: el comienzo de la descripción o la ruta. */
export function titleOf(titulo: string | undefined, descripcion: string, ruta: string | undefined): string { return (titulo ?? (descripcion.trim().split("\n")[0] || `Reporte en ${ruta ?? "la app"}`)).slice(0, MAX_TITULO); }

/** El contexto MÁXIMO y SANEADO de un fallo: lo que se guarda en `contexto` (nunca secretos). */
export function contextoFallo(fallo: FalloRegistrable): Record<string, unknown> {
  return {
    origen: ORIGEN_SERVER,
    metodo: fallo.metodo,
    status: fallo.status,
    causa: fallo.causa ?? null,
    controller: fallo.controller ?? null,
    schema: fallo.schema ?? null,
    stack: fallo.stack ?? null,
    entrada: sanea(fallo.entrada ?? null),
    version: fallo.version ?? versionOf(),
    nodo: fallo.nodo ?? nodoDe(),
    usuario: fallo.usuario ?? null,
  };
}

/** Columna json como arreglo (puede llegar como texto). */
export function bitacora(v: unknown): LineaAvance[] {
  const dato = typeof v === "string" ? JSON.parse(v) : v;
  return Array.isArray(dato) ? dato as LineaAvance[] : [];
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
export function reportarFallosCon(errores: ClientPlugin, opts: { apporigin?: string; ruta?: () => string } = {}): (fallo: ClientFail) => void {
  const vistos = new Map<string, number>();
  const envios: number[] = [];
  return (fallo) => {
    if (fallo.path.startsWith("errores/") || fallo.path.startsWith("error/")) return;
    if (fallo.status !== 0 && fallo.status < HTTP_SERVIDOR) return;
    const ahora = Date.now();
    const clave = `${fallo.method} ${fallo.path} ${fallo.status}`;
    while (envios.length && envios[0]! < ahora - MS_MINUTO) envios.shift();
    if (envios.length >= MAX_REPORTES_POR_MINUTO || (vistos.get(clave) ?? 0) > ahora - MS_MINUTO) return;
    vistos.set(clave, ahora);
    envios.push(ahora);
    void (async () => {
      try {
        const llave = errores.token ? undefined : (await errores["llaveReportes"]()).llave;
        await errores["reportarError"]({
          titulo: `${fallo.method} ${fallo.path} → ${fallo.status || "sin conexión"}`,
          descripcion: fallo.message,
          severidad: SEVERIDAD_ALTA,
          tipo: TIPO_SISTEMA,
          ruta: opts.ruta?.() ?? fallo.path,
          contexto: {
            origen: ORIGEN_CLIENT,
            metodo: fallo.method,
            status: fallo.status,
            controller: fallo.controller ?? fallo.path.split("/")[0] ?? "",
            url: fallo.url ?? null,
            stack: fallo.stack ?? null,
            entrada: fallo.body ?? null,
            version: versionOf(),
            nodo: nodoDe(),
            usuario: userOf(errores.token),
          },
          ...(opts.apporigin ? { apporigin: opts.apporigin } : {}),
          ...(llave ? { llave } : {}),
        });
      } catch { /* reportar un fallo nunca causa otro */ }
    })();
  };
}

/**
 * El helper del CLIENTE para reportar un fallo de UI/UX o de comportamiento: entra en la tabla como `tipo: "cliente"`
 * con su categoría (`ui`, `ux` o `comportamiento`). Sin sesión pide la llave pública del día. Nunca lanza.
 *
 * ```ts
 * const errores = createClient(errorsPlugin, { baseUrl: "/api", headers: auth.headers });
 * await reportarCliente(errores, { apporigin: "crm" })({ titulo: "El botón no guarda", categoria: "ui", descripcion: "…" });
 * ```
 */
export function reportarCliente(errores: ClientPlugin, opts: { apporigin?: string } = {}): (reporte: ReporteCliente) => Promise<void> {
  return async (reporte) => {
    try {
      const llave = errores.token ? undefined : (await errores["llaveReportes"]()).llave;
      await errores["reportarError"]({
        titulo: reporte.titulo,
        descripcion: reporte.descripcion ?? "",
        severidad: reporte.severidad ?? SEVERIDAD_MEDIA,
        tipo: TIPO_CLIENTE,
        categoria: reporte.categoria ?? CATEGORIA_UI,
        ...(reporte.ruta ? { ruta: reporte.ruta } : {}),
        ...(reporte.url ? { url: reporte.url } : {}),
        contexto: { origen: ORIGEN_CLIENT, version: versionOf(), nodo: nodoDe(), usuario: userOf(errores.token), ...(reporte.contexto ?? {}) },
        ...(opts.apporigin ? { apporigin: opts.apporigin } : {}),
        ...(llave ? { llave } : {}),
      });
    } catch { /* reportar un fallo nunca causa otro */ }
  };
}

/** Petición con el token de un reporte (sin sesión). */
export async function conToken(p: ClientPlugin, ruta: string, token: string, init: RequestInit = {}): Promise<unknown> {
  const headers = new Headers(await p.headers());
  new Headers(init.headers).forEach((v, k) => headers.set(k, v));
  headers.set("x-reporte-token", token);
  const base = String(p.config.baseUrl).replace(/\/+$/, "");
  const hacer = (p.config.fetch ?? fetch) as typeof fetch;
  const res = await hacer(`${base}/${ruta}`, { ...init, headers });
  const data = await res.json().catch(() => null) as { error?: string } | null;
  if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data;
}

/** Avisa al consumidor sin tumbar el reporte: el dato ya quedó guardado. */
export async function avisaA(enlaces: EnlacesErrores, fila: ErrorReporte, ctx: BaseCtx): Promise<void> {
  try {
    await enlaces.alReportar?.(fila, ctx);
  } catch (err) {
    console.error("[errores] alReportar", err instanceof Error ? err.message : String(err));
  }
}

/** Avisa al consumidor de que alguien pidió la solución (el que lanza el agente). */
export async function avisaSolicitud(enlaces: EnlacesErrores, fila: ErrorReporte, ctx: BaseCtx): Promise<void> {
  try {
    await enlaces.alSolicitarSolucion?.(fila, ctx);
  } catch (err) {
    console.error("[errores] alSolicitarSolucion", err instanceof Error ? err.message : String(err));
  }
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `versionOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const versionDe = versionOf;
/** @deprecated Renombrado a `userOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const usuarioDe = userOf;
/** @deprecated Renombrado a `titleOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tituloDe = titleOf;
