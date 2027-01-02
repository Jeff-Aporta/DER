/**
 * contrato/schemas.ts (plugin de atención) — EL MENSAJE, definido una sola vez: lo que se compone, lo que se envía, lo que sale
 * del API, lo que propone el agente y lo que viaja en vivo. Cada campo sale de su columna (`tablas.ts`); aquí solo viven las
 * reglas entre campos. Los tipos se infieren: nadie vuelve a escribir un tipo de mensaje.
 *
 * Es estricto: un campo que no está es un fallo, y el error dice su ruta (`opciones[2].titulo`).
 *
 * Se publica para el navegador en `dist/contrato/mensaje.js`, `mensaje.d.ts` y `mensaje.schema.json` (`deno task contrato:build`).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import { z } from "zod";
import type { ColumnDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { columnZod } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import { CLASES_ARCHIVO, COLUMNAS_ARCHIVO, COLUMNAS_COBRO, COLUMNAS_CONTACTO, COLUMNAS_ENTREGA, COLUMNAS_FUENTE, COLUMNAS_MENSAJE_ATENCION, COLUMNAS_OPCION, COLUMNAS_PROPUESTA, COLUMNAS_REACCION_ATENCION, COLUMNAS_TEXTO, COLUMNAS_UBICACION, VERSION_MENSAJE } from "./tablas.ts";

/** Canales soportados. */
export const CANALES_ATENCION = ["whatsapp", "telegram", "messenger", "instagram"] as const;

/** Tope del texto que se guarda (cada canal puede admitir menos: `CAPACIDADES`). */
export const LARGO_TEXTO = 8000;

/** Tope de elementos de cada lista del mensaje. */
export const MAXIMO_LISTA = 100;

type ValorColumna<C extends ColumnDef> = C extends { enum: readonly (infer E)[] } ? E : C["type"] extends "int" | "bigint" | "float" | "decimal" ? number : C["type"] extends "bool" ? boolean : C["type"] extends "json" ? unknown : string;
type Obligatoria<C extends ColumnDef> = C extends Record<"nonNullable", true> | Record<"pk", true> ? true : false;
type CampoLeido<C extends ColumnDef> = Obligatoria<C> extends true ? z.ZodType<ValorColumna<C>> : z.ZodType<ValorColumna<C> | null>;
type CampoEscrito<C extends ColumnDef> = Obligatoria<C> extends true ? z.ZodType<ValorColumna<C>> : z.ZodOptional<z.ZodType<ValorColumna<C> | null>>;
type Leidos<C extends Record<string, ColumnDef>, Q extends keyof C> = { [K in Exclude<keyof C, Q>]: CampoLeido<C[K]> };

/** El Zod de una columna; las horas viajan como texto ISO. */
const valueOf = (name: string, c: ColumnDef): z.ZodType => c.type === "datetime" ? z.iso.datetime({ offset: true, error: `"${name}" debe ser una fecha/hora ISO 8601` }) : columnZod(name, c);

const isRequired = (c: ColumnDef): boolean => c.pk === true || c.nonNullable === true;

/** Los campos de una tabla tal como salen: están todos, y los que admiten nulo pueden venir nulos. */
function readFields<C extends Record<string, ColumnDef>, Q extends keyof C & string>(columns: C, without: readonly Q[]): Leidos<C, Q> {
  const kept = Object.entries(columns).filter(([k]) => !(without as readonly string[]).includes(k));
  return Object.fromEntries(kept.map(([k, c]) => [k, isRequired(c) ? valueOf(k, c) : valueOf(k, c).nullable()])) as Leidos<C, Q>;
}

/** Los campos de una tabla que se pueden escribir: lo que admite nulo se puede omitir. */
function writeFields<C extends Record<string, ColumnDef>, const K extends readonly (keyof C & string)[]>(columns: C, keys: K): { [P in K[number]]: CampoEscrito<C[P]> } {
  return Object.fromEntries(keys.map((k) => [k, isRequired(columns[k]!) ? valueOf(k, columns[k]!) : valueOf(k, columns[k]!).nullable().optional()])) as { [P in K[number]]: CampoEscrito<C[P]> };
}

