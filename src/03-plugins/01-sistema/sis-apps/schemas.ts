/**
 * Tipos y Zod del plugin de apps: la INSTANCIA DE NEGOCIO (el `iapp`). Una app es un clon aislable: su `iapp` viaja en
 * la cabecera `X-App` (o en la sesion) y TODA entidad de su ambito lo filtra. La app guarda su marca (lo que pinta el
 * front), su modo (que decide plantilla, textos y flujo) y si es demo (para poder purgar sus datos).
 *
 *   sis_apps  (iapp, nombre, modo, iempresa, bdemo, servidor, marca, soporte_wa, contacto_wa, fhcre)
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/apps.md
 */
import { z } from "zod";
import type { ConNombre, FilaCreada, McpPluginDef, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** La cabecera que lleva el ambito de la app (por defecto `x-app`). */
export const CABECERA_APP = "x-app";

/**
 * Modo de la app: el modo decide plantilla, textos y flujo. Lo declara cada app (es su dato, no el de la
 * libreria): DER no quema ningun catalogo de modos.
 */
export type ModoApp = string;

/** Marca de la app: lo que pinta el front (colores, logo y favicon). */
export type MarcaApp = { colores?: string[]; logo?: string | null; favicon?: string | null};

/** Una app: la instancia de negocio con su modo, su marca y su empresa (la del CRM que la administra). */
export type App = FilaCreada & ConNombre & { iapp: string; modo: ModoApp; iempresa: string | null; bdemo: boolean; servidor: string | null; marca: MarcaApp | null; soporte_wa: boolean; contacto_wa: string | null };

/** La app PUBLICA: lo que el front puede ver (nada de datos internos: ni `iempresa`, ni `bdemo`, ni `fhcre`). */
export type AppPublica = { nombre: string; modo: ModoApp; marca: MarcaApp | null; servidor: string | null; contacto_wa: string | null };

/** Alta de una app (el `iapp` es opcional: si no viene, el servidor lo deduce del nombre). */
export type AppInput = { iapp?: string; nombre: string; modo: ModoApp; iempresa?: string | null; bdemo?: boolean; servidor?: string | null; marca?: MarcaApp | null; soporte_wa?: boolean; contacto_wa?: string | null};

/** Cambio de una app (lo editable: el `iapp` NO cambia). */
export type AppCambio = { nombre?: string; modo?: ModoApp; iempresa?: string | null; bdemo?: boolean; servidor?: string | null; marca?: MarcaApp | null; soporte_wa?: boolean; contacto_wa?: string | null};

/** Contexto que resuelve el ambito de la app: la peticion (cabecera `X-App`) o la sesion. */
export type ContextoApp = { request?: Request; session?: SessionInfo | null};

/** Filtros de la lista de apps. */
export type ListaAppsFiltros = { modo?: ModoApp; iempresa?: string; q?: string};

/** Opciones de la purga: `forzar` permite borrar los datos de una app que NO es demo. */
export type PurgaOpciones = { forzar?: boolean};

/** Resultado de la purga: cuantas filas borro cada tabla. */
export type PurgaResultado = { iapp: string; tablas: { tabla: string; borrados: number }[]; total: number };

/** Configuracion del plugin: `cabecera` es la cabecera que lleva el ambito de la app (por defecto `x-app`). */
export type AppsConfig = { cabecera?: string};

/** Verbos del server (sin HTTP): los mismos metodos que usan los handlers. */
export type VerbosApps = { exigirApp(iapp: string): Promise<App>; purgarApp(iapp: string, tablas: string[], opciones?: PurgaOpciones): Promise<PurgaResultado> };

/** Zod de la marca de la app. */
export const ZMarcaApp = z.strictObject({ colores: z.array(z.string().trim().max(32)).max(12).optional(), logo: z.string().trim().max(500).nullish(), favicon: z.string().trim().max(500).nullish() });

/** Zod del alta de una app. */
export const ZAppInput = z.strictObject({ iapp: z.string().trim().min(1).max(40).optional(), nombre: z.string().trim().min(1).max(160), modo: z.string().trim().min(1).max(40), iempresa: z.string().trim().max(40).nullish(), bdemo: z.boolean().optional(), servidor: z.string().trim().max(300).nullish(), marca: ZMarcaApp.nullish(), soporte_wa: z.boolean().optional(), contacto_wa: z.string().trim().max(60).nullish() });

/** Zod del cambio de una app. */
export const ZAppCambio = z.strictObject({ nombre: z.string().trim().min(1).max(160).optional(), modo: z.string().trim().min(1).max(40).optional(), iempresa: z.string().trim().max(40).nullish(), bdemo: z.boolean().optional(), servidor: z.string().trim().max(300).nullish(), marca: ZMarcaApp.nullish(), soporte_wa: z.boolean().optional(), contacto_wa: z.string().trim().max(60).nullish() });

/** Zod de la configuracion del plugin. */
export const ZAppsConfig = z.strictObject({ cabecera: z.string().trim().min(1).max(40).default(CABECERA_APP) });

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_APPS: McpPluginDef = {
  entidades: ["apps"],
  acciones: ["listar", "ver"],
  procedimientos: ["listarApps", "crearApp", "cambiarApp"],
  descripciones: {
    listarApps: "Lista las apps del ambito (la del `X-App` o las de la empresa).",
    crearApp: "Crea una app (su `iapp` lo deduce el servidor del nombre).",
    cambiarApp: "Cambia lo editable de una app (la `iapp` no cambia).",
  },
};
