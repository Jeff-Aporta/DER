/**
 * fns/context.ts (plugin de apps) — el PUENTE entre el server y la logica: los controllers de las tablas del plugin (las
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
import { ahora, ctrl, row, rows, save, porPk, withoutUndefined, validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { scopeOf, companyOf, normalizeIapp, whereOf } from "./logic.ts";
import type { App, AppChange, AppChangeBody, AppInput, AppsConfig, ContextApp, ListAppsFilters, PurgeOptions, PurgeResult } from "../schemas.ts";
import { FIELD_IAPP, ROWS_LIST_APPS, ROWS_PURGE, IAPP_POR_DEFAULT, ZAppChange, ZAppInput } from "../schemas.ts";
import { appsPlugin } from "../client.ts";

/** El plural que declara el def del plugin (la clave de su entidad y la de sus controllers). */
const KEY_APPS = appsPlugin.plural ?? appsPlugin.name;

/** Configuracion del plugin (con los defaults puestos). */
export const cfgOf = (p: ServerPlugin): AppsConfig => (p.cfg ?? {}) as AppsConfig
/** @deprecated Renombrado a `cfgOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cfgDe = cfgOf;
;

/** La app por su clave (404 si no existe). */
export async function requireApp(p: ServerPlugin, iapp: string): Promise<App> {
  const app = await porPk<App>(p, KEY_APPS, { [FIELD_IAPP]: iapp });
  if (!app) throw new NotFoundError("Esa app no existe");
  return app;
}
/** @deprecated Renombrado a `requireApp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const exigirApp = requireApp;


/** El controller que administra esa tabla (por nombre de tabla o por plural); 400 si no lo hay o si no tiene la columna `iapp`. */
function controllerOf(p: ServerPlugin, table: string): ServerController<any> {
  const c = p.db.controllers.find((x) => x.table === table || x.entity.pluralPath.join("/") === table);
  if (!c) throw new ValidationError("La tabla «" + table + "» no la administra ningun controller de esta base");
  if (!c.entity.meta.isColumn(FIELD_IAPP)) throw new ValidationError("La tabla «" + table + "» no tiene la columna iapp");
  return c;
}

/** Un `iapp` libre a partir del nombre ("Rio Go 24" -> "rio-go-24"; si existe, "-2", "-3"...). */
async function iappLibre(p: ServerPlugin, name: string): Promise<string> {
  const base = normalizeIapp(name) || IAPP_POR_DEFAULT;
  let iapp = base;
  let n = 2;
  while (await porPk<App>(p, KEY_APPS, { [FIELD_IAPP]: iapp })) {
    iapp = `${base}-${n}`;
    n++;
  }
  return iapp;
}

