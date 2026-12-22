/**
 * El plugin `plugins`: la IDENTIDAD de las apps y los PERMISOS entre ellas.
 *
 * - Un plugin PRIVADO exige el token de una APP (un JWT HS256 con `tipo: "app"`): sin token, 401.
 * - El token de un USUARIO (un JWT normal) no es el de una app: se rechaza con 401.
 * - Una app sin permiso (cerrado por defecto: lo que no está en `cfg.apps`, no se puede) recibe 403.
 * - Y lo que se carga queda AUDITADO (quién pidió qué), si el consumidor ofrece la auditoría.
 */
import { assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { signJwtHs256 } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { hashDe, pluginsServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-plugins/index.ts";
import { SECRET, call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** El contenido del plugin privado de prueba. */
const CONTENIDO = '{"nombre":"wompi-privado"}';

/** API con el plugin `plugins`: sólo la app «app-a» puede cargar el plugin «wompi». */
async function montarRegistro(conAuditoria = false) {
  registry.secure(null);
  const db = sqliteDatabase();
  const eventos: { accion: string; actor: string | null; detalle?: Record<string, unknown> }[] = [];
  const servicios: Record<string, unknown> = conAuditoria
    ? { auditoria: { registrar: (evento: { accion: string; actor: string | null; detalle?: Record<string, unknown> }) => { eventos.push(evento); return Promise.resolve(); } } }
    : {};
  const plugins = createServer(pluginsServer, {
    db,
    cfg: { secreto: SECRET, apps: { "app-a": ["wompi"] } },
    services: servicios,
  });
  const router = createRouter([], { basePath: "/api", plugins: [plugins] });
  await router.seed();
  return { db, router, eventos, cerrar: async () => { registry.secure(null); await db.destroy(); } };
}

/** El token de una app (el que el consumidor firma con su propio secreto). */
async function tokenDeApp(app: string, permisos: string[] = []): Promise<string> {
  return await signJwtHs256({ sub: app, tipo: "app", app, permisos }, SECRET, { expiresIn: 3600 });
}

/** El token de un usuario humano (NO es el de una app). */
async function tokenDeUsuario(usuario: string): Promise<string> {
  return await signJwtHs256({ sub: usuario }, SECRET, { expiresIn: 3600 });
}

/** El manifiesto de un plugin privado. */
function manifiestoPrivado(hash: string, apps: string[] = []) {
  return { nombre: "wompi", origen: "privado" as const, api: "https://app-a.com/api/plugins/wompi", hash, apps, contenido: CONTENIDO };
}

Deno.test("plugins: un plugin privado se carga con el token de la app", async () => {
  const { router, cerrar } = await montarRegistro();
  try {
    const hash = await hashDe(CONTENIDO);
    const token = await tokenDeApp("app-a", ["wompi"]);
    const carga = await call(router, "POST", "plugins/cargar", {
      body: manifiestoPrivado(hash),
      headers: { authorization: `Bearer ${token}` },
    });
    assertEquals(carga.status, 200, JSON.stringify(carga.data));
    assertEquals((carga.data as { app: string }).app, "app-a", "la carga dice qué app la pidió");
    assertEquals((carga.data as { protegido: boolean }).protegido, true, "lo privado está protegido");
  } finally {
    await cerrar();
  }
});

Deno.test("plugins: sin token, un plugin privado no se carga (401)", async () => {
  const { router, cerrar } = await montarRegistro();
  try {
    const hash = await hashDe(CONTENIDO);
    const carga = await call(router, "POST", "plugins/cargar", { body: manifiestoPrivado(hash) });
    assertEquals(carga.status, 401, "un plugin privado exige el token de la app");
    const lista = await call(router, "GET", "plugins/listar");
    assertEquals((lista.data as unknown[]).length, 0, "no queda registrado");
  } finally {
    await cerrar();
  }
});

Deno.test("plugins: el token de un usuario humano no abre un plugin privado (401)", async () => {
  const { router, cerrar } = await montarRegistro();
  try {
    const hash = await hashDe(CONTENIDO);
    const token = await tokenDeUsuario("ana");
    const carga = await call(router, "POST", "plugins/cargar", {
      body: manifiestoPrivado(hash),
      headers: { authorization: `Bearer ${token}` },
    });
    assertEquals(carga.status, 401, "un usuario no es una app");
  } finally {
    await cerrar();
  }
});

Deno.test("plugins: una app sin permiso recibe 403 (cerrado por defecto)", async () => {
  const { router, cerrar } = await montarRegistro();
  try {
    const hash = await hashDe(CONTENIDO);
    const token = await tokenDeApp("app-b", ["wompi"]);
    const carga = await call(router, "POST", "plugins/cargar", {
      body: manifiestoPrivado(hash),
      headers: { authorization: `Bearer ${token}` },
    });
    assertEquals(carga.status, 403, "la app-b no puede cargar el plugin de la app-a");
  } finally {
    await cerrar();
  }
});

Deno.test("plugins: el manifiesto que no concede el plugin a la app recibe 403", async () => {
  const { router, cerrar } = await montarRegistro();
  try {
    const hash = await hashDe(CONTENIDO);
    const token = await tokenDeApp("app-a", ["wompi"]);
    const carga = await call(router, "POST", "plugins/cargar", {
      body: manifiestoPrivado(hash, ["app-c"]),
      headers: { authorization: `Bearer ${token}` },
    });
    assertEquals(carga.status, 403, "el manifiesto no se concede a la app-a");
  } finally {
    await cerrar();
  }
});

Deno.test("plugins: la carga queda auditada (quién pidió qué)", async () => {
  const { router, eventos, cerrar } = await montarRegistro(true);
  try {
    const hash = await hashDe(CONTENIDO);
    const token = await tokenDeApp("app-a", ["wompi"]);
    await call(router, "POST", "plugins/cargar", {
      body: manifiestoPrivado(hash),
      headers: { authorization: `Bearer ${token}` },
    });
    assertEquals(eventos.length, 1, "la carga se audita una vez");
    assertEquals(eventos[0]?.accion, "plugins.cargar");
    assertEquals(eventos[0]?.actor, "app-a", "la auditoría dice qué app lo pidió");
    assertEquals(eventos[0]?.detalle?.["plugin"], "wompi");
  } finally {
    await cerrar();
  }
});
