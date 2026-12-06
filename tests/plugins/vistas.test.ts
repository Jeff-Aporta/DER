/**
 * El plugin de vistas (`sis-vistas`): plantillas por CDN fijadas a SHA y servidas como HTML en `GET /views/<nombre>`.
 *
 * - `renderTemplate` sustituye `{{var}}` en texto y atributos, escapa (sin inyección) y falla con un error tipado.
 * - `cargarTemplate` fija la ref de jsdelivr al SHA y guarda en caché (la segunda carga no usa la red).
 * - La ruta aplica el acceso de la vista: pública (200), protegida sin sesión (401 / 302 a `cfg.login`), con sesión y
 *   la política de la app (403 / 200). Una variable faltante es un 500 con su nombre.
 */
import { assert, assertEquals, assertStringIncludes, assertThrows } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { cargarTemplate, esVariableFaltante, limpiarCacheTemplates, renderTemplate, resolverUrlTemplate, vistasServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/server.ts";
import type { VistaDef } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/schemas.ts";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const URL_PANEL = "https://cdn.jsdelivr.net/gh/org/vistas@main/views/panel.template.html";
const PLANTILLA = `<!DOCTYPE html><title>{{titulo}}</title><iswc-panel app-id="{{app_id}}">{{ titulo }}</iswc-panel>`;

/** Un `fetch` de mentira que cuenta las llamadas y sirve la plantilla. */
function fetchFalso(cuerpo = PLANTILLA): { fetch: (url: string) => Promise<Response>; urls: string[] } {
  const urls: string[] = [];
  const traer = (url: string): Promise<Response> => {
    urls.push(url);
    return Promise.resolve(new Response(cuerpo, { status: 200 }));
  };
  return { fetch: traer, urls };
}

Deno.test("renderTemplate: sustituye en texto y en atributos (con espacios en la llave)", () => {
  const html = renderTemplate(PLANTILLA, { titulo: "Panel", app_id: 7 });
  assertEquals(html, `<!DOCTYPE html><title>Panel</title><iswc-panel app-id="7">Panel</iswc-panel>`);
});

Deno.test("renderTemplate: escapa los valores (sin inyección de etiquetas ni salida del atributo)", () => {
  const html = renderTemplate(PLANTILLA, { titulo: `<script>alert(1)</script>`, app_id: `" onload="x` });
  assert(!html.includes("<script>"), "no se inyecta la etiqueta");
  assertStringIncludes(html, "&lt;script&gt;alert(1)&lt;/script&gt;");
  assertStringIncludes(html, `app-id="&quot; onload=&quot;x"`);
});

Deno.test("renderTemplate: una variable faltante es un error tipado con su nombre", () => {
  const e = assertThrows(() => renderTemplate(PLANTILLA, { titulo: "x" }));
  assert(esVariableFaltante(e), "es VariableFaltanteError");
  assertEquals(e.variable, "app_id");
  assertEquals(e.variables, ["app_id"]);
});

Deno.test("cargarTemplate: fija la ref de jsdelivr al SHA y guarda en caché", async () => {
  limpiarCacheTemplates();
  assertEquals(resolverUrlTemplate({ url: URL_PANEL, sha: SHA }), `https://cdn.jsdelivr.net/gh/org/vistas@${SHA}/views/panel.template.html`);
  assertEquals(resolverUrlTemplate({ url: "https://cdn.jsdelivr.net/gh/org/vistas/views/a.html", sha: SHA }), `https://cdn.jsdelivr.net/gh/org/vistas@${SHA}/views/a.html`);
  assertEquals(resolverUrlTemplate({ url: "https://x.test/{sha}/a.html", sha: SHA }), `https://x.test/${SHA}/a.html`);
  const falso = fetchFalso();
  const a = await cargarTemplate({ url: URL_PANEL, sha: SHA, fetch: falso.fetch });
  const b = await cargarTemplate({ url: URL_PANEL, sha: SHA, fetch: falso.fetch });
  assertEquals(a, b);
  assertEquals(falso.urls.length, 1, "la segunda carga sale de la caché");
  await cargarTemplate({ url: URL_PANEL, sha: SHA, fetch: falso.fetch, cache: false });
  assertEquals(falso.urls.length, 2, "sin caché vuelve a la red");
  limpiarCacheTemplates();
});

Deno.test("cargarTemplate: un status no 2xx falla", async () => {
  const traer = (): Promise<Response> => Promise.resolve(new Response("no", { status: 404 }));
  let fallo = "";
  try {
    await cargarTemplate({ url: "https://x.test/no.html", fetch: traer, cache: false });
  } catch (e) {
    fallo = e instanceof Error ? e.message : String(e);
  }
  assertStringIncludes(fallo, "HTTP 404");
});

/** Arma un router con el plugin de vistas y una puerta `extract` de prueba (cabecera `x-usuario`). */
function montar(vistas: VistaDef[], cfg: Record<string, string> = {}) {
  limpiarCacheTemplates();
  registry.secure(null);
  const db = sqliteDatabase();
  const falso = fetchFalso();
  const plugin = createServer(vistasServer, { db, cfg, services: { vistas, fetch: falso.fetch } });
  const router = createRouter([], { basePath: "/api", plugins: [plugin] });
  registry.secure({
    extract: (req: Request): SessionInfo | null => {
      const id = req.headers.get("x-usuario");
      return id ? { id } : null;
    },
  });
  const pedir = (ruta: string, usuario?: string): Promise<Response> => router.fetch(new Request(`http://t/${ruta}`, { headers: usuario ? { "x-usuario": usuario } : {} }));
  const cerrar = async (): Promise<void> => {
    registry.secure(null);
    await db.destroy();
  };
  return { plugin, pedir, falso, cerrar };
}

const VARS = (): Record<string, string> => ({ titulo: "Panel", app_id: "7" });

Deno.test("GET /views: pública 200 con el HTML renderizado; inexistente 404", async () => {
  const { pedir, cerrar } = montar([{ nombre: "doc", template: { url: URL_PANEL, sha: SHA }, acceso: "publico", vars: VARS }]);
  try {
    const r = await pedir("views/doc");
    assertEquals(r.status, 200);
    assertStringIncludes(r.headers.get("content-type") ?? "", "text/html");
    assertStringIncludes(await r.text(), `app-id="7"`);
    const no = await pedir("views/nada");
    assertEquals(no.status, 404);
    await no.body?.cancel();
  } finally {
    await cerrar();
  }
});

Deno.test("GET /views: protegida → 401 sin sesión (login genérico), 403 sin permiso, 200 con la política de la app", async () => {
  const politica = (s: SessionInfo, app: string | null): boolean => s.id === "ana" && app === "7";
  const vars = (ctx: { sesion: SessionInfo | null; app: string | null }): Record<string, string> => ({ titulo: `Hola ${ctx.sesion?.id ?? ""}`, app_id: ctx.app ?? "" });
  const { pedir, cerrar } = montar([{ nombre: "panel", template: { url: URL_PANEL, sha: SHA }, acceso: "protegido", vars, politica }]);
  try {
    const sin = await pedir("views/panel?app=7");
    assertEquals(sin.status, 401);
    assertStringIncludes(await sin.text(), "Iniciar sesión");
    const otro = await pedir("views/panel?app=7", "beto");
    assertEquals(otro.status, 403);
    await otro.body?.cancel();
    const otraApp = await pedir("views/panel?app=8", "ana");
    assertEquals(otraApp.status, 403);
    await otraApp.body?.cancel();
    const ok = await pedir("views/panel?app=7", "ana");
    assertEquals(ok.status, 200);
    assertStringIncludes(await ok.text(), "Hola ana");
  } finally {
    await cerrar();
  }
});

Deno.test("GET /views: protegida sin sesión redirige a cfg.login con `volver`", async () => {
  const { pedir, cerrar } = montar([{ nombre: "panel", template: { url: URL_PANEL }, acceso: "protegido", vars: VARS }], { login: "/entrar" });
  try {
    const r = await pedir("views/panel?app=7");
    assertEquals(r.status, 302);
    assertEquals(r.headers.get("location"), "http://t/entrar?volver=%2Fviews%2Fpanel%3Fapp%3D7");
  } finally {
    await cerrar();
  }
});

Deno.test("GET /views: una variable faltante es 500 con su nombre; la plantilla se cachea entre requests", async () => {
  const { pedir, plugin, falso, cerrar } = montar([{ nombre: "rota", template: { url: URL_PANEL, sha: SHA }, acceso: "publico", vars: () => ({ titulo: "x" }) }]);
  try {
    const r = await pedir("views/rota");
    assertEquals(r.status, 500);
    assertStringIncludes(await r.text(), "app_id");
    plugin["registrar"]({ nombre: "bien", template: { url: URL_PANEL, sha: SHA }, acceso: "publico", vars: VARS });
    const ok = await pedir("views/bien");
    assertEquals(ok.status, 200);
    await ok.body?.cancel();
    assertEquals(falso.urls.length, 1, "una sola descarga de la plantilla");
    assertEquals(plugin["vistas"](), ["rota", "bien"]);
  } finally {
    await cerrar();
  }
});
