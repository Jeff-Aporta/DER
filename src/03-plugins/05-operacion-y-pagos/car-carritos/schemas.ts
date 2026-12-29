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
export const CART_STATES = ["abierto", "confirmado", "cobrado"] as const;

/** El estado de un carrito nuevo. */
export const CART_STATE_OPEN = "abierto";

/** Los eventos del carrito que se avisan en vivo (por el WebSocket de DER). */
const CART_EVENT_TYPES = ["agregada", "modificada", "eliminada", "confirmado", "cobrado"] as const;

/** El tipo del aviso en vivo que publica este plugin (lo oye el CRM y la app del cliente). */
export const CART_LIVE_EVENT = "carrito";

/** La moneda por defecto (la del consumidor si no dice otra). */
export const DEFAULT_CURRENCY = "COP";

/** La cabecera que dice en que app se actua (la app de la peticion). */
export const APP_HEADER_NAME = "x-app";

/** El limite de lineas de un carrito (un pedido no es un almacen). */
export const MAX_CART_LINES = 200;

/** El limite de carritos que devuelve el listado. */
export const CART_LIST_LIMIT = 100;

/** El limite de filas de una consulta (el maximo del motor). */
export const QUERY_ROW_LIMIT = 1000;

/** Las transiciones permitidas del estado de un carrito (un carrito cobrado no vuelve a abrirse). */
export const CART_TRANSITIONS: Record<string, readonly string[]> = {
  abierto: ["confirmado"],
  confirmado: ["cobrado"],
  cobrado: [],
};

/** Los permisos del plugin: ver los carritos, editarlos, confirmarlos y cobrarlos. */
export const CART_ACTIONS: { clave: string; grupo: string; descripcion: string }[] = [
  { clave: "carrito.ver", grupo: "carrito", descripcion: "Ver los carritos" },
  { clave: "carrito.editar", grupo: "carrito", descripcion: "Editar los carritos (agregar, modificar y quitar lineas)" },
  { clave: "carrito.confirmar", grupo: "carrito", descripcion: "Confirmar un carrito" },
  { clave: "carrito.cobrar", grupo: "carrito", descripcion: "Cobrar un carrito" },
];

/** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp`): consulta, edicion y cobro de carritos. */
export const MCP_CART: McpPluginDef = {
  entidades: [],
  acciones: [],
  procedimientos: ["getCart", "listCarts", "addLine", "updateLine", "removeLine", "confirmCart", "chargeCart", "searchProducts"],
  descripciones: {
    getCart: "El carrito de un cliente o de una conversacion, con sus lineas y sus totales.",
    listCarts: "Los carritos de la app (por cliente, conversacion o estado).",
    addLine: "Agrega una linea al carrito (producto, cantidad, notas, precio y promocion).",
    updateLine: "Modifica una linea del carrito (cantidad, precio, notas o descuento).",
    removeLine: "Quita una linea del carrito.",
    confirmCart: "Confirma el carrito (deja de ser editable y pasa a venta).",
    chargeCart: "Cobra el carrito (marca el dinero como recibido).",
    searchProducts: "Consulta los productos del catalogo con su precio y sus promociones.",
  },
  fichas: {
    addLine: { resumen: "Agregar {cantidad} de {nombre} al carrito" },
    updateLine: { resumen: "Cambiar la línea {id} del carrito" },
    removeLine: { resumen: "Quitar la línea {id} del carrito" },
    confirmCart: { resumen: "Confirmar el carrito {id}: ya no se podrá editar", delicada: true },
    chargeCart: { resumen: "Marcar como cobrado el carrito {id}", delicada: true },
  },
};

// ===================================================================================== tipos

/** Estado de un carrito. */
export type CartState = (typeof CART_STATES)[number];

/** Tipo de evento del carrito (lo que se avisa en vivo). */
export type CartEventType = (typeof CART_EVENT_TYPES)[number];

/** Un carrito (fila de `car_carritos`). */
export type Cart = FilaId & FilaCreada & { iapp: string; icliente: string | null; ichat: string | null; estado: CartState; moneda: string; subtotal: number; descuento: number; total: number; iusuario: string | null; notas: string | null; fhmod: string | null };

/** Una linea del carrito (fila de `car_lineas`): el producto del catalogo con su precio y su promocion. */
export type CartLine = FilaId & FilaCreada & { iapp: string; icarrito: string; iproducto: string; nombre: string; cantidad: number; precio: number; descuento: number; total: number; notas: string | null; posicion: number; fhmod: string | null };

/** El carrito con sus lineas y sus totales (lo que ve el asesor y el cliente). */
export type CartDetail = { carrito: Cart; lineas: CartLine[] };

/** Un producto del catalogo (lo que el consumidor responde a la consulta de productos). */
export type CatalogProduct = { id: string; nombre: string; precio: number; moneda?: string; promociones?: CatalogPromotion[] };

/** Una promocion aplicable a un producto (la aplica el consumidor; el plugin la resta de la linea). */
export type CatalogPromotion = { nombre: string; porcentaje?: number; monto?: number };

