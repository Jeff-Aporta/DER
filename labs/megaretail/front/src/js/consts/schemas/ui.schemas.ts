/**
 * ui.schemas.ts — Zod y tipos (uno por línea) de TODO el JSON de UI del lab: `ui/app.json`, `ui/entidades/*.json`,
 * `ui/flujos.json` y `ui/reportes.json`. Todo lo que personaliza la app nace de estos JSON; el código es genérico.
 */
import { z } from "zod";
import { TIPOS_COLUMNA, type Schema } from "./der.schemas.ts";

/** Una columna de schema (la que declaran los JSON de UI: flujos, listas y parámetros de reportes). */
const ZColumnaJson = z.object({ type: z.enum(TIPOS_COLUMNA).optional(), pk: z.boolean().optional(), nullable: z.boolean().optional(), default: z.unknown().optional(), autoincrement: z.boolean().optional(), sequence: z.object({ name: z.string(), pattern: z.string().optional() }).optional(), virtual: z.boolean().optional(), enum: z.array(z.string()).optional(), length: z.number().optional(), unique: z.boolean().optional(), listar: z.boolean().optional(), precision: z.number().optional(), scale: z.number().optional() }).strict();
/** Una relación de schema (la que declaran los JSON de UI). */
const ZRelacionJson = z.object({ kind: z.enum(["one", "many"]), target: z.string(), on: z.record(z.string(), z.string()) }).strict();
/** Un schema tipo DER declarado en un JSON de UI. */
const ZSchemaJson = z.object({ columns: z.record(z.string(), ZColumnaJson), relations: z.record(z.string(), ZRelacionJson).optional() }).strict();
/** Controles que sabe pintar el generador de formularios. */
const CONTROLES = ["texto", "numero", "entero", "select", "radio", "fecha", "fechahora", "hora", "bool", "textarea", "json", "relacion", "lista", "oculto"] as const;
export type Control = (typeof CONTROLES)[number];
/** Opción de un select/radio. */
export type Opcion = { value: string; label: string };
/** Cómo se pinta y de dónde elige una relación (modal con el grid de la otra entidad). */
type RelacionUi = { entidad: string; kind: "one" | "many"; local: string; remoto: string };
/** Un campo del formulario ya resuelto (schema DER + JSON de UI). `extra` = no es columna del schema: viaja igual en el cuerpo. */
export type CampoUi = { nombre: string; label: string; control: Control; requerido: boolean; soloLectura: boolean; oculto: boolean; opciones?: Opcion[]; relacion?: RelacionUi; valor?: unknown; hint?: string; paso?: number; min?: number; max?: number; placeholder?: string; ancho?: "medio" | "completo"; schema?: Schema; extra?: boolean; orden?: number};
/** Formulario derivado: campos por nombre y el orden de pintado. */
export type FormModel = { campos: Record<string, CampoUi>; orden: string[] };
/** Lo que el JSON de UI puede cambiar de un campo (se aplica con `Obj.insert` sobre el derivado). */
const ZCampoOverride = z.object({ label: z.string().optional(), control: z.enum(CONTROLES).optional(), requerido: z.boolean().optional(), soloLectura: z.boolean().optional(), oculto: z.boolean().optional(), opciones: z.array(z.object({ value: z.string(), label: z.string() })).optional(), valor: z.unknown().optional(), hint: z.string().optional(), paso: z.number().optional(), min: z.number().optional(), max: z.number().optional(), placeholder: z.string().optional(), ancho: z.enum(["medio", "completo"]).optional(), orden: z.number().optional(), extra: z.boolean().optional(), schema: ZSchemaJson.optional(), relacion: z.object({ entidad: z.string(), kind: z.enum(["one", "many"]), local: z.string(), remoto: z.string() }).optional() }).strict();
export type CampoOverride = z.infer<typeof ZCampoOverride>;
/** Columna del grid (subconjunto JSON de ag-grid). `field` admite ruta con puntos sobre relaciones incluidas. */
const ZColumnaUi = z.object({ field: z.string(), header: z.string().optional(), type: z.enum(["string", "number", "boolean", "date", "dateTime", "currency"]).optional(), width: z.number().optional(), flex: z.number().optional(), hide: z.boolean().optional(), align: z.enum(["left", "center", "right"]).optional(), filter: z.boolean().optional(), sortable: z.boolean().optional(), pinned: z.enum(["left", "right"]).optional(), cellClass: z.string().optional(), decimals: z.number().int().min(0).max(6).optional(), aggFunc: z.enum(["sum", "avg", "min", "max", "count"]).optional() }).strict();
export type ColumnaUi = z.infer<typeof ZColumnaUi>;
/** JSON de UI de una entidad (`ui/entidades/<plural>.json`); todo opcional: lo que falta se deriva del schema DER. */
export const ZEntidadUi = z.object({ titulo: z.string().optional(), icon: z.string().optional(), etiqueta: z.string().optional(), permiso: z.string().optional(), pageSize: z.number().int().min(1).max(1000).optional(), orderBy: z.union([z.string(), z.array(z.string())]).optional(), grid: z.object({ columnas: z.record(z.string(), ZColumnaUi.partial()).optional(), ocultar: z.array(z.string()).optional(), orden: z.array(z.string()).optional(), include: z.record(z.string(), z.boolean()).optional() }).strict().optional(), campos: z.record(z.string(), ZCampoOverride).optional(), orden: z.array(z.string()).optional() }).strict();
export type EntidadUi = z.infer<typeof ZEntidadUi>;
/** Sección de la navegación: pestañas secundarias con entidades, flujos o reportes. */
const ZSeccionUi = z.object({ id: z.string(), label: z.string(), icon: z.string().optional(), entidades: z.array(z.string()).optional(), flujos: z.array(z.string()).optional(), reportes: z.array(z.string()).optional() }).strict();
export type SeccionUi = z.infer<typeof ZSeccionUi>;
/** `ui/app.json`: título, API y navegación. */
export const ZAppUi = z.object({ titulo: z.string(), subtitulo: z.string().optional(), logo: z.string().optional(), api: z.string().default("/api"), usuarioInicial: z.string().default("admin"), nav: z.array(ZSeccionUi).min(1), entidades: z.record(z.string(), z.object({ titulo: z.string(), icon: z.string().optional() }).strict()).default({}) }).strict();
export type AppUi = z.infer<typeof ZAppUi>;
/** Un flujo de negocio: formulario generado desde `schema` (JSON tipo DER) + `campos` de UI, que llama `path` del plugin. */
const ZFlujoUi = z.object({ titulo: z.string(), icon: z.string().optional(), descripcion: z.string().optional(), path: z.string(), permiso: z.string().optional(), pks: z.record(z.string(), z.string()).optional(), schema: ZSchemaJson, campos: z.record(z.string(), ZCampoOverride).optional(), orden: z.array(z.string()).optional(), resultado: z.object({ titulo: z.string().optional(), tipo: z.enum(["pojo", "lista", "json"]).optional(), entidad: z.string().optional(), columnas: z.array(ZColumnaUi).optional(), filas: z.string().optional() }).strict().optional(), confirmar: z.string().optional() }).strict();
export type FlujoUi = z.infer<typeof ZFlujoUi>;
/** Un indicador (`<iswc-stat>`) calculado del resultado con una consulta `Obj.getValue`. */
const ZStatUi = z.object({ label: z.string(), consulta: z.record(z.string(), z.unknown()), formato: z.enum(["moneda", "entero", "porcentaje", "texto"]).optional(), icon: z.string().optional(), color: z.string().optional() }).strict();
export type StatUi = z.infer<typeof ZStatUi>;
/** Un reporte: `path` GET del plugin con parámetros (formulario generado) y la tabla de `filas`. */
const ZReporteUi = z.object({ titulo: z.string(), icon: z.string().optional(), descripcion: z.string().optional(), path: z.string(), permiso: z.string().optional(), params: z.object({ columns: z.record(z.string(), ZColumnaJson) }).strict().optional(), campos: z.record(z.string(), ZCampoOverride).optional(), filas: z.string().optional(), columnas: z.array(ZColumnaUi).min(1), stats: z.array(ZStatUi).optional(), resaltar: z.object({ campo: z.string(), clases: z.record(z.string(), z.string()) }).strict().optional(), groupBy: z.string().optional(), filtro: z.record(z.string(), z.unknown()).optional() }).strict();
export type ReporteUi = z.infer<typeof ZReporteUi>;
export const ZFlujosUi = z.record(z.string(), ZFlujoUi);
export const ZReportesUi = z.record(z.string(), ZReporteUi);
/** Rol efectivo (o de un usuario) tal como lo entrega el módulo de permisos. */
const ZRol = z.object({ irol: z.string(), clave: z.string(), nombre: z.string(), etiqueta: z.string(), nivel: z.number(), sistema: z.boolean().optional() });
export type Rol = z.infer<typeof ZRol>;
/** El perfil del usuario activo tal como lo entrega `GET permisos/mios`. */
export const ZPerfilServido = z.object({ iusuario: z.string().nullable(), iempresa: z.string().nullable().optional(), rol: ZRol.nullable().optional(), roles: z.array(ZRol).default([]), permisos: z.record(z.string(), z.boolean()).default({}), permitidas: z.array(z.string()).default([]) });
/** Perfil del usuario activo, ya normalizado para la UI. */
export type Perfil = { usuario: string | null; irol: string | null; etiqueta: string | null; roles: Rol[]; permisos: Record<string, boolean>; permitidas: string[] };
/** Usuario del selector (`GET lab/usuarios`). */
export const ZUsuarioLab = z.object({ iusuario: z.string(), nombre: z.string().nullable(), bactivo: z.boolean(), roles: z.array(z.string()) });
export type UsuarioLab = z.infer<typeof ZUsuarioLab>;
