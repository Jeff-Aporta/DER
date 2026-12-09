/**
 * fns/servidor.ts (plugin de gestión de archivos) — el CABLEADO del servidor: el almacén vinculado, los hooks de entidad
 * y las operaciones de cada ruta (subir, url, descargar, mover y el árbol). Sin estado propio: recibe el plugin armado.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/archivos.md
 */
import { HttpError, NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { selloAlta, selloCambio } from "@Jeff-Aporta/DER/src/03-plugins/00-common/auditoria.ts";
import { firmarHmac, verificarHmac } from "@Jeff-Aporta/DER/src/03-plugins/00-common/crypto.ts";
import { ipReal, servicioDe } from "@Jeff-Aporta/DER/src/03-plugins/00-common/servicios.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { baseDeDescarga, claveDeArchivo, expiracionDe, leerBinario, motivoRechazo, rutaDeCarpeta, urlFirmada } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/fns/logica.ts";
import type { AlmacenArchivos, Archivo, ArchivoPublico, ArchivosConfig, ArbolArchivos, Carpeta, DatosGuardar, PoliticaArchivos } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/schemas.ts";
import { MARGEN_SUBIDA, MEGA, MIME_ARCHIVOS, NOMBRE_GENERAL, PREFIJO_GENERAL, ZMoverInput, ZSubirQuery } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/schemas.ts";

/** Plugin dueño de cada controller, para los hooks. */
const plugins = new WeakMap<object, ServerPlugin>();

/** Registra el plugin dueño de un controller (lo hace el `setup` del server). */
export function registraPlugin(c: object, p: ServerPlugin): void { plugins.set(c, p); }

/** Registra el plugin dueño de todos sus controllers (lo hace el `setup` del server). */
export function registraPlugins(p: ServerPlugin): void {
  for (const c of p.list) plugins.set(c, p);
}

/** El almacén vinculado, o 503. */
function almacenDe(p: ServerPlugin): AlmacenArchivos {
  const a = servicioDe<AlmacenArchivos>(p, "almacen");
  if (!a) throw new HttpError(503, "Almacenamiento de archivos no disponible");
  return a;
}

/** Cada fila borrada se lleva su objeto del almacén (también por CRUD). */
export async function borraObjeto(c: ServerController<any>, fila: Archivo): Promise<void> {
  const p = plugins.get(c);
  if (p && fila?.clave) await almacenDe(p).borrar(String(fila.clave)).catch((e: unknown) => console.error("[archivos] borrar objeto", String(e)));
}

/** Igual en el borrado en plural. */
export async function borraObjetos(c: ServerController<any>, filas: Archivo[]): Promise<void> {
  const p = plugins.get(c);
  if (p) await Promise.all(filas.filter((f) => f?.clave).map((f) => almacenDe(p).borrar(String(f.clave)).catch((e: unknown) => console.error("[archivos] borrar objeto", String(e)))));
}

/** La ruta se deriva del padre; el consumidor nunca la escribe a mano. */
export async function prePostCarpeta(c: ServerController<any>, carpeta: Carpeta, ctx: ServerCtx): Promise<string | null> {
  const padre = carpeta.ipadre ? await c.get({ icarpeta: carpeta.ipadre }, { ...ctx, include: {} }) as Carpeta | null : null;
  if (carpeta.ipadre && !padre) return `La carpeta padre ${carpeta.ipadre} no existe`;
  carpeta.ruta = rutaDeCarpeta(padre?.ruta ?? null, carpeta.nombre);
  const p = plugins.get(c);
  Object.assign(carpeta, selloAlta(ctx, { ip: p ? ipReal(p, ctx.request) : null }));
  return null;
}

/** Guarda objeto + fila; si la fila falla, borra el objeto (D1 no tiene transacciones). */
export async function guardaArchivo(p: ServerPlugin, d: DatosGuardar, ctx: Partial<ServerCtx> = {}): Promise<Archivo> {
  const cfg = p.cfg as ArchivosConfig;
  const maxBytes = d.maxBytes ?? cfg.maxMb * MEGA;
  const motivo = motivoRechazo(d.nombre, d.mime, d.bytes.length, maxBytes);
  if (motivo) throw new HttpError(d.bytes.length > maxBytes ? 413 : 415, motivo);
  const prefijo = d.prefijo ?? d.origin ?? PREFIJO_GENERAL;
  const clave = claveDeArchivo(prefijo, new Date(), d.nombre);
  const almacen = almacenDe(p);
  await almacen.subir(clave, d.bytes, { mime: d.mime, nombre: d.nombre.slice(0, 200) });
  const ctrl = p.controllers["archivos"]!;
  try {
    return await ctrl.post(ctrl.pojo({ ...selloAlta(ctx, { apporigin: d.apporigin, pagina: d.pagina, ip: d.ip ?? ipReal(p, ctx.request) }), ...d.extras, clave, nombre: d.nombre.slice(0, 200), mime: d.mime.slice(0, 120), bytes: d.bytes.length, icarpeta: d.icarpeta ?? null, origin: d.origin ?? null, idorigin: d.idorigin ?? null, ancho: d.ancho ?? null, alto: d.alto ?? null, duracion: d.duracion ?? null }), ctx) as Archivo;
  } catch (err) {
    await almacen.borrar(clave);
    throw err;
  }
}

/** La fila como la ve un cliente, con URL firmada de corta vida. */
export async function archivoPublico(p: ServerPlugin, a: Archivo, ctx: Partial<ServerCtx> = {}, base?: string): Promise<ArchivoPublico> {
  const cfg = p.cfg as ArchivosConfig;
  const clave = String(a.clave);
  const { exp, expira } = expiracionDe(cfg.ttlSeg, Date.now());
  const sig = await firmarHmac(cfg.secret, `archivo:${clave}:${exp}`);
  const origen = ctx.request ? new URL(ctx.request.url).origin : "";
  const baseUrl = base ?? baseDeDescarga(origen, ctx.state?.["basePath"] as string | null ?? null);
  return { iarchivo: Number(a.iarchivo), nombre: String(a.nombre), mime: String(a.mime), bytes: Number(a.bytes), ancho: a.ancho == null ? null : Number(a.ancho), alto: a.alto == null ? null : Number(a.alto), duracion: a.duracion == null ? null : Number(a.duracion), origin: a.origin ?? null, idorigin: a.idorigin ?? null, url: urlFirmada(baseUrl, clave, exp, sig), expira };
}

/** ¿La sesión ve este archivo? La política manda; sin ella, lo propio y lo que no tiene dueño usuario. */
export async function puedeVerArchivo(p: ServerPlugin, a: Archivo, ctx: ServerCtx): Promise<boolean> {
  const politica = servicioDe<PoliticaArchivos>(p, "politicaArchivos");
  if (politica?.puedeVer) return await politica.puedeVer(a, ctx);
  if (a.propietario_tipo !== "usuario") return true;
  return String(ctx.session?.id ?? "") === String(a.propietario);
}

/** Archivos relacionados con filas de otra tabla. */
export function archivosDe(p: ServerPlugin, origin: string, ids: (string | number)[]): Promise<Archivo[]> {
  return p.controllers["archivos"]!.query({ where: { origin, idorigin: { in: ids.map(String) } }, pageSize: p.controllers["archivos"]!.entity.maxPageSize }) as Promise<Archivo[]>;
}

/** Borra los archivos de esas filas (objeto + fila); devuelve cuántos. */
export async function olvidaDe(p: ServerPlugin, origin: string, ids: (string | number)[]): Promise<number> {
  const filas = await archivosDe(p, origin, ids) as Archivo[];
  await Promise.all(filas.map((f) => p.controllers["archivos"]!.delete({ iarchivo: f.iarchivo })));
  return filas.length;
}

/** `POST archivos/subir`: valida tamaño y tipo, deja que la política autorice y guarda objeto + fila. */
export async function subirArchivo(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ArchivoPublico> {
  const q = validado(ZSubirQuery, Object.fromEntries(i.query));
  const politica = servicioDe<PoliticaArchivos>(p, "politicaArchivos");
  const decision = await politica?.alSubir?.(q, ctx);
  const maxBytes = await politica?.limiteBytes?.(ctx) ?? (p.cfg as ArchivosConfig).maxMb * MEGA;
  const largo = Number(i.request.headers.get("content-length") ?? 0);
  if (largo > maxBytes + MARGEN_SUBIDA) throw new HttpError(413, `El archivo supera ${Math.round(maxBytes / MEGA)} MB`);
  const cabecera = i.request.headers.get("x-archivo-nombre");
  const { bytes, nombre, mime } = await leerBinario(i.request, q.nombre ?? (cabecera ? decodeURIComponent(cabecera) : undefined));
  const fila = await p["guardar"]({ bytes, nombre, mime, icarpeta: q.icarpeta ?? null, origin: q.origin ?? null, idorigin: q.idorigin ?? null, ancho: q.ancho ?? null, alto: q.alto ?? null, duracion: q.duracion ?? null, maxBytes, ...(decision ?? {}) }, ctx);
  return p["publico"](fila, ctx);
}

/** `GET archivo/{iarchivo}/url`: URL firmada, si la política (o ser dueño) lo permite. */
export async function urlArchivo(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ArchivoPublico> {
  const fila = await p.controllers["archivos"]!.get({ iarchivo: Number(i.params["iarchivo"]) }, { ...ctx, include: {} }) as Archivo | null;
  if (!fila) throw new NotFoundError(`El archivo ${i.params["iarchivo"]} no existe`);
  if (!(await puedeVerArchivo(p, fila, ctx))) throw new HttpError(403, "No tienes acceso a este archivo");
  return p["publico"](fila, ctx);
}

/** `GET archivos/descarga?clave=&exp=&sig=`: pública pero firmada, así sirve en `<img>`/`<audio>`. */
export async function descargarArchivo(p: ServerPlugin, i: ExtraRouteInput): Promise<Response> {
  const clave = i.query.get("clave") ?? "";
  const exp = Number(i.query.get("exp"));
  const sig = i.query.get("sig") ?? "";
  if (!clave || !Number.isInteger(exp) || !sig) throw new ValidationError("Falta la firma");
  const ahora = Math.floor(Date.now() / 1000);
  if (exp < ahora) throw new HttpError(403, "El enlace venció");
  if (!(await verificarHmac((p.cfg as ArchivosConfig).secret, `archivo:${clave}:${exp}`, sig))) throw new HttpError(403, "Firma inválida");
  const obj = await almacenDe(p).bajar(clave);
  if (!obj) throw new NotFoundError("No encontrado");
  const nombre = clave.split("/").pop() ?? NOMBRE_GENERAL;
  const headers = new Headers({ "content-type": obj.mime ?? MIME_ARCHIVOS, "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(nombre)}`, "cache-control": `private, max-age=${Math.max(0, exp - ahora)}`, "x-content-type-options": "nosniff" });
  if (obj.bytes !== undefined) headers.set("content-length", String(obj.bytes));
  return new Response(i.request.method === "HEAD" ? null : obj.cuerpo, { status: 200, headers });
}

/** `POST archivo/{iarchivo}/mover`: cambia de carpeta. */
export async function moverArchivo(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ArchivoPublico> {
  const { icarpeta } = validado(ZMoverInput, i.body);
  const ctrl = p.controllers["archivos"]!;
  const fila = await ctrl.get({ iarchivo: Number(i.params["iarchivo"]) }, { ...ctx, include: {} }) as Archivo | null;
  if (!fila) throw new NotFoundError(`El archivo ${i.params["iarchivo"]} no existe`);
  if (!(await puedeVerArchivo(p, fila, ctx))) throw new HttpError(403, "No tienes acceso a este archivo");
  const nueva = await ctrl.put(ctrl.pojo({ iarchivo: fila.iarchivo, icarpeta, ...selloCambio() }), ctx) as Archivo;
  return p["publico"](nueva, ctx);
}

/** `GET archivos/arbol[?icarpeta=]`: contenido de una carpeta: subcarpetas y archivos visibles, con su URL. */
export async function arbolArchivos(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ArbolArchivos> {
  const dato = i.query.get("icarpeta");
  const icarpeta = dato ? Number(dato) : null;
  const carpeta = icarpeta ? await p.controllers["carpetas"]!.get({ icarpeta }, { ...ctx, include: {} }) as Carpeta | null : null;
  if (icarpeta && !carpeta) throw new NotFoundError(`La carpeta ${icarpeta} no existe`);
  const [carpetas, filas] = await Promise.all([
    p.controllers["carpetas"]!.query({ where: { ipadre: icarpeta }, orderBy: "nombre", pageSize: 200 }, { ...ctx, include: {} }) as Promise<Carpeta[]>,
    p.controllers["archivos"]!.query({ where: { icarpeta }, orderBy: "nombre", pageSize: 200 }, { ...ctx, include: {} }) as Promise<Archivo[]>,
  ]);
  const visibles = [];
  for (const f of filas) if (await puedeVerArchivo(p, f, ctx)) visibles.push(f);
  return { carpeta, carpetas, archivos: await Promise.all(visibles.map((f) => p["publico"](f, ctx) as Promise<ArchivoPublico>)) };
}