/** El evento del carrito que se avisa en vivo. */
export type CartEvent = { tipo: CartEventType; id: string; ichat: string | null; icliente: string | null; estado: CartState; total: number };

/** La sala de avisos en vivo (el WebSocket de DER): solo la forma que el plugin necesita (`publicar`). */
export type LiveRoom = { publicar(d: { tipo: string; para?: string[] | "todos"; datos: Record<string, unknown> }): void };

/** El servicio `producto`: el precio y el nombre de un producto del catalogo (lo da el consumidor). */
export type ProductLookup = (iapp: string, iproducto: string) => Promise<CatalogProduct | null> | CatalogProduct | null;

/** El servicio `busqueda`: los productos del catalogo que casan con una busqueda (lo da el consumidor). */
export type ProductSearch = (iapp: string, q: string, limite: number) => Promise<CatalogProduct[]> | CatalogProduct[];

/** El servicio `promociones`: las promociones que apliquen a un producto (lo da el consumidor). */
export type PromotionLookup = (iapp: string, iproducto: string) => Promise<CatalogPromotion[]> | CatalogPromotion[];

/** El servicio `alCambio`: el aviso de cada cambio del carrito (lo que hace el consumidor con el). */
export type ChangeListener = (evento: CartEvent, detalle: CartDetail) => Promise<void> | void;

/** Los servicios del consumidor (los que falten, no se usan). */
export type CartServices = { producto?: ProductLookup; busqueda?: ProductSearch; promociones?: PromotionLookup; sala?: LiveRoom; alCambio?: ChangeListener };

/** La configuracion del plugin: la moneda por defecto de sus carritos. */
export type CartConfig = { moneda?: string };

/** Lo que la logica necesita: las dos tablas con filas planas, la configuracion y los servicios del consumidor. */
export type CartContext = { carritos: ControladorTabla; lineas: ControladorTabla; cfg: CartConfig; servicios: CartServices };

/** La entrada de una linea nueva (la que agrega el asesor o la app del cliente). */
export type AddLineInput = { icliente?: string; ichat?: string; iproducto: string; nombre?: string; cantidad: number; precio?: number; notas?: string };

/** La modificacion de una linea (lo que cambia: cantidad, precio, notas o descuento). */
export type UpdateLineInput = { id: string; cantidad?: number; precio?: number; notas?: string; descuento?: number };

/** La entrada de la linea que se quita del carrito. */
export type RemoveLineInput = { id: string };

/** La transicion de un carrito (confirmar o cobrar). */
export type CartTransitionInput = { id: string; iusuario?: string };

/** Los filtros de la consulta de carritos. */
export type CartFilters = { icliente?: string; ichat?: string; estado?: CartState };

/** Los filtros de la busqueda de productos del catalogo. */
export type ProductFilters = { q?: string; limite?: number };

/** Verbos de server del plugin armado. */
export type CartVerbs = { getCart(iapp: string, filters: CartFilters): Promise<CartDetail | null>; listCarts(iapp: string, filters: CartFilters, limit?: number): Promise<Cart[]>; addLine(iapp: string, input: AddLineInput, iusuario?: string): Promise<CartDetail>; updateLine(iapp: string, input: UpdateLineInput): Promise<CartDetail>; removeLine(iapp: string, input: RemoveLineInput): Promise<CartDetail>; confirmCart(iapp: string, input: CartTransitionInput): Promise<Cart>; chargeCart(iapp: string, input: CartTransitionInput): Promise<Cart>; searchProducts(iapp: string, filters: ProductFilters): Promise<CatalogProduct[]> };

// ===================================================================================== zod

const id = z.string().min(1).max(40);

/** Zod de la entrada de una linea. */
export const ZAddLineInput: ZodOf<AddLineInput> = z.strictObject({ icliente: z.string().max(40).optional(), ichat: z.string().max(40).optional(), iproducto: id, nombre: z.string().max(160).optional(), cantidad: z.number().int().min(1).max(9999), precio: z.number().int().min(0).optional(), notas: z.string().max(2000).optional() });

/** Zod de la modificacion de una linea. */
export const ZUpdateLineInput: ZodOf<UpdateLineInput> = z.strictObject({ id, cantidad: z.number().int().min(1).max(9999).optional(), precio: z.number().int().min(0).optional(), notas: z.string().max(2000).optional(), descuento: z.number().int().min(0).optional() });

/** Zod de la linea que se quita. */
export const ZRemoveLineInput: ZodOf<RemoveLineInput> = z.strictObject({ id });

/** Zod de la transicion de un carrito (confirmar o cobrar). */
export const ZCartTransitionInput: ZodOf<CartTransitionInput> = z.strictObject({ id, iusuario: z.string().max(120).optional() });

/** Zod de los filtros de la busqueda de productos. */
export const ZProductFilters: ZodOf<ProductFilters> = z.strictObject({ q: z.string().max(120).optional(), limite: z.number().int().min(1).max(100).optional() });
