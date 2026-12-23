/**
 * fns/logica.ts (plugin `carritos`) — las OPERACIONES del plugin sobre sus dos tablas (carritos y lineas): abrir el
 * carrito de un cliente o de una conversacion, agregar, modificar y quitar lineas, confirmar y cobrar, y consultar los
 * productos del catalogo con sus promociones.
 *
 * - El AISLAMIENTO: todo se filtra por `iapp`; un carrito de otra app es 404 (nunca se distingue).
 * - Los TOTALES los calcula el SERVER: el precio y la cantidad los pone la linea, y el carrito guarda el subtotal, el
 *   descuento y el total ya sumados (nadie los recalcula en el frente).
 * - El CATALOGO lo consulta el plugin a TRAVES del consumidor (los servicios `producto`, `busqueda` y `promociones`):
 *   si no estan, el precio lo pone quien llama. El plugin nunca conoce el catalogo.
 * - Cada cambio deja un AVISO en vivo (el WebSocket de DER) y se lo pasa al consumidor (`alCambio`).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import type { z } from "zod";
import { NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { AddLineInput, Cart, CartContext, CartDetail, CartEvent, CartFilters, CartLine, CartState, CartTransitionInput, CatalogProduct, CatalogPromotion, ProductFilters, RemoveLineInput, UpdateLineInput } from "../schemas.ts";
import { CART_LIVE_EVENT, CART_LIST_LIMIT, CART_STATE_OPEN, CART_STATES, DEFAULT_CURRENCY, MAX_CART_LINES, QUERY_ROW_LIMIT, ZAddLineInput, ZCartTransitionInput, ZRemoveLineInput, ZUpdateLineInput } from "../schemas.ts";
import { discountOfPromotions, nowIso, validTransition } from "./reglas.ts";

/** El mensaje de un error de Zod (el primer problema, con su camino). */
function messageOf(e: z.ZodError): string {
  const i = e.issues[0];
  if (!i) return "Datos inválidos";
  const path = i.path.length > 1 ? `${i.path.join(".")}: ` : "";
  return path + i.message;
}

/** Valida con un Zod y lanza 400 con el detalle. */
function validated<T>(zod: ZodOf<T>, v: unknown): T {
  const r = zod.safeParse(v);
  if (!r.success) throw new ValidationError(messageOf(r.error));
  return r.data as T;
}

/** Un texto de una celda que puede venir vacio. */
function textOrNull(row: Record<string, unknown>, key: string): string | null {
  const v = row[key];
  if (v === null || v === undefined || v === "") return null;
  return String(v);
}

/** El estado de una fila del carrito (si no se reconoce, el carrito esta abierto). */
function stateOf(row: Record<string, unknown>): CartState {
  const v = String(row["estado"] ?? CART_STATE_OPEN);
  const found = CART_STATES.find((s) => s === v);
  return found ?? CART_STATE_OPEN;
}

/** La fila del carrito, con sus tipos. */
function cartOf(row: Record<string, unknown>): Cart {
  return {
    id: String(row["id"] ?? ""),
    iapp: String(row["iapp"] ?? ""),
    icliente: textOrNull(row, "icliente"),
    ichat: textOrNull(row, "ichat"),
    estado: stateOf(row),
    moneda: String(row["moneda"] ?? DEFAULT_CURRENCY),
    subtotal: Number(row["subtotal"] ?? 0),
    descuento: Number(row["descuento"] ?? 0),
    total: Number(row["total"] ?? 0),
    iusuario: textOrNull(row, "iusuario"),
    notas: textOrNull(row, "notas"),
    fhcre: String(row["fhcre"] ?? ""),
    fhmod: textOrNull(row, "fhmod"),
  };
}

/** La fila de la linea, con sus tipos. */
function lineOf(row: Record<string, unknown>): CartLine {
  return {
    id: String(row["id"] ?? ""),
    iapp: String(row["iapp"] ?? ""),
    icarrito: String(row["icarrito"] ?? ""),
    iproducto: String(row["iproducto"] ?? ""),
    nombre: String(row["nombre"] ?? ""),
    cantidad: Number(row["cantidad"] ?? 0),
    precio: Number(row["precio"] ?? 0),
    descuento: Number(row["descuento"] ?? 0),
    total: Number(row["total"] ?? 0),
    notas: textOrNull(row, "notas"),
    posicion: Number(row["posicion"] ?? 0),
    fhcre: String(row["fhcre"] ?? ""),
    fhmod: textOrNull(row, "fhmod"),
  };
}