/** La `iapp` de los parametros de la ruta (la que viaja en el path). */
export function iappOf(i: ExtraRouteInput): string { return String(i.params[FIELD_IAPP] ?? "").trim(); }
/** @deprecated Renombrado a `iappOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const iappDe = iappOf;


/** Las apps que ve el llamador: la del ambito si la peticion trae uno; si no, las de su empresa; si no, todas. */
export async function listApps(p: ServerPlugin, ctx: ServerCtx, request: Request, filters: ListAppsFilters): Promise<App[]> {
  const scope = scopeOf({ request, session: ctx.session ?? null } satisfies ContextApp, cfgOf(p).cabecera);
  const iempresa = scope ? "" : companyOf(ctx.session ?? null, request);
  const where = whereOf(filters, scope, iempresa);
  const apps = await rows<App>(p, KEY_APPS, { where, orderBy: FIELD_IAPP, pageSize: ROWS_LIST_APPS });
  return apps;
}
/** @deprecated Renombrado a `listApps` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const listarApps = listApps;


/** Crea la app (el `iapp` lo deduce del nombre si no viene) y la devuelve. */
export async function createApp(p: ServerPlugin, input: unknown): Promise<App> {
  const d = validado<AppInput>(ZAppInput, input);
  const iapp = d.iapp ? normalizeIapp(d.iapp) : await iappLibre(p, d.nombre);
  if (!iapp) throw new ValidationError("El iapp no puede quedar vacio");
  if (await porPk<App>(p, KEY_APPS, { [FIELD_IAPP]: iapp })) throw new HttpError(409, "Ya existe una app con ese iapp");
  const c = ctrl(p, KEY_APPS);
  const creado = await c.post(c.pojo({ iapp, nombre: d.nombre, modo: d.modo, iempresa: d.iempresa ?? null, bdemo: d.bdemo ?? false, servidor: d.servidor ?? null, marca: d.marca ?? null, soporte_wa: d.soporte_wa ?? false, contacto_wa: d.contacto_wa ?? null, fhcre: ahora() }));
  return row(creado) as App;
}
/** @deprecated Renombrado a `createApp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const crearApp = createApp;


/** Cambia lo editable de la app (el `iapp` NO cambia). */
export async function changeApp(p: ServerPlugin, iapp: string, change: unknown): Promise<App> {
  const d = validado<AppChange>(ZAppChange, change);
  const app = await requireApp(p, iapp);
  const changes = withoutUndefined({ nombre: d.nombre, modo: d.modo, iempresa: d.iempresa, bdemo: d.bdemo, servidor: d.servidor, marca: d.marca, soporte_wa: d.soporte_wa, contacto_wa: d.contacto_wa });
  return save<App>(p, KEY_APPS, { [FIELD_IAPP]: app.iapp }, changes);
}
/** @deprecated Renombrado a `changeApp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cambiarApp = changeApp;


/** Cambia lo editable de la app cuando la `iapp` viaja en el cuerpo (`PUT apps`). */
export async function changeAppBody(p: ServerPlugin, body: unknown): Promise<App> {
  const data = (body ?? {}) as AppChangeBody;
  const iapp = String(data[FIELD_IAPP] ?? "").trim();
  if (!iapp) throw new ValidationError("Falta el iapp de la app");
  const change: AppChange = {
    ...(data.nombre === undefined ? {} : { nombre: data.nombre }),
    ...(data.modo === undefined ? {} : { modo: data.modo }),
    ...(data.iempresa === undefined ? {} : { iempresa: data.iempresa }),
    ...(data.bdemo === undefined ? {} : { bdemo: data.bdemo }),
    ...(data.servidor === undefined ? {} : { servidor: data.servidor }),
    ...(data.marca === undefined ? {} : { marca: data.marca }),
    ...(data.soporte_wa === undefined ? {} : { soporte_wa: data.soporte_wa }),
    ...(data.contacto_wa === undefined ? {} : { contacto_wa: data.contacto_wa }),
  };
  const app = await changeApp(p, iapp, change);
  return app;
}
/** @deprecated Renombrado a `changeAppBody` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cambiarAppCuerpo = changeAppBody;


/** Purga los datos de una app: borra todas las filas con ese `iapp` en las tablas indicadas (en cascada). */
export async function purgeApp(p: ServerPlugin, iapp: string, tables: string[], options: PurgeOptions = {}): Promise<PurgeResult> {
  const app = await requireApp(p, iapp);
  if (!app.bdemo && !options.forzar) throw new HttpError(403, "La app «" + iapp + "» no es demo: la purga exige forzar");
  const detail: { tabla: string; borrados: number }[] = [];
  let total = 0;
  for (const table of tables) {
    const c = controllerOf(p, table);
    const suyas = await c.query({ where: { [FIELD_IAPP]: iapp }, pageSize: ROWS_PURGE });
    const deleted = await c.deleteList(suyas);
    detail.push({ tabla: table, borrados: deleted.length });
    total += deleted.length;
  }
  return { iapp, tablas: detail, total };
}
/** @deprecated Renombrado a `purgeApp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const purgarApp = purgeApp;

