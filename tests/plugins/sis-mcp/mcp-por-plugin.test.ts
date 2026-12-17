/**
 * El MCP de CADA plugin de DER, probado: `tools/list` lo lista y una llamada lo ejecuta.
 *
 * - Se montan TODOS los plugins de DER (con su configuracion minima), el plugin de identidad (para tener sesion) y
 *   el plugin MCP; se pide `tools/list` y se llama a una herramienta de cada plugin: el MCP responde (no es un error
 *   de autorizacion ni de protocolo).
 * - La sesion es la del admin que siembra el plugin de identidad (el mismo camino que un bot con credencial).
 */
import { assert, assertEquals } from "@std/assert";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/index.ts";
import { mcpServer } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-mcp/index.ts";

/** Un plugin de DER: su carpeta, el export de su `server.ts`, su configuracion minima y la herramienta que se llama. */
type Caso = { dir: string; export: string; cfg?: Record<string, unknown>; herramienta: string; herramientaNueva?: string; args?: Record<string, unknown>; montar?: boolean; cabeceras?: Record<string, string> };

const CASOS: Caso[] = [
  { dir: "01-system/sis-apps", export: "appsServer", herramienta: "apps_listarApps" },
  { dir: "01-system/sis-triggers", export: "disparadoresServer", herramienta: "disparadores_ejecutarDisparadores" },
  { dir: "01-system/sis-errors", export: "erroresServer", cfg: { secret: "secreto-de-prueba" }, herramienta: "errores_listar" },
  { dir: "01-system/sis-views", export: "vistasServer", herramienta: "vistas_vista", args: { nombre: "panel" } },
  { dir: "01-system/sis-voice", export: "vozServer", cfg: { porDefecto: { motor: "prueba", voz: "suave" } }, herramienta: "voz_config", args: { iapp: "prueba" } },
  { dir: "02-identity/id-identity", export: "identityServer", herramienta: "usuarios_listar", montar: false },
  { dir: "02-identity/id-permissions", export: "permisosServer", cfg: { roles: [{ clave: "admin", nombre: "Administrador", descripcion: "Rol de prueba", etiqueta: "admin", nivel: 100, permisos: "*" }], admins: ["admin"], rolAdmin: "admin" }, herramienta: "permisos_mios" },
  { dir: "02-identity/id-roles", export: "rolesServer", herramienta: "roles_mios" },
  { dir: "03-communication/com-attention", export: "atencionServer", herramienta: "atencion_capacidades" },
  { dir: "03-communication/com-ratings", export: "calificacionesServer", herramienta: "calificaciones_listar" },
  { dir: "03-communication/com-messages", export: "mensajesServer", herramienta: "mensajes_listar" },
  { dir: "03-communication/com-notifications", export: "notificacionesServer", herramienta: "notificaciones_avisos" },
  { dir: "03-communication/com-reactions", export: "reaccionesServer", herramienta: "reacciones_listar" },
  { dir: "04-data/dat-files", export: "archivosServer", cfg: { secret: "secreto-de-prueba" }, herramienta: "archivos_s_listar" },
  { dir: "04-data/dat-cdn", export: "cdnServer", herramienta: "cdn_archivo", args: { prefijo: "docs", ruta: "a.txt" } },
  { dir: "04-data/dat-cuturl", export: "cuturlServer", herramienta: "cuturl_listar" },
  { dir: "04-data/dat-embeddings", export: "embeddingsServer", cfg: { modelos: { bge: { id: "prueba", dims: 8, proveedor: "prueba" } } }, herramienta: "embeddings_reglas" },
  { dir: "04-data/dat-rag", export: "ragServer", herramienta: "rag_listar" },
  { dir: "05-operations-and-payments/ops-penalizaciones", export: "penalizacionesServer", herramienta: "penalizaciones_listar" },
  { dir: "05-operations-and-payments/ops-tks", export: "tksServer", herramienta: "tks_s_listar" },
  { dir: "05-operations-and-payments/pag-payments", export: "pagosServer", herramienta: "pagos_listarPagos", herramientaNueva: "pagos_listPayments", cabeceras: { "x-app": "prueba" } },
];

