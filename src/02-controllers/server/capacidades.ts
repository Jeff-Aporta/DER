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
import type { Ambito, AuthDecision, Capacidad, ContextoPermiso, EntradaContexto, ProveedorContexto, ProveedorPermisos, Proveedores, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { CapacidadesResueltas, FuenteAmbito, FuentesAmbito, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";

/** Permisos compuestos: decide el primero que opine (no `null`); si ninguno opina, `null`. */
export function componerPermisos(...proveedores: ProveedorPermisos[]): ProveedorPermisos {
  return {
    async decidir(sesion: SessionInfo, accion: string, ctx: ContextoPermiso): Promise<AuthDecision | null> {
      for (const p of proveedores) {
        const d = await p.decidir(sesion, accion, ctx);
        if (d !== null) return d;
      }
      return null;
    },
  };
}

/** Fake de `permisos`: todo permitido (pruebas). */
export function permitirTodo(): ProveedorPermisos {
  return { decidir: (): AuthDecision => ({ allowed: true }) };
}

/** Fake de `permisos`: todo denegado (pruebas). */
export function denegarTodo(): ProveedorPermisos {
  return { decidir: (_s: SessionInfo, accion: string): AuthDecision => ({ allowed: false, reason: `Denegado (denegarTodo): ${accion}` }) };
}

/** Los parámetros de un path real según su patrón (`apps/{iapp}/x` contra `/api/apps/7/x`, alineado por el final). */
function parametrosDe(patron: string, camino: string): Record<string, string> {
  const p = patron.split("/").filter(Boolean);
  const c = camino.split("/").filter(Boolean).slice(-p.length);
  const out: Record<string, string> = {};
  p.forEach((seg, i) => {
    const m = /^\{(\w+)\}$/.exec(seg);
    const valor = c[i];
    if (m && m[1] && valor !== undefined) out[m[1]] = decodeURIComponent(valor);
  });
  return out;
}

/** El valor de una fuente del ámbito en la petición (`null` si no viene). */
function valorDe(fuente: FuenteAmbito | undefined, entrada: EntradaContexto): string | null {
  if (!fuente) return null;
  if ("query" in fuente) return new URL(entrada.request.url).searchParams.get(fuente.query);
  if ("cabecera" in fuente) return entrada.request.headers.get(fuente.cabecera);
  if ("param" in fuente) return parametrosDe(entrada.patron, new URL(entrada.request.url).pathname)[fuente.param] ?? null;
  const claim = entrada.sesion?.[fuente.sesion] ?? entrada.sesion?.claims?.[fuente.sesion];
  return typeof claim === "string" ? claim : null;
}

/** Proveedor de `contexto` declarativo: la app y la empresa salen de la query, el path, una cabecera o la sesión. */
export function contextoDesdePeticion(fuentes: FuentesAmbito): ProveedorContexto {
  return {
    ambito(entrada: EntradaContexto): Ambito {
      return { app: valorDe(fuentes.app, entrada), empresa: valorDe(fuentes.empresa, entrada) };
    },
  };
}

/** El orden topológico de los plugins: quien ofrece una capacidad va antes que quien la requiere o la usa. */
function ordenTopologico(plugins: ServerPlugin[], ofrecidas: Map<ServerPlugin, Set<Capacidad>>): ServerPlugin[] {
  const out: ServerPlugin[] = [];
  const estado = new Map<ServerPlugin, "visitando" | "hecho">();
  const visitar = (p: ServerPlugin): void => {
    const e = estado.get(p);
    if (e === "hecho") return;
    if (e === "visitando") throw new Error(`Capacidades: ciclo entre plugins al ordenar (pasa por «${p.name}»)`);
    estado.set(p, "visitando");
    for (const cap of [...(p.def.requiere ?? []), ...(p.def.usa ?? [])]) {
      for (const otro of plugins) if (otro !== p && ofrecidas.get(otro)?.has(cap)) visitar(otro);
    }
    estado.set(p, "hecho");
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
export function resolverCapacidades(plugins: ServerPlugin[], propias: Partial<Proveedores>, registroSeguro: boolean): CapacidadesResueltas {
  const ofrecidas = new Map<ServerPlugin, Set<Capacidad>>();
  const proveedores: Partial<Proveedores> = {};
  const permisos: ProveedorPermisos[] = propias.permisos ? [propias.permisos] : [];
  for (const p of plugins) {
    const dados: Partial<Proveedores> = p.def.ofrece ? p.def.ofrece.call(p) : {};
    ofrecidas.set(p, new Set(Object.keys(dados).filter((k): k is Capacidad => k in VACIO)));
    if (dados.permisos) permisos.push(dados.permisos);
    if (dados.sesion && !proveedores.sesion) proveedores.sesion = dados.sesion;
    if (dados.contexto && !proveedores.contexto) proveedores.contexto = dados.contexto;
    if (dados.identidad && !proveedores.identidad) proveedores.identidad = dados.identidad;
    if (dados.almacen && !proveedores.almacen) proveedores.almacen = dados.almacen;
    if (dados.notificar && !proveedores.notificar) proveedores.notificar = dados.notificar;
    if (dados.auditoria && !proveedores.auditoria) proveedores.auditoria = dados.auditoria;
  }
  Object.assign(proveedores, { ...propias, ...(permisos.length ? { permisos: componerPermisos(...permisos) } : {}) });
  for (const p of plugins) {
    for (const cap of p.def.requiere ?? []) {
      const implicita = registroSeguro && (cap === "sesion" || cap === "permisos");
      if (!proveedores[cap] && !implicita) throw new Error(`Capacidades: el plugin «${p.name}» requiere «${cap}» y ningún plugin ni el consumidor la ofrece`);
    }
  }
  return { proveedores, orden: ordenTopologico(plugins, ofrecidas) };
}

/** Las claves del catálogo (para estrechar las de un objeto de proveedores sin casts). */
const VACIO: Record<Capacidad, true> = { sesion: true, permisos: true, contexto: true, identidad: true, almacen: true, notificar: true, auditoria: true };
