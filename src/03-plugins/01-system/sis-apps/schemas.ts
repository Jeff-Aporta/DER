/**
 * Tipos y Zod del plugin de apps: la INSTANCIA DE NEGOCIO (el `iapp`). Una app es un clon aislable: su `iapp` viaja en
 * la cabecera `X-App` (o en la sesion) y TODA entidad de su ambito lo filtra. La app guarda su marca (lo que pinta el
 * front), su modo (que decide plantilla, textos y flujo) y si es demo (para poder purgar sus datos).
 *
 *   sis_apps  (iapp, nombre, modo, iempresa, bdemo, servidor, marca, soporte_wa, contacto_wa, fhcre)
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/apps.md
 */
import { z } from "zod";

import type { ConName, RowCreada, McpPluginDef, SessionInfo, TableRename } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** La cabecera que lleva el ambito de la app (por defecto `x-app`). */
export const HEADER_APP = "x-app"
/** @deprecated Renombrado a `HEADER_APP` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CABECERA_APP = HEADER_APP;
;

/** La cabecera que lleva la empresa (además del claim `iempresa` de la sesion). */
export const HEADER_COMPANY = "x-empresa"
/** @deprecated Renombrado a `HEADER_COMPANY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CABECERA_EMPRESA = HEADER_COMPANY;
;

/** La accion que exige la puerta de administracion de las apps. */
export const PERMISSION_ADMINISTER = "apps.administrar"
/** @deprecated Renombrado a `PERMISSION_ADMINISTER` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PERMISO_ADMINISTRAR = PERMISSION_ADMINISTER;
;

/** La columna clave de la app: el `iapp`. */
export const FIELD_IAPP = "iapp"
/** @deprecated Renombrado a `FIELD_IAPP` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CAMPO_IAPP = FIELD_IAPP;
;

/** La columna del nombre de la app. */
export const FIELD_NAME = "nombre"
/** @deprecated Renombrado a `FIELD_NAME` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CAMPO_NOMBRE = FIELD_NAME;
;

/** La columna del modo de la app. */
export const FIELD_MODE = "modo"
/** @deprecated Renombrado a `FIELD_MODE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CAMPO_MODO = FIELD_MODE;
;

/** La columna de la empresa de la app. */
export const FIELD_IEMPRESA = "iempresa"
/** @deprecated Renombrado a `FIELD_IEMPRESA` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CAMPO_IEMPRESA = FIELD_IEMPRESA;
;

/** El filtro del modo en la lista de apps. */
export const FILTER_MODE = "modo"
/** @deprecated Renombrado a `FILTER_MODE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const FILTRO_MODO = FILTER_MODE;
;

/** El filtro de la empresa en la lista de apps. */
export const FILTER_IEMPRESA = "iempresa"
/** @deprecated Renombrado a `FILTER_IEMPRESA` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const FILTRO_IEMPRESA = FILTER_IEMPRESA;
;

/** El filtro de busqueda (texto libre) en la lista de apps. */
export const FILTER_SEARCH = "q"
/** @deprecated Renombrado a `FILTER_SEARCH` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const FILTRO_BUSQUEDA = FILTER_SEARCH;
;

/** La clave del filtro alternativo del `where` (`$or`). */
export const KEY_ALTERNATIVE = "$or"
/** @deprecated Renombrado a `KEY_ALTERNATIVE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CLAVE_ALTERNATIVA = KEY_ALTERNATIVE;
;

/** El `iapp` por defecto (cuando el nombre de la app no deja nada utilizable). */
export const IAPP_POR_DEFAULT = "app"
/** @deprecated Renombrado a `IAPP_POR_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const IAPP_POR_DEFECTO = IAPP_POR_DEFAULT;
;

/** La longitud maxima del `iapp`. */
export const LENGTH_IAPP = 40
/** @deprecated Renombrado a `LENGTH_IAPP` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const LONGITUD_IAPP = LENGTH_IAPP;
;

/** La longitud maxima de la empresa. */
export const LENGTH_IEMPRESA = 40
/** @deprecated Renombrado a `LENGTH_IEMPRESA` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const LONGITUD_IEMPRESA = LENGTH_IEMPRESA;
;

/** Las filas que trae la lista de apps. */
export const ROWS_LIST_APPS = 500
/** @deprecated Renombrado a `ROWS_LIST_APPS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const FILAS_LISTA_APPS = ROWS_LIST_APPS;
;

/** Las filas que lee la purga por tabla. */
export const ROWS_PURGE = 1000
/** @deprecated Renombrado a `ROWS_PURGE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const FILAS_PURGA = ROWS_PURGE;
;

/**
 * Modo de la app: el modo decide plantilla, textos y flujo. Lo declara cada app (es su dato, no el de la
 * libreria): DER no quema ningun catalogo de modos.
 */
export type ModeApp = string;
/** @deprecated Renombrado a `ModeApp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ModoApp = ModeApp;


/** Zod de la marca de la app. */
export const ZBrandApp = z.strictObject({ colores: z.array(z.string().trim().max(32)).max(12).optional(), logo: z.string().trim().max(500).nullish(), favicon: z.string().trim().max(500).nullish() })
/** @deprecated Renombrado a `ZBrandApp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZMarcaApp = ZBrandApp;
;

/** Marca de la app: lo que pinta el front (colores, logo y favicon). */
export type BrandApp = z.infer<typeof ZBrandApp>;
/** @deprecated Renombrado a `BrandApp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MarcaApp = BrandApp;


/** Una app: la instancia de negocio con su modo, su marca y su empresa (la del CRM que la administra). */
export type App = RowCreada & ConName & { iapp: string; modo: ModeApp; iempresa: string | null; bdemo: boolean; servidor: string | null; marca: BrandApp | null; soporte_wa: boolean; contacto_wa: string | null };

