/**
 * El plugin de vistas (`sis-vistas`): plantillas por CDN fijadas a SHA y servidas como HTML en `GET /views/<nombre>`.
 *
 * - `renderTemplate` sustituye `{{var}}` en texto y atributos, escapa (sin inyección) y falla con un error tipado.
 * - `cargarTemplate` fija la ref de jsdelivr al SHA y guarda en caché (la segunda carga no usa la red).
 * - La ruta aplica el acceso de la vista: pública (200), protegida sin sesión (401 / 302 a `cfg.login`), con sesión y
 *   la política de la app (403 / 200). Una variable faltante es un 500 con su nombre.
 * - El HTML de error y el de login NO están en DER: el consumidor declara sus URL en `cfg.errorHtml` y `cfg.loginHtml`
 *   y el servidor las trae y las sirve. Sin esas URL no hay HTML quemado: la respuesta es mínima y sin HTML.
 */
import { assert, assertEquals, assertStringIncludes, assertThrows } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { cargarTemplate, escaparHtml, esVariableFaltante, limpiarCachePaginas, limpiarCacheTemplates, renderTemplate, resolverUrlTemplate, variablesTemplate, vistasServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/server.ts";
import type { VistaDef } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/schemas.ts";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const URL_PANEL = "https://cdn.jsdelivr.net/gh/org/vistas@main/views/panel.template.html";
const URL_ERROR = "https://cdn.miapp.com/vistas/error.html";
const URL_LOGIN = "https://cdn.miapp.com/vistas/login.html";
const PLANTILLA = `<!DOCTYPE html><title>{{titulo}}</title><iswc-panel app-id="{{app_id}}">{{ titulo }}</iswc-panel>`;
const HTML_ERROR = `<!DOCTYPE html><html lang="es"><body><h1>{{status}}</h1><p>{{mensaje}}</p></body></html>`;
const HTML_LOGIN = `<!DOCTYPE html><html lang="es"><body><h1>Entrar</h1><form data-endpoint="{{endpoint}}"></form></body></html>`;

/** Un `fetch` de mentira que cuenta las llamadas y sirve la plantilla (y las páginas remotas por su URL). */
function fetchFalso(cuerpo = PLANTILLA): { fetch: (url: string) => Promise<Response>; urls: string[] } {
  const urls: string[] = [];
  const traer = (url: string): Promise<Response> => {
    urls.push(url);
    if (url === URL_ERROR) return Promise.resolve(new Response(HTML_ERROR, { status: 200 }));
    if (url === URL_LOGIN) return Promise.resolve(new Response(HTML_LOGIN, { status: 200 }));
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

Deno.test("escaparHtml y variablesTemplate: escapan el texto y listan las variables de la plantilla", () => {
  assertEquals(escaparHtml("<b>&</b>"), "&lt;b&gt;&amp;&lt;/b&gt;");
  assertEquals(variablesTemplate(PLANTILLA), ["titulo", "app_id"]);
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
  limpiarCachePaginas();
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

Deno.test("GET /views: pública 200 con el HTML renderizado; inexistente 404 (sin HTML quemado)", async () => {
  const { pedir, cerrar } = montar([{ nombre: "doc", template: { url: URL_PANEL, sha: SHA }, acceso: "publico", vars: VARS }]);
  try {
    const r = await pedir("views/doc");
    assertEquals(r.status, 200);
    assertStringIncludes(r.headers.get("content-type") ?? "", "text/html");
    assertStringIncludes(await r.text(), `app-id="7"`);
    const no = await pedir("views/nada");
    assertEquals(no.status, 404);
    assert(!String(no.headers.get("content-type")).includes("text/html"), "sin HTML quemado");
    const cuerpo = await no.text();
    assert(!cuerpo.includes("<html"), "sin HTML quemado");
    assertStringIncludes(cuerpo, "No existe la vista");
  } finally {
    await cerrar();
  }
});

Deno.test("GET /views: protegida → 401 sin sesión (sin HTML quemado), 403 sin permiso, 200 con la política de la app", async () => {
  const politica = (s: SessionInfo, app: string | null): boolean => s.id === "ana" && app === "7";
  const vars = (ctx: { sesion: SessionInfo | null; app: string | null }): Record<string, string> => ({ titulo: `Hola ${ctx.sesion?.id ?? ""}`, app_id: ctx.app ?? "" });
  const { pedir, cerrar } = montar([{ nombre: "panel", template: { url: URL_PANEL, sha: SHA }, acceso: "protegido", vars, politica }]);
  try {
    const sin = await pedir("views/panel?app=7");
    assertEquals(sin.status, 401);
    assert(!String(sin.headers.get("content-type")).includes("text/html"), "sin HTML quemado");
    const cuerpo = await sin.text();
    assert(!cuerpo.includes("<html"), "sin HTML quemado");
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

Deno.test("GET /views: el login y el error se sirven desde la URL que declara el consumidor", async () => {
  const cfg = { errorHtml: URL_ERROR, loginHtml: URL_LOGIN, loginEndpoint: "/api/usuarios/login" };
  const { pedir, falso, cerrar } = montar([{ nombre: "panel", template: { url: URL_PANEL, sha: SHA }, acceso: "protegido", vars: VARS }], cfg);
  try {
    const sin = await pedir("views/panel");
    assertEquals(sin.status, 401);
    assertStringIncludes(sin.headers.get("content-type") ?? "", "text/html");
    const cuerpoLogin = await sin.text();
    assertStringIncludes(cuerpoLogin, "Entrar");
    assertStringIncludes(cuerpoLogin, `data-endpoint="/api/usuarios/login"`);
    assert(falso.urls.includes(URL_LOGIN), "el HTML de login se trae de su URL");
    const no = await pedir("views/nada");
    assertEquals(no.status, 404);
    assertStringIncludes(no.headers.get("content-type") ?? "", "text/html");
    const cuerpoError = await no.text();
    assertStringIncludes(cuerpoError, "<h1>404</h1>");
    assertStringIncludes(cuerpoError, "No existe la vista");
    assert(falso.urls.includes(URL_ERROR), "el HTML de error se trae de su URL");
  } finally {
    await cerrar();
  }
});

Deno.test("GET /views: una variable faltante es 500 con su nombre; la plantilla se cachea entre requests", async () => {
  const { pedir, plugin, falso, cerrar } = montar([{ nombre: "rota", template: { url: URL_PANEL, sha: SHA }, acceso: "publico", vars: () => ({ titulo: "x" }) }], { errorHtml: URL_ERROR });
  try {
    const r = await pedir("views/rota");
    assertEquals(r.status, 500);
    const cuerpo = await r.text();
    assertStringIncludes(cuerpo, "app_id");
    assertStringIncludes(cuerpo, "<h1>500</h1>");
    plugin["registrar"]({ nombre: "bien", template: { url: URL_PANEL, sha: SHA }, acceso: "publico", vars: VARS });
    const ok = await pedir("views/bien");
    assertEquals(ok.status, 200);
    await ok.body?.cancel();
    assertEquals(falso.urls.filter((u) => u.startsWith("https://cdn.jsdelivr.net")).length, 1, "una sola descarga de la plantilla");
    assertEquals(plugin["vistas"](), ["rota", "bien"]);
  } finally {
    await cerrar();
  }
});