/** El carrito por su id (si no es de la app, no existe). */
async function cartById(ctx: CartContext, iapp: string, id: string): Promise<Cart | null> {
  const row = await ctx.carritos.get({ id });
  if (!row) return null;
  const cart = cartOf(row);
  if (cart.iapp !== iapp) return null;
  return cart;
}

/** Las lineas del carrito, en el orden en que se agregaron. */
async function linesOf(ctx: CartContext, icarrito: string): Promise<CartLine[]> {
  const rows = await ctx.lineas.query({ where: { icarrito }, orderBy: ["posicion", "fhcre"], pageSize: QUERY_ROW_LIMIT });
  return rows.map((r) => lineOf(r));
}

/** El carrito con sus lineas. */
async function detailOf(ctx: CartContext, cart: Cart): Promise<CartDetail> {
  return { carrito: cart, lineas: await linesOf(ctx, cart.id) };
}

/** Los carritos de la app que casan con los filtros (el mas reciente primero). */
export async function listCarts(ctx: CartContext, iapp: string, filters: CartFilters = {}, limit = CART_LIST_LIMIT): Promise<Cart[]> {
  const where: Record<string, unknown> = { iapp };
  if (filters.ichat) where["ichat"] = filters.ichat;
  if (filters.icliente) where["icliente"] = filters.icliente;
  if (filters.estado) where["estado"] = filters.estado;
  const rows = await ctx.carritos.query({ where, orderBy: ["-fhcre"], pageSize: Math.max(1, Math.min(CART_LIST_LIMIT, limit)) });
  return rows.map((r) => cartOf(r));
}

/** El carrito de un cliente o de una conversacion (el mas reciente; el abierto tiene prioridad). */
export async function getCart(ctx: CartContext, iapp: string, filters: CartFilters): Promise<CartDetail | null> {
  const where: Record<string, unknown> = { iapp };
  if (filters.ichat) where["ichat"] = filters.ichat;
  if (filters.icliente) where["icliente"] = filters.icliente;
  if (!filters.ichat && !filters.icliente) return null;
  const rows = await ctx.carritos.query({ where, orderBy: ["-fhcre"], pageSize: CART_LIST_LIMIT });
  const carts = rows.map((r) => cartOf(r));
  const open = carts.find((c) => c.estado === CART_STATE_OPEN);
  const chosen = open ?? carts[0];
  if (!chosen) return null;
  return await detailOf(ctx, chosen);
}

/** El carrito abierto de un cliente o de una conversacion (o null si no hay). */
async function openCartOf(ctx: CartContext, iapp: string, ichat: string | null, icliente: string | null): Promise<Cart | null> {
  const where: Record<string, unknown> = { iapp, estado: CART_STATE_OPEN };
  if (ichat) where["ichat"] = ichat;
  if (icliente) where["icliente"] = icliente;
  const rows = await ctx.carritos.query({ where, orderBy: ["-fhcre"], pageSize: 1 });
  const row = rows[0];
  if (!row) return null;
  return cartOf(row);
}

/** Abre un carrito nuevo para el cliente o la conversacion. */
async function openCart(ctx: CartContext, iapp: string, ichat: string | null, icliente: string | null, iusuario: string | null): Promise<Cart> {
  const created = await ctx.carritos.post({
    iapp,
    icliente,
    ichat,
    estado: CART_STATE_OPEN,
    moneda: ctx.cfg.moneda ?? DEFAULT_CURRENCY,
    subtotal: 0,
    descuento: 0,
    total: 0,
    iusuario,
    notas: null,
    fhcre: nowIso(),
    fhmod: null,
  });
  return cartOf(created);
}

/** Guarda los cambios de una fila (la mezcla con lo que habia) y devuelve la fila final. */
async function save(ctx: CartContext, table: "carritos" | "lineas", pk: Record<string, unknown>, data: Record<string, unknown>): Promise<Record<string, unknown>> {
  const previous = await ctx[table].get(pk);
  const final = { ...(previous ?? {}), ...data, ...pk };
  if (previous) await ctx[table].put(final);
  else await ctx[table].post(final);
  return final;
}

