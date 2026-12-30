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
import type { ContextoCanal, PeticionPedir, RutaViva, SesionViva } from "../schemas.ts";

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

/** La peticion HTTP que el canal construye (la misma que haria el navegador, con la empresa activa). */
function peticionHttp(url: URL, ctx: ContextoCanal): Request {
  const headers = new Headers();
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

/** La empresa de la sesion (la que el servidor deduce del token, nunca lo que dice el cliente). */
export function empresaDeLaSesion(sesion: SesionViva): string {
  return String(sesion.claims?.["iempresa"] ?? "");
}

/**
 * La empresa que se pide: la de la sesion, o la que dice el mensaje si la sesion no tiene empresa (como la cabecera
 * en HTTP). Si la sesion tiene empresa y el mensaje pide otra, no se concede (nadie salta de empresa).
 */
export function empresaDeLaPeticion(sesion: SesionViva, pedida: string | undefined): { valor: string | null; error: string | null } {
  const propia = empresaDeLaSesion(sesion);
  if (!pedida) return { valor: propia || null, error: null };
  if (propia && propia !== pedida) return { valor: null, error: "No puedes pedir datos de otra empresa" };
  return { valor: pedida, error: null };
}

/** La ruta de la peticion, con su base (la misma que usa HTTP). */
function urlDe(ctx: ContextoCanal, ruta: string): URL {
  return new URL(`${ctx.enrutador.basePathStr}/${ruta}`, ctx.origen);
}

/**
 * Lee por el canal: construye la peticion y la pasa al enrutador (el MISMO camino que una HTTP).
 *
 * - 405 si el metodo no es `GET` (escribir va por HTTP) o si la accion no esta en `vivo.lee` de la entidad.
 * - 404 si la ruta no existe en la tabla de rutas.
 * - El resto, lo que conteste el enrutador (200, 403, 404 del dato…): la misma respuesta que por HTTP.
 */
export async function leerPorElCanal(ctx: ContextoCanal, peticion: PeticionPedir): Promise<{ estado: number; datos: unknown }> {
  if (peticion.accion !== "GET") return { estado: 405, datos: { error: "Por el canal solo se lee: escribir va por HTTP" } };
  const url = urlDe(ctx, peticion.ruta);
  const encontrada = ctx.enrutador.match("GET", url.pathname);
  if (!encontrada) return { estado: 404, datos: { error: "Ruta no encontrada" } };
  const accion = accionDe(encontrada.route, url);
  if (!leeDe(encontrada.route.entity).includes(accion)) {
    return { estado: 405, datos: { error: `La entidad no declara "${accion}" en vivo.lee` } };
  }
  const respuesta = await ctx.enrutador.handle(peticionHttp(url, ctx), { sesion: ctx.sesion, ...(ctx.empresa ? { empresa: ctx.empresa } : {}) });
  if (!respuesta) return { estado: 404, datos: { error: "Ruta no encontrada" } };
  return { estado: respuesta.status, datos: await cuerpoDe(respuesta) };
}

/**
 * Si quien esta conectado puede estar en esa sala: se comprueba con la MISMA lectura que por HTTP (el permiso y los
 * filtros de fila), y la entidad tiene que declarar la accion en `vivo.lee`.
 *
 * No se dice si el registro existe: lo que no se puede ver, no se puede entrar (403).
 */
export async function puedeEntrarEnSala(ctx: ContextoCanal, sala: string): Promise<boolean> {
  const url = urlDe(ctx, sala);
  const encontrada = ctx.enrutador.match("GET", url.pathname);
  if (!encontrada) return false;
  const accion = accionDe(encontrada.route, url);
  if (!leeDe(encontrada.route.entity).includes(accion)) return false;
  const respuesta = await ctx.enrutador.handle(peticionHttp(url, ctx), { sesion: ctx.sesion, ...(ctx.empresa ? { empresa: ctx.empresa } : {}) });
  return respuesta !== null && respuesta.status === 200;
}
