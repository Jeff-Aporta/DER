/**
 * fns/contexto.ts (plugin de apps) — el PUENTE entre el server y la logica: los controllers de las tablas del plugin (las
 * mismas consultas que el API), la configuracion del plugin y las operaciones sobre la instancia de negocio (el `iapp`).
 * Sin reglas de negocio: aqui solo se cablea.
 *
 * La entidad se maneja por el plural que declara el def (`CLAVE_APPS`): la nomenclatura vive en el `index.ts` del plugin.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/apps.md
 */
import { HttpError, NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ahora, ctrl, fila, filas, guardar, porPk, sinIndefinidos, validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { ambitoDe, empresaDe, normalizaIapp, whereDe } from "./logica.ts";
import type { App, AppCambio, AppCambioCuerpo, AppInput, AppsConfig, ContextoApp, ListaAppsFiltros, PurgaOpciones, PurgaResultado } from "../schemas.ts";
import { CAMPO_IAPP, FILAS_LISTA_APPS, FILAS_PURGA, IAPP_POR_DEFECTO, ZAppCambio, ZAppInput } from "../schemas.ts";
import { appsPlugin } from "../client.ts";

/** El plural que declara el def del plugin (la clave de su entidad y la de sus controllers). */
const CLAVE_APPS = appsPlugin.plural ?? appsPlugin.name;

/** Configuracion del plugin (con los defaults puestos). */
export const cfgDe = (p: ServerPlugin): AppsConfig => (p.cfg ?? {}) as AppsConfig;

/** La app por su clave (404 si no existe). */
export async function exigirApp(p: ServerPlugin, iapp: string): Promise<App> {
  const app = await porPk<App>(p, CLAVE_APPS, { [CAMPO_IAPP]: iapp });
  if (!app) throw new NotFoundError("Esa app no existe");
  return app;
}

/** El controller que administra esa tabla (por nombre de tabla o por plural); 400 si no lo hay o si no tiene la columna `iapp`. */
function controllerDe(p: ServerPlugin, tabla: string): ServerController<any> {
  const c = p.db.controllers.find((x) => x.table === tabla || x.entity.pluralPath.join("/") === tabla);
  if (!c) throw new ValidationError("La tabla «" + tabla + "» no la administra ningun controller de esta base");
  if (!c.entity.meta.isColumn(CAMPO_IAPP)) throw new ValidationError("La tabla «" + tabla + "» no tiene la columna iapp");
  return c;
}

/** Un `iapp` libre a partir del nombre ("Rio Go 24" -> "rio-go-24"; si existe, "-2", "-3"...). */
async function iappLibre(p: ServerPlugin, nombre: string): Promise<string> {
  const base = normalizaIapp(nombre) || IAPP_POR_DEFECTO;
  let iapp = base;
  let n = 2;
  while (await porPk<App>(p, CLAVE_APPS, { [CAMPO_IAPP]: iapp })) {
    iapp = `${base}-${n}`;
    n++;
  }
  return iapp;
}

/** La `iapp` de los parametros de la ruta (la que viaja en el path). */
export function iappDe(i: ExtraRouteInput): string { return String(i.params[CAMPO_IAPP] ?? "").trim(); }

/** Las apps que ve el llamador: la del ambito si la peticion trae uno; si no, las de su empresa; si no, todas. */
export async function listarApps(p: ServerPlugin, ctx: ServerCtx, request: Request, filtros: ListaAppsFiltros): Promise<App[]> {
  const ambito = ambitoDe({ request, session: ctx.session ?? null } satisfies ContextoApp, cfgDe(p).cabecera);
  const iempresa = ambito ? "" : empresaDe(ctx.session ?? null, request);
  const where = whereDe(filtros, ambito, iempresa);
  const apps = await filas<App>(p, CLAVE_APPS, { where, orderBy: CAMPO_IAPP, pageSize: FILAS_LISTA_APPS });
  return apps;
}

/** Crea la app (el `iapp` lo deduce del nombre si no viene) y la devuelve. */
export async function crearApp(p: ServerPlugin, entrada: unknown): Promise<App> {
  const d = validado<AppInput>(ZAppInput, entrada);
  const iapp = d.iapp ? normalizaIapp(d.iapp) : await iappLibre(p, d.nombre);
  if (!iapp) throw new ValidationError("El iapp no puede quedar vacio");
  if (await porPk<App>(p, CLAVE_APPS, { [CAMPO_IAPP]: iapp })) throw new HttpError(409, "Ya existe una app con ese iapp");
  const c = ctrl(p, CLAVE_APPS);
  const creado = await c.post(c.pojo({ iapp, nombre: d.nombre, modo: d.modo, iempresa: d.iempresa ?? null, bdemo: d.bdemo ?? false, servidor: d.servidor ?? null, marca: d.marca ?? null, soporte_wa: d.soporte_wa ?? false, contacto_wa: d.contacto_wa ?? null, fhcre: ahora() }));
  return fila(creado) as App;
}

/** Cambia lo editable de la app (el `iapp` NO cambia). */
export async function cambiarApp(p: ServerPlugin, iapp: string, cambio: unknown): Promise<App> {
  const d = validado<AppCambio>(ZAppCambio, cambio);
  const app = await exigirApp(p, iapp);
  const cambios = sinIndefinidos({ nombre: d.nombre, modo: d.modo, iempresa: d.iempresa, bdemo: d.bdemo, servidor: d.servidor, marca: d.marca, soporte_wa: d.soporte_wa, contacto_wa: d.contacto_wa });
  return guardar<App>(p, CLAVE_APPS, { [CAMPO_IAPP]: app.iapp }, cambios);
}

/** Cambia lo editable de la app cuando la `iapp` viaja en el cuerpo (`PUT apps`). */
export async function cambiarAppCuerpo(p: ServerPlugin, cuerpo: unknown): Promise<App> {
  const datos = (cuerpo ?? {}) as AppCambioCuerpo;
  const iapp = String(datos[CAMPO_IAPP] ?? "").trim();
  if (!iapp) throw new ValidationError("Falta el iapp de la app");
  const cambio: AppCambio = {
    ...(datos.nombre === undefined ? {} : { nombre: datos.nombre }),
    ...(datos.modo === undefined ? {} : { modo: datos.modo }),
    ...(datos.iempresa === undefined ? {} : { iempresa: datos.iempresa }),
    ...(datos.bdemo === undefined ? {} : { bdemo: datos.bdemo }),
    ...(datos.servidor === undefined ? {} : { servidor: datos.servidor }),
    ...(datos.marca === undefined ? {} : { marca: datos.marca }),
    ...(datos.soporte_wa === undefined ? {} : { soporte_wa: datos.soporte_wa }),
    ...(datos.contacto_wa === undefined ? {} : { contacto_wa: datos.contacto_wa }),
  };
  const app = await cambiarApp(p, iapp, cambio);
  return app;
}

/** Purga los datos de una app: borra todas las filas con ese `iapp` en las tablas indicadas (en cascada). */
export async function purgarApp(p: ServerPlugin, iapp: string, tablas: string[], opciones: PurgaOpciones = {}): Promise<PurgaResultado> {
  const app = await exigirApp(p, iapp);
  if (!app.bdemo && !opciones.forzar) throw new HttpError(403, "La app «" + iapp + "» no es demo: la purga exige forzar");
  const detalle: { tabla: string; borrados: number }[] = [];
  let total = 0;
  for (const tabla of tablas) {
    const c = controllerDe(p, tabla);
    const suyas = await c.query({ where: { [CAMPO_IAPP]: iapp }, pageSize: FILAS_PURGA });
    const borradas = await c.deleteList(suyas);
    detalle.push({ tabla, borrados: borradas.length });
    total += borradas.length;
  }
  return { iapp, tablas: detalle, total };
}