const notBlank = (v: string | null | undefined): boolean => Boolean(v?.trim());
const ZId = z.string().min(1).max(40);
const list = <T extends z.ZodType>(item: T) => z.array(item).max(MAXIMO_LISTA);

/** Un archivo por enviar. */
export const ZArchivoMensaje = z.strictObject({ ...writeFields(COLUMNAS_ARCHIVO, ["iarchivo", "clase", "pie", "segundos", "nombre", "mime", "bytes"]) });
/** Una opción por enviar. */
export const ZOpcionMensaje = z.strictObject({ ...writeFields(COLUMNAS_OPCION, ["titulo", "descripcion", "seccion"]) }).refine((o) => notBlank(o.titulo), { path: ["titulo"], message: "La opción necesita un título" });
/** Un cobro por enviar. */
export const ZCobroMensaje = z.strictObject({ ...writeFields(COLUMNAS_COBRO, ["ipedido", "valor", "moneda", "asume", "enlace"]) }).refine((c) => c.valor > 0, { path: ["valor"], message: "El cobro debe ser mayor que cero" });
/** Una ubicación por enviar. */
export const ZUbicacionMensaje = z.strictObject({ ...writeFields(COLUMNAS_UBICACION, ["lat", "lng", "nombre", "direccion"]) })
  .refine((u) => Math.abs(u.lat) <= 90, { path: ["lat"], message: "La latitud va de -90 a 90" })
  .refine((u) => Math.abs(u.lng) <= 180, { path: ["lng"], message: "La longitud va de -180 a 180" });
/** Un contacto por enviar. */
export const ZContactoMensaje = z.strictObject({ ...writeFields(COLUMNAS_CONTACTO, ["nombre", "telefono"]) });
/** Una reacción por enviar. */
export const ZReaccionMensaje = z.strictObject({ ...writeFields(COLUMNAS_REACCION_ATENCION, ["idestino", "emoji"]) });
/** Una fuente de una propuesta. */
export const ZFuenteMensaje = z.strictObject({ ...writeFields(COLUMNAS_FUENTE, ["dato", "origen", "iorigen"]) });

/** Los campos de lo que se compone. */
export const CAMPOS_CONTENIDO = {
  texto: z.string().max(LARGO_TEXTO).nullable().optional(),
  archivos: list(ZArchivoMensaje).optional(),
  opciones: list(ZOpcionMensaje).optional(),
  cobro: ZCobroMensaje.nullable().optional(),
  ubicacion: ZUbicacionMensaje.nullable().optional(),
  contactos: list(ZContactoMensaje).optional(),
  reaccion: ZReaccionMensaje.nullable().optional(),
  ireply: ZId.nullable().optional(),
};

type CamposContenido = z.infer<z.ZodObject<typeof CAMPOS_CONTENIDO, z.core.$strict>>;

/** ¿Hay algo que enviar? Citar un mensaje no lo es. */
export function tieneContenido(c: CamposContenido): boolean {
  return notBlank(c.texto) || Boolean(c.archivos?.length || c.opciones?.length || c.cobro || c.ubicacion || c.contactos?.length || c.reaccion);
}

/** Las reglas entre campos de lo que se compone. */
export function reglasContenido(c: CamposContenido, ctx: z.RefinementCtx): void {
  if (!tieneContenido(c)) return ctx.addIssue({ code: "custom", path: ["texto"], message: "Escribe un texto o agrega algo que enviar" });
  if (c.opciones?.length && !notBlank(c.texto)) ctx.addIssue({ code: "custom", path: ["texto"], message: "Las opciones necesitan un texto que las presente" });
  if (c.reaccion && (notBlank(c.texto) || c.archivos?.length || c.opciones?.length || c.cobro || c.ubicacion || c.contactos?.length)) ctx.addIssue({ code: "custom", path: ["reaccion"], message: "Una reacción va sola" });
}

/** Lo que se compone. */
export const ZContenido = z.strictObject(CAMPOS_CONTENIDO).superRefine(reglasContenido);

/** Lo que se pide enviar: el contenido y a qué chat. */
export const ZMensajeNuevo = z.strictObject({ ichat: ZId, ...CAMPOS_CONTENIDO }).superRefine(reglasContenido);

