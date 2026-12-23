/** Utilidades de los tests: acceso tipado a listas y arranque de un API con los plugins de seguridad. */
import { assertEquals } from "@std/assert";
import type { DatabaseSync } from "node:sqlite";
import type { D1Like, D1StatementLike } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { Database, Router, ServerController, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import type { IdentityConfig, LoginResult } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import type { PermisosConfig } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import { permisosServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";
import { ACCIONES_SEMILLA, ROLES_SEMILLA } from "@Jeff-Aporta/DER/tests/_semilla.ts";

/** Elemento `i` de un arreglo, o falla el test si no existe (tipado sin `undefined`). */
export function at<T>(list: readonly T[], i: number): T {
  const v = list[i];
  if (v === undefined) throw new Error(`Se esperaba un elemento en la posición ${i} (hay ${list.length})`);
  return v;
}

export const SECRET = "una-secret-key-de-pruebas-con-mas-de-32-caracteres";
export const ADMIN = { usuario: "admin", password: "admin-12345" };

/** Config de identidad rápida para pruebas (10k iteraciones, admin). */
export function identityCfg(extra: Partial<IdentityConfig> = {}): IdentityConfig {
  return { secret: SECRET, iterations: 10_000, admin: ADMIN, ...extra };
}

/**
 * API de prueba con los plugins JSON: `identity` (si `cfg.identity`) y `permisos` (si `cfg.permisos`). Las puertas
 * del registro global se limpian antes (son un singleton compartido por todos los tests): `cerrar()` las limpia de nuevo.
 */
export async function apiConPlugins(db: Database, controllers: ServerController<any>[], cfg: { identity?: IdentityConfig; permisos?: PermisosConfig; env?: Record<string, string> | undefined }, basePath = "/api") {
  registry.secure(null);
  const plugins: ServerPlugin[] = [];
  const auth = cfg.identity ? createServer(identityServer, { db, cfg: cfg.identity, env: cfg.env }) : null;
  // el catalogo y los roles los declara el consumidor: las pruebas siembran su fixture (tests/_semilla.ts)
  const permisos = cfg.permisos ? createServer(permisosServer, { db, cfg: { acciones: ACCIONES_SEMILLA, roles: ROLES_SEMILLA, ...cfg.permisos }, env: cfg.env }) : null;
  if (auth) plugins.push(auth);
  if (permisos) plugins.push(permisos);
  const router = createRouter(controllers, { basePath, plugins });
  await router.seed();
  const cerrar = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { db, router, auth: auth as ServerPlugin, permisos: permisos as ServerPlugin, plugins, cerrar };
}

/** Llamada JSON al router (token Bearer opcional, cabeceras extra). */
export async function call(router: Router, method: string, path: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}, base = "http://t/api/") {
  const headers: Record<string, string> = { ...opts.headers };
  if (opts.token) headers["authorization"] = `Bearer ${opts.token}`;
  const res = await router.fetch(new Request(`${base}${path}`, { method, headers, ...(opts.body === undefined ? {} : { body: JSON.stringify(opts.body) }) }));
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : undefined };
}

/** Token de un login correcto (falla el test si no lo es). */
export async function login(router: Router, usuario: string, password: string, headers?: Record<string, string>): Promise<string> {
  const r = await call(router, "POST", "usuarios/login", { body: { usuario, password }, headers: headers ?? {} });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  return (r.data as LoginResult).token;
}

/** D1 de mentira sobre `node:sqlite`: misma superficie que el binding y, como D1, rechaza más de 100 parámetros por sentencia y BEGIN. */
export function d1Simulado(db: DatabaseSync, log: string[] = []): D1Like {
  return {
    prepare(sql: string): D1StatementLike {
      let params: unknown[] = [];
      const st: D1StatementLike = {
        bind(...values: unknown[]) {
          params = values;
          return st;
        },
        all() {
          log.push(sql);
          if (params.length > 100) return Promise.reject(new Error(`D1_ERROR: too many SQL variables (${params.length})`));
          if (/^\s*(begin|commit|rollback)\b/i.test(sql)) return Promise.reject(new Error("D1_ERROR: transacciones no soportadas"));
          const prep = db.prepare(sql);
          if (prep.columns().length > 0) return Promise.resolve({ results: prep.all(...(params as never[])) as Record<string, unknown>[], meta: { changes: 0, last_row_id: null } });
          const r = prep.run(...(params as never[]));
          return Promise.resolve({ results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } });
        },
      };
      return st;
    },
  };
}

/**
 * El servicio de OTP simulado: el MISMO contrato que el canal real (el que manda el código por WhatsApp).
 * `POST /otp` emite el código y lo manda; `POST /otp/verificar` lo valida. `expirar` simula que el código venció.
 */
export async function serviceOtp(codigo = "123456"): Promise<{ url: string; peticiones: { ruta: string; cuerpo: Record<string, unknown> }[]; expirar: (telefono: string) => void; apagar: () => Promise<void> }> {
  const peticiones: { ruta: string; cuerpo: Record<string, unknown> }[] = [];
  const vivos = new Map<string, string>();
  let notificar: (puerto: number) => void = () => {};
  const listo = new Promise<number>((resuelve) => (notificar = resuelve));
  const server = Deno.serve({ hostname: "127.0.0.1", port: 0, onListen: ({ port }) => notificar(port) }, async (req) => {
    const ruta = new URL(req.url).pathname;
    const texto = await req.text();
    let cuerpo: Record<string, unknown> = {};
    try {
      cuerpo = texto ? (JSON.parse(texto) as Record<string, unknown>) : {};
    } catch {
      cuerpo = {};
    }
    peticiones.push({ ruta, cuerpo });
    if (ruta === "/otp") {
      vivos.set(String(cuerpo["para"] ?? ""), codigo);
      return Response.json({ ok: true, expira_en: "10 minutos" });
    }
    if (ruta === "/otp/verificar") {
      const para = String(cuerpo["para"] ?? "");
      const dado = String(cuerpo["codigo"] ?? "");
      const vivo = vivos.get(para);
      if (!vivo) return Response.json({ ok: false, motivo: "el codigo expiro" });
      if (vivo !== dado) return Response.json({ ok: false, motivo: "el codigo no es correcto" });
      vivos.delete(para);
      return Response.json({ ok: true });
    }
    return Response.json({ error: "ruta desconocida" }, { status: 404 });
  });
  const puerto = await listo;
  return { url: `http://127.0.0.1:${puerto}`, peticiones, expirar: (telefono: string) => { vivos.delete(telefono); }, apagar: () => server.shutdown() };
}