/** La app PUBLICA: lo que el front puede ver (nada de datos internos: ni `iempresa`, ni `bdemo`, ni `fhcre`). */
export type AppPublic = { nombre: string; modo: ModeApp; marca: BrandApp | null; servidor: string | null; contacto_wa: string | null };
/** @deprecated Renombrado a `AppPublic` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AppPublica = AppPublic;


/** Alta de una app (el `iapp` es opcional: si no viene, el servidor lo deduce del nombre). */
export type AppInput = { iapp?: string; nombre: string; modo: ModeApp; iempresa?: string | null; bdemo?: boolean; servidor?: string | null; marca?: BrandApp | null; soporte_wa?: boolean; contacto_wa?: string | null};

/** Cambio de una app (lo editable: el `iapp` NO cambia). */
export type AppChange = { nombre?: string; modo?: ModeApp; iempresa?: string | null; bdemo?: boolean; servidor?: string | null; marca?: BrandApp | null; soporte_wa?: boolean; contacto_wa?: string | null};
/** @deprecated Renombrado a `AppChange` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AppCambio = AppChange;


/** El cuerpo del cambio cuando la `iapp` viaja dentro (la ruta `PUT apps`). */
export type AppChangeBody = AppChange & { iapp?: string};
/** @deprecated Renombrado a `AppChangeBody` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AppCambioCuerpo = AppChangeBody;


/** Contexto que resuelve el ambito de la app: la peticion (cabecera `X-App`) o la sesion. */
export type ContextApp = { request?: Request; session?: SessionInfo | null};
/** @deprecated Renombrado a `ContextApp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContextoApp = ContextApp;


/** Filtros de la lista de apps. */
export type ListAppsFilters = { modo?: ModeApp; iempresa?: string; q?: string};
/** @deprecated Renombrado a `ListAppsFilters` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ListaAppsFiltros = ListAppsFilters;


/** Opciones de la purga: `forzar` permite borrar los datos de una app que NO es demo. */
export type PurgeOptions = { forzar?: boolean};
/** @deprecated Renombrado a `PurgeOptions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PurgaOpciones = PurgeOptions;


/** Resultado de la purga: cuantas filas borro cada tabla. */
export type PurgeResult = { iapp: string; tablas: { tabla: string; borrados: number }[]; total: number };
/** @deprecated Renombrado a `PurgeResult` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PurgaResultado = PurgeResult;


/** Configuracion del plugin: `cabecera` es la cabecera que lleva el ambito de la app (por defecto `x-app`). */
export type AppsConfig = { cabecera?: string};

/** Verbos del server (sin HTTP): los mismos metodos que usan los handlers. */
export type VerbsApps = { exigirApp(iapp: string): Promise<App>; purgarApp(iapp: string, tables: string[], options?: PurgeOptions): Promise<PurgeResult> };
/** @deprecated Renombrado a `VerbsApps` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerbosApps = VerbsApps;


/** Zod del alta de una app. */
export const ZAppInput = z.strictObject({ iapp: z.string().trim().min(1).max(LENGTH_IAPP).optional(), nombre: z.string().trim().min(1).max(160), modo: z.string().trim().min(1).max(40), iempresa: z.string().trim().max(LENGTH_IEMPRESA).nullish(), bdemo: z.boolean().optional(), servidor: z.string().trim().max(300).nullish(), marca: ZBrandApp.nullish(), soporte_wa: z.boolean().optional(), contacto_wa: z.string().trim().max(60).nullish() });

/** Zod del cambio de una app. */
export const ZAppChange = z.strictObject({ nombre: z.string().trim().min(1).max(160).optional(), modo: z.string().trim().min(1).max(40).optional(), iempresa: z.string().trim().max(LENGTH_IEMPRESA).nullish(), bdemo: z.boolean().optional(), servidor: z.string().trim().max(300).nullish(), marca: ZBrandApp.nullish(), soporte_wa: z.boolean().optional(), contacto_wa: z.string().trim().max(60).nullish() })
/** @deprecated Renombrado a `ZAppChange` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAppCambio = ZAppChange;
;

/** Zod del cambio de una app con la `iapp` en el cuerpo (`PUT apps`). */
export const ZAppChangeBody = ZAppChange.extend({ iapp: z.string().trim().min(1).max(LENGTH_IAPP) })
/** @deprecated Renombrado a `ZAppChangeBody` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAppCambioCuerpo = ZAppChangeBody;
;

/** Zod de la configuracion del plugin. */
export const ZAppsConfig = z.strictObject({ cabecera: z.string().trim().min(1).max(40).default(HEADER_APP) });

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_APPS: McpPluginDef = {
  entidades: true,
  acciones: ["listar", "ver"],
  procedimientos: ["publica", "listarApps", "crearApp", "cambiarApp"],
  descripciones: {
    publica: "Devuelve la app tal como la ve el front (nombre, modo, marca, servidor y contacto de WhatsApp).",
    listarApps: "Lista las apps del ambito (la del `X-App` o las de la empresa).",
    crearApp: "Crea una app (su `iapp` lo deduce el servidor del nombre).",
    cambiarApp: "Cambia lo editable de una app (la `iapp` no cambia).",
  },
};

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENAMES_APPS: readonly TableRename[] = [
  { de: "apps_apps", a: "sis_apps" },
]
/** @deprecated Renombrado a `RENAMES_APPS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const RENOMBRES_APPS = RENAMES_APPS;
;