/** El precio y el nombre de un producto (del catalogo del consumidor, o los que trae la llamada). */
async function productOf(ctx: CartContext, iapp: string, iproducto: string, name: string | undefined, price: number | undefined): Promise<{ nombre: string; precio: number }> {
  const service = ctx.servicios.producto;
  if (service) {
    const product = await service(iapp, iproducto);
    if (product) return { nombre: product.nombre, precio: product.precio };
  }
  if (price === undefined) throw new ValidationError("Falta el precio del producto: el consumidor no da catalogo");
  return { nombre: name ?? iproducto, precio: price };
}

/** Las promociones que apliquen a un producto (las da el consumidor; si no, ninguna). */
async function promotionsOf(ctx: CartContext, iapp: string, iproducto: string): Promise<CatalogPromotion[]> {
  const service = ctx.servicios.promociones;
  if (!service) return [];
  return await service(iapp, iproducto);
}

/** Recalcula los totales del carrito con sus lineas y los guarda. */
async function recalculate(ctx: CartContext, cart: Cart): Promise<Cart> {
  const lines = await linesOf(ctx, cart.id);
  let subtotal = 0;
  let discount = 0;
  for (const l of lines) {
    subtotal += l.precio * l.cantidad;
    discount += l.descuento;
  }
  const amount = subtotal - discount;
  const saved = cartOf(await save(ctx, "carritos", { id: cart.id }, { subtotal, descuento: discount, total: amount, fhmod: nowIso() }));
  return saved;
}

/** Avisa del cambio: al consumidor (`alCambio`) y a los que estan conectados (el WebSocket de DER). */
async function publishEvent(ctx: CartContext, type: CartEvent["tipo"], detail: CartDetail): Promise<void> {
  const event: CartEvent = { tipo: type, id: detail.carrito.id, ichat: detail.carrito.ichat, icliente: detail.carrito.icliente, estado: detail.carrito.estado, total: detail.carrito.total };
  await ctx.servicios.alCambio?.(event, detail);
  ctx.servicios.sala?.publicar({ tipo: CART_LIVE_EVENT, para: "todos", datos: { evento: event } });
}

/** Agrega una linea al carrito del cliente o de la conversacion (y lo abre si no habia). */
export async function addLine(ctx: CartContext, iapp: string, entry: AddLineInput, iusuario?: string): Promise<CartDetail> {
  const d = validated<AddLineInput>(ZAddLineInput, entry);
  const ichat = d.ichat ?? null;
  const icliente = d.icliente ?? null;
  if (!ichat && !icliente) throw new ValidationError("El carrito necesita el cliente o la conversacion");
  let cart = await openCartOf(ctx, iapp, ichat, icliente);
  if (!cart) cart = await openCart(ctx, iapp, ichat, icliente, iusuario ?? null);
  const lines = await linesOf(ctx, cart.id);
  if (lines.length >= MAX_CART_LINES) throw new ValidationError(`El carrito no admite mas de ${MAX_CART_LINES} lineas`);
  const product = await productOf(ctx, iapp, d.iproducto, d.nombre, d.precio);
  const gross = product.precio * d.cantidad;
  const promotions = await promotionsOf(ctx, iapp, d.iproducto);
  const discount = discountOfPromotions(promotions, gross);
  await ctx.lineas.post({
    iapp,
    icarrito: cart.id,
    iproducto: d.iproducto,
    nombre: product.nombre,
    cantidad: d.cantidad,
    precio: product.precio,
    descuento: discount,
    total: gross - discount,
    notas: d.notas ?? null,
    posicion: lines.length + 1,
    fhcre: nowIso(),
    fhmod: null,
  });
  const saved = await recalculate(ctx, cart);
  const detail = await detailOf(ctx, saved);
  await publishEvent(ctx, "agregada", detail);
  return detail;
}