/** Lo que devuelve el agente: el contenido, por qué y de dónde sale. */
export const ZPropuesta = z.strictObject({ ...CAMPOS_CONTENIDO, motivo: z.string().max(2000).nullable().optional(), fuentes: list(ZFuenteMensaje).optional() }).superRefine(reglasContenido);

/** Un envío al canal, como sale del API. */
export const ZEntrega = z.strictObject(readFields(COLUMNAS_ENTREGA, ["imensaje", "iempresa"]));

/** El mensaje completo que sale del API. */
export const ZMensaje = z.strictObject({
  ...readFields(COLUMNAS_MENSAJE_ATENCION, ["v", "jcrudo"]),
  v: z.literal(VERSION_MENSAJE),
  archivos: z.array(z.strictObject(readFields(COLUMNAS_ARCHIVO, ["imensaje"]))),
  opciones: z.array(z.strictObject(readFields(COLUMNAS_OPCION, ["imensaje"]))),
  cobro: z.strictObject(readFields(COLUMNAS_COBRO, ["imensaje"])).nullable(),
  ubicacion: z.strictObject(readFields(COLUMNAS_UBICACION, ["imensaje"])).nullable(),
  contactos: z.array(z.strictObject(readFields(COLUMNAS_CONTACTO, ["imensaje"]))),
  reaccion: z.strictObject(readFields(COLUMNAS_REACCION_ATENCION, ["imensaje"])).nullable(),
  entregas: z.array(ZEntrega),
  propuesta: z.strictObject(readFields(COLUMNAS_PROPUESTA, ["imensaje"])).nullable(),
  textos: z.array(z.strictObject(readFields(COLUMNAS_TEXTO, ["id", "iempresa", "ichat", "imensaje", "intentos", "proximo", "fhcre", "fhact"]))),
  fuentes: z.array(z.strictObject(readFields(COLUMNAS_FUENTE, ["imensaje"]))),
});

/** Lo que viaja en vivo. */
export const ZEventoMensaje = z.discriminatedUnion("evento", [
  z.strictObject({ evento: z.literal("nuevo"), mensaje: ZMensaje }),
  z.strictObject({ evento: z.literal("estado"), id: ZId, ichat: ZId, estado: valueOf("estado", COLUMNAS_MENSAJE_ATENCION.estado) as z.ZodType<MensajeAtencion["estado"]>, entregas: z.array(ZEntrega) }),
  z.strictObject({ evento: z.literal("borrado"), id: ZId, ichat: ZId }),
]);

/** Lo que admite un canal: qué lleva un mensaje y sus topes. */
export const ZCapacidades = z.strictObject({
  canal: z.enum(CANALES_ATENCION),
  texto: z.number().int(),
  pie: z.number().int(),
  archivos: z.strictObject(Object.fromEntries(CLASES_ARCHIVO.map((c) => [c, z.number().int()])) as Record<ClaseArchivo, z.ZodNumber>),
  opciones: z.strictObject({ maximo: z.number().int(), titulo: z.number().int(), descripcion: z.number().int() }),
  cobro: z.boolean(),
  ubicacion: z.boolean(),
  contactos: z.boolean(),
  reaccion: z.boolean(),
  cita: z.boolean(),
});

/** Clase de archivo. */
export type ClaseArchivo = (typeof CLASES_ARCHIVO)[number];
/** Canal. */
export type CanalAtencion = (typeof CANALES_ATENCION)[number];
/** Lo que se compone. */
export type Contenido = z.infer<typeof ZContenido>;
/** Lo que se pide enviar. */
export type MensajeNuevo = z.infer<typeof ZMensajeNuevo>;
/** Lo que devuelve el agente. */
export type Propuesta = z.infer<typeof ZPropuesta>;
/** El mensaje completo. */
export type MensajeAtencion = z.infer<typeof ZMensaje>;
/** Un envío al canal. */
export type Entrega = z.infer<typeof ZEntrega>;
/** Lo que viaja en vivo. */
export type EventoMensaje = z.infer<typeof ZEventoMensaje>;
/** Lo que admite un canal. */
export type Capacidades = z.infer<typeof ZCapacidades>;
/** Algo que no cabe en el canal: dónde está y por qué. */
export type FaltaContenido = { ruta: string; motivo: string };
