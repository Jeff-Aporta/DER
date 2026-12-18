/** Utilidades de los tests: acceso tipado a listas y arranque de un API con los plugins de seguridad. */
import { assertEquals } from "@std/assert";
import type { DatabaseSync } from "node:sqlite";
import type { D1Like, D1StatementLike } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { Database, Router, ServerController, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import type { IdentityConfig, LoginResult } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/index.ts";
import type { PermissionsConfig } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-permissions/index.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/index.ts";
import { permissionsServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-permissions/index.ts";
import { ACTIONS_SEMILLA, ROLES_SEMILLA } from "@Jeff-Aporta/DER/tests/_seed.ts";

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
export async function apiConPlugins(db: Database, controllers: ServerController<any>[], cfg: { identity?: IdentityConfig; permisos?: PermissionsConfig; env?: Record<string, string> | undefined }, basePath = "/api") {
  registry.secure(null);
  const plugins: ServerPlugin[] = [];
  const auth = cfg.identity ? createServer(identityServer, { db, cfg: cfg.identity, env: cfg.env }) : null;
  // el catalogo y los roles los declara el consumidor: las pruebas siembran su fixture (tests/_seed.ts)
  const permissions = cfg.permisos ? createServer(permissionsServer, { db, cfg: { acciones: ACTIONS_SEMILLA, roles: ROLES_SEMILLA, ...cfg.permisos }, env: cfg.env }) : null;
  if (auth) plugins.push(auth);
  if (permissions) plugins.push(permissions);
  const router = createRouter(controllers, { basePath, plugins });
  await router.seed();
  const close = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { db, router, auth: auth as ServerPlugin, permisos: permissions as ServerPlugin, plugins, cerrar: close };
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