/** Modifica una linea del carrito (solo mientras esta abierto). */
export async function updateLine(ctx: CartContext, iapp: string, entry: UpdateLineInput): Promise<CartDetail> {
  const d = validated<UpdateLineInput>(ZUpdateLineInput, entry);
  const row = await ctx.lineas.get({ id: d.id });
  if (!row) throw new NotFoundError("Esa linea no existe");
  const line = lineOf(row);
  if (line.iapp !== iapp) throw new NotFoundError("Esa linea no existe");
  const cart = await cartById(ctx, iapp, line.icarrito);
  if (!cart) throw new NotFoundError("Ese carrito no existe");
  if (cart.estado !== CART_STATE_OPEN) throw new ValidationError("El carrito ya no se puede editar");
  const qty = d.cantidad ?? line.cantidad;
  const unitPrice = d.precio ?? line.precio;
  const gross = unitPrice * qty;
  const discount = d.descuento ?? line.descuento;
  await ctx.lineas.put({ ...row, cantidad: qty, precio: unitPrice, descuento: discount, total: gross - discount, notas: d.notas ?? line.notas, fhmod: nowIso() });
  const saved = await recalculate(ctx, cart);
  const detail = await detailOf(ctx, saved);
  await publishEvent(ctx, "modificada", detail);
  return detail;
}

/** Quita una linea del carrito (solo mientras esta abierto). */
export async function removeLine(ctx: CartContext, iapp: string, entry: RemoveLineInput): Promise<CartDetail> {
  const d = validated<RemoveLineInput>(ZRemoveLineInput, entry);
  const row = await ctx.lineas.get({ id: d.id });
  if (!row) throw new NotFoundError("Esa linea no existe");
  const line = lineOf(row);
  if (line.iapp !== iapp) throw new NotFoundError("Esa linea no existe");
  const cart = await cartById(ctx, iapp, line.icarrito);
  if (!cart) throw new NotFoundError("Ese carrito no existe");
  if (cart.estado !== CART_STATE_OPEN) throw new ValidationError("El carrito ya no se puede editar");
  await ctx.lineas.delete({ id: line.id });
  const saved = await recalculate(ctx, cart);
  const detail = await detailOf(ctx, saved);
  await publishEvent(ctx, "eliminada", detail);
  return detail;
}

/** Mueve el carrito de estado (confirmar o cobrar) y avisa del cambio. */
async function transition(ctx: CartContext, iapp: string, entry: CartTransitionInput, to: CartState): Promise<Cart> {
  const d = validated<CartTransitionInput>(ZCartTransitionInput, entry);
  const cart = await cartById(ctx, iapp, d.id);
  if (!cart) throw new NotFoundError("Ese carrito no existe");
  if (!validTransition(cart.estado, to)) throw new ValidationError(`No se puede pasar de «${cart.estado}» a «${to}»`);
  if (to === "confirmado") {
    const lines = await linesOf(ctx, cart.id);
    if (!lines.length) throw new ValidationError("El carrito no tiene lineas");
  }
  const saved = cartOf(await save(ctx, "carritos", { id: cart.id }, { estado: to, iusuario: d.iusuario ?? cart.iusuario, fhmod: nowIso() }));
  const detail = await detailOf(ctx, saved);
  await publishEvent(ctx, to === "confirmado" ? "confirmado" : "cobrado", detail);
  return saved;
}

/** Confirma el carrito: deja de ser editable y pasa a ser una venta. */
export async function confirmCart(ctx: CartContext, iapp: string, entry: CartTransitionInput): Promise<Cart> {
  return await transition(ctx, iapp, entry, "confirmado");
}

/** Cobra el carrito: el dinero entro. */
export async function chargeCart(ctx: CartContext, iapp: string, entry: CartTransitionInput): Promise<Cart> {
  return await transition(ctx, iapp, entry, "cobrado");
}

/** Los productos del catalogo con su precio y sus promociones (los consulta el consumidor). */
export async function searchProducts(ctx: CartContext, iapp: string, filters: ProductFilters): Promise<CatalogProduct[]> {
  const search = ctx.servicios.busqueda;
  if (!search) return [];
  const limit = Math.max(1, Math.min(100, filters.limite ?? 50));
  const products = await search(iapp, filters.q ?? "", limit);
  const found: CatalogProduct[] = [];
  for (const p of products) {
    const promotions = await promotionsOf(ctx, iapp, p.id);
    found.push({ ...p, promociones: promotions });
  }
  return found;
}
