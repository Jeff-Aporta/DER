/**
 * Tipos, Zod y constantes del plugin de CARRITO: la venta que un asesor lleva en la conversacion con un cliente.
 *
 * Un carrito por cliente y conversacion, con sus lineas (el producto del catalogo, la cantidad, las notas o
 * personalizaciones, el precio y la promocion) y sus totales (subtotal, descuento y total). El carrito vive en tres
 * estados: `abierto` (lo negocia el asesor), `confirmado` (ya es una venta) y `cobrado` (el dinero entró).
 *
 *   car_carritos  (id, iapp, icliente, ichat, estado, moneda, subtotal, descuento, total, iusuario, notas, fhcre, fhmod)
 *   car_lineas    (id, iapp, icarrito, iproducto, nombre, cantidad, precio, descuento, total, notas, posicion, fhcre, fhmod)
 *
 * El DINERO son enteros en la unidad minima de la moneda (centavos): nunca decimales, para que el total sea el mismo
 * en todos los motores. El precio de una linea es el precio UNITARIO; su total es `precio * cantidad - descuento`.
 *
 * El plugin NO conoce el catalogo: consulta productos, costos y promociones a TRAVES del consumidor (los servicios
 * `producto`, `busqueda` y `promociones`), y si el consumidor no los da, el precio lo pone quien llama. El catalogo
 * vive en la app que consume el plugin.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { z } from "zod";

import type { FilaCreada, FilaId, McpPluginDef, ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ControladorTabla } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";

// ===================================================================================== constantes

/** Los estados de un carrito: se abre, se confirma y se cobra (en ese orden y sin volver atras). */
export const ESTADOS_CARRITO = ["abierto", "confirmado", "cobrado"] as const;

/** El estado de un carrito nuevo. */
export const ESTADO_CARRITO_ABIERTO = "abierto";

/** Los eventos del carrito que se avisan en vivo (por el WebSocket de DER). */
export const TIPOS_EVENTO_CARRITO = ["agregada", "modificada", "eliminada", "confirmado", "cobrado"] as const;

/** El tipo del aviso en vivo que publica este plugin (lo oye el CRM y la app del cliente). */
export const TIPO_AVISO_CARRITO = "carrito";

/** La moneda por defecto (la del consumidor si no dice otra). */
export const MONEDA_DEFECTO_CARRITO = "COP";

/** La cabecera que dice en que app se actua (la app de la peticion). */
export const CABECERA_APP_CARRITO = "x-app";

/** El limite de lineas de un carrito (un pedido no es un almacen). */
export const MAX_LINEAS_CARRITO = 200;

/** El limite de carritos que devuelve el listado. */
export const LIMITE_CARRITO = 100;

/** El limite de filas de una consulta (el maximo del motor). */
export const LIMITE_CONSULTA_CARRITO = 1000;

/** Las transiciones permitidas del estado de un carrito (un carrito cobrado no vuelve a abrirse). */
export const TRANSICIONES_CARRITO: Record<string, readonly string[]> = {
  abierto: ["confirmado"],
  confirmado: ["cobrado"],
  cobrado: [],
};

/** Los permisos del plugin: ver los carritos, editarlos, confirmarlos y cobrarlos. */
export const ACCIONES_CARRITO: { clave: string; grupo: string; descripcion: string }[] = [
  { clave: "carrito.ver", grupo: "carrito", descripcion: "Ver los carritos" },
  { clave: "carrito.editar", grupo: "carrito", descripcion: "Editar los carritos (agregar, modificar y quitar lineas)" },
  { clave: "carrito.confirmar", grupo: "carrito", descripcion: "Confirmar un carrito" },
  { clave: "carrito.cobrar", grupo: "carrito", descripcion: "Cobrar un carrito" },
];

/** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp`): consulta, edicion y cobro de carritos. */
export const MCP_CARRITO: McpPluginDef = {
  entidades: [],
  acciones: [],
  procedimientos: ["consultaCarrito", "listarCarritos", "agregarLinea", "modificarLinea", "quitarLinea", "confirmarCarrito", "cobrarCarrito", "buscarProductos"],
  descripciones: {
    consultaCarrito: "El carrito de un cliente o de una conversacion, con sus lineas y sus totales.",
    listarCarritos: "Los carritos de la app (por cliente, conversacion o estado).",
    agregarLinea: "Agrega una linea al carrito (producto, cantidad, notas, precio y promocion).",
    modificarLinea: "Modifica una linea del carrito (cantidad, precio, notas o descuento).",
    quitarLinea: "Quita una linea del carrito.",
    confirmarCarrito: "Confirma el carrito (deja de ser editable y pasa a venta).",
    cobrarCarrito: "Cobra el carrito (marca el dinero como recibido).",
    buscarProductos: "Consulta los productos del catalogo con su precio y sus promociones.",
  },
};

// ===================================================================================== tipos

/** Estado de un carrito. */
export type EstadoCarrito = (typeof ESTADOS_CARRITO)[number];

/** Tipo de evento del carrito (lo que se avisa en vivo). */
export type TipoEventoCarrito = (typeof TIPOS_EVENTO_CARRITO)[number];

/** Un carrito (fila de `car_carritos`). */
export type Carrito = FilaId & FilaCreada & { iapp: string; icliente: string | null; ichat: string | null; estado: EstadoCarrito; moneda: string; subtotal: number; descuento: number; total: number; iusuario: string | null; notas: string | null; fhmod: string | null };

/** Una linea del carrito (fila de `car_lineas`): el producto del catalogo con su precio y su promocion. */
export type LineaCarrito = FilaId & FilaCreada & { iapp: string; icarrito: string; iproducto: string; nombre: string; cantidad: number; precio: number; descuento: number; total: number; notas: string | null; posicion: number; fhmod: string | null };

/** El carrito con sus lineas y sus totales (lo que ve el asesor y el cliente). */
export type DetalleCarrito = { carrito: Carrito; lineas: LineaCarrito[] };

/** Un producto del catalogo (lo que el consumidor responde a la consulta de productos). */
export type ProductoCarrito = { id: string; nombre: string; precio: number; moneda?: string; promociones?: PromocionCarrito[] };

/** Una promocion aplicable a un producto (la aplica el consumidor; el plugin la resta de la linea). */
export type PromocionCarrito = { nombre: string; porcentaje?: number; monto?: number };

/** El evento del carrito que se avisa en vivo. */
export type EventoCarrito = { tipo: TipoEventoCarrito; id: string; ichat: string | null; icliente: string | null; estado: EstadoCarrito; total: number };

/** La sala de avisos en vivo (el WebSocket de DER): solo la forma que el plugin necesita (`publicar`). */
export type SalaCarrito = { publicar(d: { tipo: string; para?: string[] | "todos"; datos: Record<string, unknown> }): void };

/** El servicio `producto`: el precio y el nombre de un producto del catalogo (lo da el consumidor). */
export type ServicioProducto = (iapp: string, iproducto: string) => Promise<ProductoCarrito | null> | ProductoCarrito | null;

/** El servicio `busqueda`: los productos del catalogo que casan con una busqueda (lo da el consumidor). */
export type ServicioBusqueda = (iapp: string, q: string, limite: number) => Promise<ProductoCarrito[]> | ProductoCarrito[];

/** El servicio `promociones`: las promociones que apliquen a un producto (lo da el consumidor). */
export type ServicioPromociones = (iapp: string, iproducto: string) => Promise<PromocionCarrito[]> | PromocionCarrito[];

/** El servicio `alCambio`: el aviso de cada cambio del carrito (lo que hace el consumidor con el). */
export type ServicioCambio = (evento: EventoCarrito, detalle: DetalleCarrito) => Promise<void> | void;