/** El secreto del admin de la prueba (el identity exige 32 caracteres). */
const SECRETO = "secreto-de-prueba-de-32-caracteres-minimo";
/** El admin que siembra el plugin de identidad (para tener sesion en las llamadas). */
const ADMIN = { usuario: "admin", password: "admin12345" };

/** La respuesta JSON-RPC del servidor MCP. */
type Respuesta = { result?: { tools?: { name: string }[]; content?: { type: string; text: string }[]; isError?: boolean }; error?: { message: string } };

/** Una peticion JSON-RPC al endpoint MCP (con el token de la sesion). */
async function jsonRpc(router: { fetch(req: Request): Promise<Response> }, metodo: string, params?: Record<string, unknown>, token = "", cabeceras: Record<string, string> = {}): Promise<Respuesta> {
  const res = await router.fetch(new Request("http://t/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...cabeceras },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, ...(params ? { params } : {}) }),
  }));
  return await res.json() as Respuesta;
}

/** El token del admin (la sesion con la que se llaman las herramientas protegidas). */
async function tokenDe(router: { fetch(req: Request): Promise<Response> }): Promise<string> {
  const res = await router.fetch(new Request("http://t/api/usuarios/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(ADMIN),
  }));
  assertEquals(res.status, 200, "el admin de la prueba no puede iniciar sesion");
  const cuerpo = await res.json() as { token: string };
  return cuerpo.token;
}

Deno.test("mcp por plugin: cada plugin lista sus herramientas y ejecuta una", async () => {
  const db = sqliteDatabase();
  try {
    const plugins = [];
    for (const caso of CASOS) {
      if (caso.montar === false) continue;
      const mod = await import(`@Jeff-Aporta/DER/src/03-plugins/${caso.dir}/server.ts`) as Record<string, unknown>;
      const def = mod[caso.export] as never;
      assert(def, `${caso.dir}: no exporta ${caso.export}`);
      plugins.push(createServer(def, { db, cfg: caso.cfg ?? {} }));
    }
    const auth = createServer(identityServer, { db, cfg: { secret: SECRETO, admin: ADMIN } });
    const mcp = createServer(mcpServer, { db, cfg: { requiereSesion: false } });
    const router = createRouter([], { basePath: "/api", plugins: [auth, ...plugins, mcp] });
    await router.seed();
    const token = await tokenDe(router);

    const listado = await jsonRpc(router, "tools/list", undefined, token);
    const herramientas = listado.result?.tools ?? [];
    assert(herramientas.length > 0, `no lista herramientas: ${JSON.stringify(listado).slice(0, 300)}`);

    for (const caso of CASOS) {
      assert(
        herramientas.some((h) => h.name === caso.herramienta),
        `${caso.dir}: no lista «${caso.herramienta}»`,
      );
      // La migración de idioma: el procedimiento nuevo se publica con su nombre nuevo y el viejo sigue (doble lectura).
      if (caso.herramientaNueva !== undefined) {
        assert(
          herramientas.some((h) => h.name === caso.herramientaNueva),
          `${caso.dir}: no lista «${caso.herramientaNueva}»`,
        );
      }
      const llamada = await jsonRpc(router, "tools/call", { name: caso.herramienta, arguments: caso.args ?? {} }, token, caso.cabeceras ?? {});
      assert(!llamada.error, `${caso.dir}: la llamada fallo: ${llamada.error?.message ?? ""}`);
      const contenido = llamada.result?.content ?? [];
      assert(contenido.length > 0, `${caso.dir}: la llamada no devolvio contenido`);
      assertEquals(llamada.result?.isError ?? false, false, `${caso.dir}: la llamada dio error: ${contenido[0]?.text ?? ""}`);
    }
  } finally {
    await db.destroy();
  }
});
