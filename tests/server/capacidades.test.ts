/**
 * Capacidades declarativas: requiere/usa/ofrece en el PluginDef, validación al arrancar, permisos compuestos, ámbito
 * desde la petición (capacidad contexto), fakes estándar, orden topológico del seed y acciones declaradas.
 *
 * Caso real (admin-agentes): la ruta exige «rol global root O admn_main en la app que llega por ?app=». Se declara
 * `security: { action: "agentes.admin" }`; id-roles ofrece `permisos` con `politicas` y `contextoDesdePeticion` saca
 * la app de la query. Sin código de seguridad en el handler.
 */
import { assert, assertEquals, assertThrows } from "@std/assert";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { contextoDesdePeticion, createRouter, createServer, denegarTodo, permitirTodo } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import type { ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { rolesServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/server.ts";

/** Sesión por cabecera `x-usuario` (proveedor de la capacidad `sesion` de las pruebas). */
const sesionPorCabecera = { sesion: (req: Request): SessionInfo | null => {
  const id = req.headers.get("x-usuario");
  return id ? { id } : null;
} };

/** El plugin de la vista admin-agentes: una ruta con `{ action }`, nada de seguridad en el handler. */
const agentesDef: ServerPluginDef = {
  name: "agentes",
  requiere: ["sesion", "permisos", "contexto"],
  irregularPaths: {
    admin: { method: "GET", path: "agentes/admin", security: { action: "agentes.admin" }, handler: () => ({ ok: true }) },
  },
};

Deno.test("capacidades: admin-agentes = rol global root O admn_main en la app de ?app= (id-roles como proveedor de permisos)", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  const roles = createServer(rolesServer, {
    db,
    cfg: {
      catalogo: { globales: ["root"], app: ["admn_main", "usr_cli"] },
      semilla: { globales: [{ iusuario: "raiz", rol: "root" }], apps: [{ iusuario: "ana", iapp: "7", rol: "admn_main" }, { iusuario: "beto", iapp: "7", rol: "usr_cli" }] },
      politicas: { "agentes.admin": { globales: ["root"], app: ["admn_main"] } },
    },
  });
  const agentes = createServer(agentesDef, { db });
  const router = createRouter([], {
    basePath: "/api",
    plugins: [agentes, roles],
    capacidades: { sesion: sesionPorCabecera, contexto: contextoDesdePeticion({ app: { query: "app" } }) },
  });
  try {
    await router.seed();
    const pedir = (usuario: string | null, app: string): Promise<Response> =>
      router.fetch(new Request(`http://t/api/agentes/admin?app=${app}`, { headers: usuario ? { "x-usuario": usuario } : {} }));
    const estado = async (usuario: string | null, app: string): Promise<number> => {
      const r = await pedir(usuario, app);
      await r.body?.cancel();
      return r.status;
    };
    assertEquals(await estado("raiz", "99"), 200, "root global entra en cualquier app");
    assertEquals(await estado("ana", "7"), 200, "admn_main en la app 7 entra en la 7");
    assertEquals(await estado("ana", "8"), 403, "admn_main de la 7 no entra en la 8");
    assertEquals(await estado("beto", "7"), 403, "usr_cli no basta");
    assertEquals(await estado(null, "7"), 401, "sin sesión");
    assert(router.capacidad("permisos") !== null);
    assertEquals(router.capacidad("almacen"), null, "una capacidad que nadie ofrece es null (sin casts)");
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("capacidades: requisito sin proveedor = error al arrancar; las puertas del registro cuentan para sesion/permisos", () => {
  registry.secure(null);
  const db = sqliteDatabase();
  const agentes = createServer(agentesDef, { db });
  assertThrows(() => createRouter([], { plugins: [agentes] }), Error, "requiere «sesion»");
  assertThrows(() => createRouter([], { plugins: [agentes], capacidades: { sesion: sesionPorCabecera, permisos: permitirTodo() } }), Error, "requiere «contexto»");
  const ok = createRouter([], { plugins: [agentes], capacidades: { sesion: sesionPorCabecera, permisos: permitirTodo(), contexto: contextoDesdePeticion({}) } });
  assert(ok.capacidad("contexto"));
  registry.secure({ extract: () => null, permissions: () => ({ allowed: true }) });
  const legado = createServer({ name: "legado", requiere: ["sesion", "permisos"] }, { db });
  assert(createRouter([], { plugins: [legado] }), "con el registro asegurado, sesion y permisos están cubiertos");
  registry.secure(null);
});

Deno.test("capacidades: fakes permitirTodo / denegarTodo y ámbito desde el path", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  const def: ServerPluginDef = {
    name: "fk",
    irregularPaths: {
      ver: {
        method: "GET",
        path: "fk/apps/{iapp}/ver",
        security: { action: "fk.ver" },
        handler: (_i, ctx) => ({ ambito: ctx.state?.["ambito"] }),
      },
    },
  };
  const montar = (permisos: ReturnType<typeof permitirTodo>) =>
    createRouter([], {
      basePath: "/api",
      plugins: [createServer(def, { db })],
      capacidades: { sesion: sesionPorCabecera, permisos, contexto: contextoDesdePeticion({ app: { param: "iapp" }, empresa: { cabecera: "x-empresa" } }) },
    });
  const req = new Request("http://t/api/fk/apps/42/ver", { headers: { "x-usuario": "u", "x-empresa": "acme" } });
  const si = await montar(permitirTodo()).fetch(req.clone());
  assertEquals(si.status, 200);
  assertEquals(await si.json(), { ambito: { app: "42", empresa: "acme" } });
  const no = await montar(denegarTodo()).fetch(req.clone());
  await no.body?.cancel();
  assertEquals(no.status, 403);
  registry.secure(null);
  await db.destroy();
});

Deno.test("capacidades: el seed corre en orden topológico (proveedor antes que quien lo requiere)", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  const orden: string[] = [];
  const usa: ServerPluginDef = { name: "usa", requiere: ["auditoria"], seed: () => {
    orden.push("usa");
  } };
  const da: ServerPluginDef = {
    name: "da",
    ofrece: () => ({ auditoria: { registrar: () => Promise.resolve() } }),
    seed: () => {
      orden.push("da");
    },
  };
  const router = createRouter([], { plugins: [createServer(usa, { db }), createServer(da, { db })] });
  await router.seed();
  assertEquals(orden, ["da", "usa"]);
  await db.destroy();
});