/** Los servicios del consumidor (los que falten, no se usan). */
export type CarritoServicios = { producto?: ServicioProducto; busqueda?: ServicioBusqueda; promociones?: ServicioPromociones; sala?: SalaCarrito; alCambio?: ServicioCambio };

/** La configuracion del plugin: la moneda por defecto de sus carritos. */
export type CarritoConfig = { moneda?: string };

/** Lo que la logica necesita: las dos tablas con filas planas, la configuracion y los servicios del consumidor. */
export type ContextoCarrito = { carritos: ControladorTabla; lineas: ControladorTabla; cfg: CarritoConfig; servicios: CarritoServicios };

/** La entrada de una linea nueva (la que agrega el asesor o la app del cliente). */
export type AgregarLinea = { icliente?: string; ichat?: string; iproducto: string; nombre?: string; cantidad: number; precio?: number; notas?: string };

/** La modificacion de una linea (lo que cambia: cantidad, precio, notas o descuento). */
export type ModificarLinea = { id: string; cantidad?: number; precio?: number; notas?: string; descuento?: number };

/** La Quit: la linea que se quita del carrito. */
export type QuitarLinea = { id: string };

/** La transicion de un carrito (confirmar o cobrar). */
export type TransicionCarrito = { id: string; iusuario?: string };

/** Los filtros de la consulta de carritos. */
export type FiltrosCarrito = { icliente?: string; ichat?: string; estado?: EstadoCarrito };

/** Los filtros de la busqueda de productos del catalogo. */
export type FiltrosProductos = { q?: string; limite?: number };

/** Verbos de server del plugin armado. */
export type VerbosCarrito = { consultaCarrito(iapp: string, filtros: FiltrosCarrito): Promise<DetalleCarrito | null>; listarCarritos(iapp: string, filtros: FiltrosCarrito, limite?: number): Promise<Carrito[]>; agregarLinea(iapp: string, input: AgregarLinea, iusuario?: string): Promise<DetalleCarrito>; modificarLinea(iapp: string, input: ModificarLinea): Promise<DetalleCarrito>; quitarLinea(iapp: string, input: QuitarLinea): Promise<DetalleCarrito>; confirmarCarrito(iapp: string, input: TransicionCarrito): Promise<Carrito>; cobrarCarrito(iapp: string, input: TransicionCarrito): Promise<Carrito>; buscarProductos(iapp: string, filtros: FiltrosProductos): Promise<ProductoCarrito[]> };

// ===================================================================================== zod

const id = z.string().min(1).max(40);

/** Zod de la entrada de una linea. */
export const ZAgregarLinea: ZodOf<AgregarLinea> = z.strictObject({ icliente: z.string().max(40).optional(), ichat: z.string().max(40).optional(), iproducto: id, nombre: z.string().max(160).optional(), cantidad: z.number().int().min(1).max(9999), precio: z.number().int().min(0).optional(), notas: z.string().max(2000).optional() });

/** Zod de la modificacion de una linea. */
export const ZModificarLinea: ZodOf<ModificarLinea> = z.strictObject({ id, cantidad: z.number().int().min(1).max(9999).optional(), precio: z.number().int().min(0).optional(), notas: z.string().max(2000).optional(), descuento: z.number().int().min(0).optional() });

/** Zod de la linea que se quita. */
export const ZQuitarLinea: ZodOf<QuitarLinea> = z.strictObject({ id });

/** Zod de la transicion de un carrito (confirmar o cobrar). */
export const ZTransicionCarrito: ZodOf<TransicionCarrito> = z.strictObject({ id, iusuario: z.string().max(120).optional() });

/** Zod de los filtros de la busqueda de productos. */
export const ZFiltrosProductos: ZodOf<FiltrosProductos> = z.strictObject({ q: z.string().max(120).optional(), limite: z.number().int().min(1).max(100).optional() });
