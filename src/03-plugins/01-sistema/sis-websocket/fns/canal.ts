/**
 * canal.ts — la LECTURA por el canal: la peticion que el navegador manda por el socket entra al MISMO Router que
 * una HTTP.
 *
 * Aqui NO hay ninguna comprobacion de permisos escrita a mano: el canal construye la peticion y se la pasa al
 * enrutador, que aplica la sesion, el permiso, el Zod y los ganchos, igual que por la red. Lo unico que decide el
 * canal es QUE se puede pedir por el socket: las acciones de lectura que la entidad declara en `vivo.lee` (por
 * defecto, ninguna: una entidad que no lo declara, no se lee por el socket).
 *
 * - El metodo tiene que ser `GET`: escribir va por HTTP, con su token y su proteccion.
 * - La ruta tiene que existir en la tabla de rutas del enrutador (el canal no inventa rutas).
 * - La accion de esa ruta tiene que estar en `vivo.lee` de la entidad: lo demas, 405.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { ContextoCanal, PeticionPedir, RutaViva } from "../schemas.ts";

/**
 * La accion que una ruta really ejecuta: una lista con `?q=` es una consulta (`query`), no una lista.
 */
function accionDe(ruta: RutaViva, url: URL): string {
  if (ruta.name === "list" && url.searchParams.has("q")) return "query";
  return ruta.name;
}

/**
 * Las acciones que la entidad DECLARA en `vivo.lee` (vacio = la entidad no se lee por el canal).
 */
function leeDe(entidad: string | undefined): string[] {
  if (!entidad) return [];
  const declarada = registry.byName(entidad)?.def.vivo?.lee;
  return declarada ? [...declarada] : [];
}

/**
 * La peticion HTTP que el canal construye: las cabeceras de la sesion (las del pase) y, si el mensaje dice una
 * empresa, la misma cabecera que llevaria por HTTP. La sesion, la empresa y el permiso los decide el Router.
 */
function peticionHttp(url: URL, ctx: ContextoCanal): Request {
  const headers = new Headers(ctx.cabeceras);
  if (ctx.empresa) headers.set(ctx.cabeceraEmpresa, ctx.empresa);
  return new Request(url, { method: "GET", headers });
}

/** El cuerpo de una respuesta: su JSON (o el texto si no es JSON). */
async function cuerpoDe(res: Response): Promise<unknown> {
  const texto = await res.text();
  if (!texto) return null;
  try {
    return JSON.parse(texto);
  } catch {
    return texto;
  }
}

/** La ruta de la peticion, con su base (la misma que usa HTTP). */
function urlDe(ctx: ContextoCanal, ruta: string): URL {
  return new URL(`${ctx.enrutador.basePathStr}/${ruta}`, ctx.origen);
}

/**
 * La ruta de lectura que se puede usar por el canal: existe, no es un flujo (SSE) y su accion esta en `vivo.lee`.
 * Si no, lo que contesta el canal.
 */
function rutaDeLectura(ctx: ContextoCanal, url: URL): { estado: number; datos: unknown } | null {
  const encontrada = ctx.enrutador.match("GET", url.pathname);
  if (!encontrada) return { estado: 404, datos: { error: "Ruta no encontrada" } };
  if (encontrada.route.sse) return { estado: 405, datos: { error: "Un flujo no se lee por el canal" } };
  const accion = accionDe(encontrada.route, url);
  if (leeDe(encontrada.route.entity).includes(accion)) return null;
  return { estado: 405, datos: { error: `La entidad no declara "${accion}" en vivo.lee` } };
}

/**
 * Lee por el canal: construye la peticion y la pasa al enrutador (el MISMO camino que una HTTP).
 *
 * - 405 si el metodo no es `GET` (escribir va por HTTP), si es un flujo o si la accion no esta en `vivo.lee`.
 * - 404 si la ruta no existe en la tabla de rutas.
 * - El resto, lo que conteste el enrutador (200, 401, 403, 404 del dato…): la misma respuesta que por HTTP.
 */
export async function leerPorElCanal(ctx: ContextoCanal, peticion: PeticionPedir): Promise<{ estado: number; datos: unknown }> {
  if (peticion.accion !== "GET") return { estado: 405, datos: { error: "Por el canal solo se lee: escribir va por HTTP" } };
  const url = urlDe(ctx, peticion.ruta);
  const rechazo = rutaDeLectura(ctx, url);
  if (rechazo) return rechazo;
  const respuesta = await ctx.enrutador.handle(peticionHttp(url, ctx));
  if (!respuesta) return { estado: 404, datos: { error: "Ruta no encontrada" } };
  return { estado: respuesta.status, datos: await cuerpoDe(respuesta) };
}

/**
 * Si quien esta conectado puede estar en esa sala, y de que empresa es la sala: se comprueba con la MISMA lectura
 * que por HTTP (el permiso y los filtros de fila).
 *
 * La empresa de la sala es la que resuelve el `contexto` del Router (o la del token). Una empresa pedida que ninguno
 * de los dos confirma se rechaza: nadie oye una empresa por solo nombrarla.
 *
 * No se dice si el registro existe: lo que no se puede ver, no se puede entrar.
 */
export async function puedeEntrarEnSala(ctx: ContextoCanal, sala: string): Promise<{ estado: number; empresa: string }> {
  const url = urlDe(ctx, sala);
  const negada = { estado: 403, empresa: "" };
  if (rutaDeLectura(ctx, url)) return negada;
  const puerta = await ctx.enrutador.autoriza(peticionHttp(url, ctx));
  if (!puerta.autorizada) return { ...negada, estado: puerta.status };
  const ambito = puerta.state["ambito"] as { empresa?: string | null } | undefined;
  const empresa = String(ambito?.empresa ?? ctx.claims["iempresa"] ?? "");
  if (ctx.empresa && ctx.empresa !== empresa) return negada;
  const respuesta = await ctx.enrutador.handle(peticionHttp(url, ctx));
  return respuesta?.status === 200 ? { estado: 200, empresa } : negada;
}
