/**
 * controllers.schemas.ts — el contrato del manifiesto de controllers que sirve el API (`GET {api}/public-controllers`):
 * su versión, el módulo del núcleo y los módulos de plugins, con el Zod que los valida al llegar.
 */
import { z } from "zod";
import type { Cliente, ClientePermisos, Nucleo } from "./der.schemas.ts";

/** Ruta del API que publica el manifiesto y los módulos. */
export const RUTA_MANIFIESTO = "public-controllers";

/** Una ruta (método + path) de un módulo. */
const ZRuta = z.object({
  metodo: z.string(),
  path: z.string(),
  publica: z.boolean().optional(),
});

/** Una operación (op) de un módulo. */
const ZOp = z.object({
  nombre: z.string(),
  path: z.string().optional(),
  emitido: z.boolean().optional(),
});

/** Un módulo de plugins publicado por el API. */
const ZModulo = z.object({
  nombre: z.string(),
  url: z.string(),
  tipos: z.string().optional(),
  etag: z.string().optional(),
  bytes: z.number().optional(),
  entidades: z.array(z.string()).optional(),
  rutas: z.array(ZRuta).optional(),
  acciones: z.array(ZOp).optional(),
});

/** El módulo del núcleo (el lado cliente de DER con su zod). */
const ZNucleo = z.object({
  url: z.string(),
  etag: z.string().optional(),
  bytes: z.number().optional(),
  der: z.string().optional(),
  zod: z.string().optional(),
});

/** El manifiesto completo. */
export const ZManifiesto = z.object({
  version: z.string(),
  generado: z.string().optional(),
  basePath: z.string().optional(),
  core: ZNucleo,
  modulos: z.array(ZModulo),
});

/** El manifiesto que devuelve el API. */
export type Manifiesto = z.infer<typeof ZManifiesto>;

/** Lo que devuelve el cargador: el núcleo y los clientes ya armados. */
export type Cargadores = {
  nucleo: Nucleo;
  dominio: Cliente;
  identity: Cliente;
  permisos: ClientePermisos;
};

/** Opciones del cargador de controllers. */
export type OpcionesCarga = {
  headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>);
  modulos?: string[];
};
