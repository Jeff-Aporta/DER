/**
 * Capacidades declarativas: cada plugin dice qué `requiere`, qué `usa` (opcional) y qué `ofrece` (catálogo en
 * `src/00-common/schemas.ts`: sesion, permisos, contexto, identidad, almacen, notificar, auditoria). El Router las
 * resuelve al arrancar: un requisito sin proveedor es ERROR; el orden de seed pone a los proveedores primero.
 *
 * - `permisos` se COMPONE: decide el primer proveedor que opine (los del consumidor, luego los plugins en orden); si
 *   ninguno opina, decide la puerta clásica del registro (compatibilidad).
 * - Las puertas clásicas del registro (`registry.secure`) cuentan como proveedores implícitos de `sesion` y `permisos`.
 * - Fakes estándar para pruebas: `permitirTodo()` y `denegarTodo()`.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/servidor.md
 */
import type { Scope, AuthDecision, Capability, ContextPermission, InputContext, ProviderContext, ProviderPermissions, Providers, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { CapabilitiesResolved, SourceScope, SourcesScope, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";

/** Permisos compuestos: decide el primero que opine (no `null`); si ninguno opina, `null`. */
function componerPermissions(...providers: ProviderPermissions[]): ProviderPermissions {
  return {
    async decidir(session: SessionInfo, action: string, ctx: ContextPermission): Promise<AuthDecision | null> {
      for (const p of providers) {
        const d = await p.decidir(session, action, ctx);
        if (d !== null) return d;
      }
      return null;
    },
  };
}

/** Fake de `permisos`: todo permitido (pruebas). */
export function allowTodo(): ProviderPermissions {
  return { decidir: (): AuthDecision => ({ allowed: true }) };
}

/** Fake de `permisos`: todo denegado (pruebas). */
export function denyTodo(): ProviderPermissions {
  return { decidir: (_s: SessionInfo, action: string): AuthDecision => ({ allowed: false, reason: `Denegado (denegarTodo): ${action}` }) };
}

/** Los parámetros de un path real según su patrón (`apps/{iapp}/x` contra `/api/apps/7/x`, alineado por el final). */
function parametersOf(pattern: string, camino: string): Record<string, string> {
  const p = pattern.split("/").filter(Boolean);
  const c = camino.split("/").filter(Boolean).slice(-p.length);
  const out: Record<string, string> = {};
  p.forEach((seg, i) => {
    const m = /^\{(\w+)\}$/.exec(seg);
    const value = c[i];
    if (m && m[1] && value !== undefined) out[m[1]] = decodeURIComponent(value);
  });
  return out;
}

/** El valor de una fuente del ámbito en la petición (`null` si no viene). */
function valueOf(source: SourceScope | undefined, input: InputContext): string | null {
  if (!source) return null;
  if ("query" in source) return new URL(input.request.url).searchParams.get(source.query);
  if ("cabecera" in source) return input.request.headers.get(source.cabecera);
  if ("param" in source) return parametersOf(input.patron, new URL(input.request.url).pathname)[source.param] ?? null;
  const claim = input.sesion?.[source.sesion] ?? input.sesion?.claims?.[source.sesion];
  return typeof claim === "string" ? claim : null;
}

/** Proveedor de `contexto` declarativo: la app y la empresa salen de la query, el path, una cabecera o la sesión. */
export function contextFromRequest(sources: SourcesScope): ProviderContext {
  return {
    ambito(input: InputContext): Scope {
      return { app: valueOf(sources.app, input), empresa: valueOf(sources.empresa, input) };
    },
  };
}

/** El orden topológico de los plugins: quien ofrece una capacidad va antes que quien la requiere o la usa. */
function orderTopologico(plugins: ServerPlugin[], ofrecidas: Map<ServerPlugin, Set<Capability>>): ServerPlugin[] {
  const out: ServerPlugin[] = [];
  const state = new Map<ServerPlugin, "visitando" | "hecho">();
  const visitar = (p: ServerPlugin): void => {
    const e = state.get(p);
    if (e === "hecho") return;
    if (e === "visitando") throw new Error(`Capacidades: ciclo entre plugins al ordenar (pasa por «${p.name}»)`);
    state.set(p, "visitando");
    for (const cap of [...(p.def.requiere ?? []), ...(p.def.usa ?? [])]) {
      for (const other of plugins) if (other !== p && ofrecidas.get(other)?.has(cap)) visitar(other);
    }
    state.set(p, "hecho");
    out.push(p);
  };
  for (const p of plugins) visitar(p);
  return out;
}

/**
 * Resuelve las capacidades de un router: los proveedores (los del consumidor ganan; `permisos` se compone) y el orden
 * de los plugins. Lanza si un plugin requiere una capacidad que nadie ofrece (las puertas del registro cuentan para
 * `sesion` y `permisos`).
 */
export function resolveCapabilities(plugins: ServerPlugin[], propias: Partial<Providers>, recordSecure: boolean): CapabilitiesResolved {
  const ofrecidas = new Map<ServerPlugin, Set<Capability>>();
  const providers: Partial<Providers> = {};
  const permissions: ProviderPermissions[] = propias.permisos ? [propias.permisos] : [];
  for (const p of plugins) {
    const dados: Partial<Providers> = p.def.ofrece ? p.def.ofrece.call(p) : {};
    ofrecidas.set(p, new Set(Object.keys(dados).filter((k): k is Capability => k in EMPTY)));
    if (dados.permisos) permissions.push(dados.permisos);
    if (dados.sesion && !providers.sesion) providers.sesion = dados.sesion;
    if (dados.contexto && !providers.contexto) providers.contexto = dados.contexto;
    if (dados.identidad && !providers.identidad) providers.identidad = dados.identidad;
    if (dados.almacen && !providers.almacen) providers.almacen = dados.almacen;
    if (dados.notificar && !providers.notificar) providers.notificar = dados.notificar;
    if (dados.auditoria && !providers.auditoria) providers.auditoria = dados.auditoria;
  }
  Object.assign(providers, { ...propias, ...(permissions.length ? { permisos: componerPermissions(...permissions) } : {}) });
  for (const p of plugins) {
    for (const cap of p.def.requiere ?? []) {
      const implicita = recordSecure && (cap === "sesion" || cap === "permisos");
      if (!providers[cap] && !implicita) throw new Error(`Capacidades: el plugin «${p.name}» requiere «${cap}» y ningún plugin ni el consumidor la ofrece`);
    }
  }
  return { proveedores: providers, orden: orderTopologico(plugins, ofrecidas) };
}

/** Las claves del catálogo (para estrechar las de un objeto de proveedores sin casts). */
const EMPTY: Record<Capability, true> = { sesion: true, permisos: true, contexto: true, identidad: true, almacen: true, notificar: true, auditoria: true };
