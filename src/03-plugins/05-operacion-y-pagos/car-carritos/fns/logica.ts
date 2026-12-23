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
import type { AgregarLinea, Carrito, ContextoCarrito, DetalleCarrito, EstadoCarrito, EventoCarrito, FiltrosCarrito, FiltrosProductos, LineaCarrito, ModificarLinea, ProductoCarrito, PromocionCarrito, QuitarLinea, TransicionCarrito } from "../schemas.ts";
import { ESTADOS_CARRITO, ESTADO_CARRITO_ABIERTO, LIMITE_CARRITO, LIMITE_CONSULTA_CARRITO, MAX_LINEAS_CARRITO, MONEDA_DEFECTO_CARRITO, TIPO_AVISO_CARRITO, ZAgregarLinea, ZModificarLinea, ZQuitarLinea, ZTransicionCarrito } from "../schemas.ts";
import { ahora, descuentoDePromocion, transicionValida } from "./reglas.ts";

/** El mensaje de un error de Zod (el primer problema, con su camino). */
function mensajeDe(e: z.ZodError): string {
  const i = e.issues[0];
  if (!i) return "Datos inválidos";
  const path = i.path.length > 1 ? `${i.path.join(".")}: ` : "";
  return path + i.message;
}

/** Valida con un Zod y lanza 400 con el detalle. */
function validado<T>(zod: ZodOf<T>, v: unknown): T {
  const r = zod.safeParse(v);
  if (!r.success) throw new ValidationError(mensajeDe(r.error));
  return r.data as T;
}

/** Un texto de una celda que puede venir vacio. */
function texto(fila: Record<string, unknown>, clave: string): string | null {
  const v = fila[clave];
  if (v === null || v === undefined || v === "") return null;
  return String(v);
}

/** El estado de una fila del carrito (si no se reconoce, el carrito esta abierto). */
function estadoDe(fila: Record<string, unknown>): EstadoCarrito {
  const v = String(fila["estado"] ?? ESTADO_CARRITO_ABIERTO);
  const encontrado = ESTADOS_CARRITO.find((e) => e === v);
  return encontrado ?? ESTADO_CARRITO_ABIERTO;
}

/** La fila del carrito, con sus tipos. */
function carritoDe(fila: Record<string, unknown>): Carrito {
  return {
    id: String(fila["id"] ?? ""),
    iapp: String(fila["iapp"] ?? ""),
    icliente: texto(fila, "icliente"),
    ichat: texto(fila, "ichat"),
    estado: estadoDe(fila),
    moneda: String(fila["moneda"] ?? MONEDA_DEFECTO_CARRITO),
    subtotal: Number(fila["subtotal"] ?? 0),
    descuento: Number(fila["descuento"] ?? 0),
    total: Number(fila["total"] ?? 0),
    iusuario: texto(fila, "iusuario"),
    notas: texto(fila, "notas"),
    fhcre: String(fila["fhcre"] ?? ""),
    fhmod: texto(fila, "fhmod"),
  };
}

/** La fila de la linea, con sus tipos. */
function lineaDe(fila: Record<string, unknown>): LineaCarrito {
  return {
    id: String(fila["id"] ?? ""),
    iapp: String(fila["iapp"] ?? ""),
    icarrito: String(fila["icarrito"] ?? ""),
    iproducto: String(fila["iproducto"] ?? ""),
    nombre: String(fila["nombre"] ?? ""),
    cantidad: Number(fila["cantidad"] ?? 0),
    precio: Number(fila["precio"] ?? 0),
    descuento: Number(fila["descuento"] ?? 0),
    total: Number(fila["total"] ?? 0),
    notas: texto(fila, "notas"),
    posicion: Number(fila["posicion"] ?? 0),
    fhcre: String(fila["fhcre"] ?? ""),
    fhmod: texto(fila, "fhmod"),
  };
}

/** El carrito por su id (si no es de la app, no existe). */
async function carritoPorId(ctx: ContextoCarrito, iapp: string, id: string): Promise<Carrito | null> {
  const fila = await ctx.carritos.get({ id });
  if (!fila) return null;
  const carrito = carritoDe(fila);
  if (carrito.iapp !== iapp) return null;
  return carrito;
}

/** Las lineas del carrito, en el orden en que se agregaron. */
async function lineasDe(ctx: ContextoCarrito, icarrito: string): Promise<LineaCarrito[]> {
  const filas = await ctx.lineas.query({ where: { icarrito }, orderBy: ["posicion", "fhcre"], pageSize: LIMITE_CONSULTA_CARRITO });
  return filas.map((f) => lineaDe(f));
}

/** El carrito con sus lineas. */
async function detalleDe(ctx: ContextoCarrito, carrito: Carrito): Promise<DetalleCarrito> {
  return { carrito, lineas: await lineasDe(ctx, carrito.id) };
}

/** Los carritos de la app que casan con los filtros (el mas reciente primero). */
export async function listarCarritos(ctx: ContextoCarrito, iapp: string, filtros: FiltrosCarrito = {}, limite = LIMITE_CARRITO): Promise<Carrito[]> {
  const where: Record<string, unknown> = { iapp };
  if (filtros.ichat) where["ichat"] = filtros.ichat;
  if (filtros.icliente) where["icliente"] = filtros.icliente;
  if (filtros.estado) where["estado"] = filtros.estado;
  const filas = await ctx.carritos.query({ where, orderBy: ["-fhcre"], pageSize: Math.max(1, Math.min(LIMITE_CARRITO, limite)) });
  return filas.map((f) => carritoDe(f));
}

/** El carrito de un cliente o de una conversacion (el mas reciente; el abierto tiene prioridad). */
export async function consultaCarrito(ctx: ContextoCarrito, iapp: string, filtros: FiltrosCarrito): Promise<DetalleCarrito | null> {
  const where: Record<string, unknown> = { iapp };
  if (filtros.ichat) where["ichat"] = filtros.ichat;
  if (filtros.icliente) where["icliente"] = filtros.icliente;
  if (!filtros.ichat && !filtros.icliente) return null;
  const filas = await ctx.carritos.query({ where, orderBy: ["-fhcre"], pageSize: LIMITE_CARRITO });
  const carritos = filas.map((f) => carritoDe(f));
  const abierto = carritos.find((c) => c.estado === ESTADO_CARRITO_ABIERTO);
  const elegido = abierto ?? carritos[0];
  if (!elegido) return null;
  return await detalleDe(ctx, elegido);
}

/** El carrito abierto de un cliente o de una conversacion (o null si no hay). */
async function carritoAbierto(ctx: ContextoCarrito, iapp: string, ichat: string | null, icliente: string | null): Promise<Carrito | null> {
  const where: Record<string, unknown> = { iapp, estado: ESTADO_CARRITO_ABIERTO };
  if (ichat) where["ichat"] = ichat;
  if (icliente) where["icliente"] = icliente;
  const filas = await ctx.carritos.query({ where, orderBy: ["-fhcre"], pageSize: 1 });
  const fila = filas[0];
  if (!fila) return null;
  return carritoDe(fila);
}

/** Abre un carrito nuevo para el cliente o la conversacion. */
async function abreCarrito(ctx: ContextoCarrito, iapp: string, ichat: string | null, icliente: string | null, iusuario: string | null): Promise<Carrito> {
  const creado = await ctx.carritos.post({
    iapp,
    icliente,
    ichat,
    estado: ESTADO_CARRITO_ABIERTO,
    moneda: ctx.cfg.moneda ?? MONEDA_DEFECTO_CARRITO,
    subtotal: 0,
    descuento: 0,
    total: 0,
    iusuario,
    notas: null,
    fhcre: ahora(),
    fhmod: null,
  });
  return carritoDe(creado);
}

/** Guarda los cambios de una fila (la mezcla con lo que habia) y devuelve la fila final. */
async function guarda(ctx: ContextoCarrito, tabla: "carritos" | "lineas", pk: Record<string, unknown>, datos: Record<string, unknown>): Promise<Record<string, unknown>> {
  const previa = await ctx[tabla].get(pk);
  const final = { ...(previa ?? {}), ...datos, ...pk };
  if (previa) await ctx[tabla].put(final);
  else await ctx[tabla].post(final);
  return final;
}

/** El precio y el nombre de un producto (del catalogo del consumidor, o los que trae la llamada). */
async function productoDe(ctx: ContextoCarrito, iapp: string, iproducto: string, nombre: string | undefined, precio: number | undefined): Promise<{ nombre: string; precio: number }> {
  const servicio = ctx.servicios.producto;
  if (servicio) {
    const producto = await servicio(iapp, iproducto);
    if (producto) return { nombre: producto.nombre, precio: producto.precio };
  }
  if (precio === undefined) throw new ValidationError("Falta el precio del producto: el consumidor no da catalogo");
  return { nombre: nombre ?? iproducto, precio };
}

/** Las promociones que apliquen a un producto (las da el consumidor; si no, ninguna). */
async function promocionesDe(ctx: ContextoCarrito, iapp: string, iproducto: string): Promise<PromocionCarrito[]> {
  const servicio = ctx.servicios.promociones;
  if (!servicio) return [];
  return await servicio(iapp, iproducto);
}

/** Recalcula los totales del carrito con sus lineas y los guarda. */
async function recalcula(ctx: ContextoCarrito, carrito: Carrito): Promise<Carrito> {
  const lineas = await lineasDe(ctx, carrito.id);
  let subtotal = 0;
  let descuento = 0;
  for (const l of lineas) {
    subtotal += l.precio * l.cantidad;
    descuento += l.descuento;
  }
  const total = subtotal - descuento;
  const guardado = carritoDe(await guarda(ctx, "carritos", { id: carrito.id }, { subtotal, descuento, total, fhmod: ahora() }));
  return guardado;
}

/** Avisa del cambio: al consumidor (`alCambio`) y a los que estan conectados (el WebSocket de DER). */
async function publicaEvento(ctx: ContextoCarrito, tipo: EventoCarrito["tipo"], detalle: DetalleCarrito): Promise<void> {
  const evento: EventoCarrito = { tipo, id: detalle.carrito.id, ichat: detalle.carrito.ichat, icliente: detalle.carrito.icliente, estado: detalle.carrito.estado, total: detalle.carrito.total };
  await ctx.servicios.alCambio?.(evento, detalle);
  ctx.servicios.sala?.publicar({ tipo: TIPO_AVISO_CARRITO, para: "todos", datos: { evento } });
}

/** Agrega una linea al carrito del cliente o de la conversacion (y lo abre si no habia). */
export async function agregarLinea(ctx: ContextoCarrito, iapp: string, entrada: AgregarLinea, iusuario?: string): Promise<DetalleCarrito> {
  const d = validado<AgregarLinea>(ZAgregarLinea, entrada);
  const ichat = d.ichat ?? null;
  const icliente = d.icliente ?? null;
  if (!ichat && !icliente) throw new ValidationError("El carrito necesita el cliente o la conversacion");
  let carrito = await carritoAbierto(ctx, iapp, ichat, icliente);
  if (!carrito) carrito = await abreCarrito(ctx, iapp, ichat, icliente, iusuario ?? null);
  const lineas = await lineasDe(ctx, carrito.id);
  if (lineas.length >= MAX_LINEAS_CARRITO) throw new ValidationError(`El carrito no admite mas de ${MAX_LINEAS_CARRITO} lineas`);
  const producto = await productoDe(ctx, iapp, d.iproducto, d.nombre, d.precio);
  const bruto = producto.precio * d.cantidad;
  const promociones = await promocionesDe(ctx, iapp, d.iproducto);
  const descuento = descuentoDePromocion(promociones, bruto);
  await ctx.lineas.post({
    iapp,
    icarrito: carrito.id,
    iproducto: d.iproducto,
    nombre: producto.nombre,
    cantidad: d.cantidad,
    precio: producto.precio,
    descuento,
    total: bruto - descuento,
    notas: d.notas ?? null,
    posicion: lineas.length + 1,
    fhcre: ahora(),
    fhmod: null,
  });
  const guardado = await recalcula(ctx, carrito);
  const detalle = await detalleDe(ctx, guardado);
  await publicaEvento(ctx, "agregada", detalle);
  return detalle;
}

/** Modifica una linea del carrito (solo mientras esta abierto). */
export async function modificarLinea(ctx: ContextoCarrito, iapp: string, entrada: ModificarLinea): Promise<DetalleCarrito> {
  const d = validado<ModificarLinea>(ZModificarLinea, entrada);
  const fila = await ctx.lineas.get({ id: d.id });
  if (!fila) throw new NotFoundError("Esa linea no existe");
  const linea = lineaDe(fila);
  if (linea.iapp !== iapp) throw new NotFoundError("Esa linea no existe");
  const carrito = await carritoPorId(ctx, iapp, linea.icarrito);
  if (!carrito) throw new NotFoundError("Ese carrito no existe");
  if (carrito.estado !== ESTADO_CARRITO_ABIERTO) throw new ValidationError("El carrito ya no se puede editar");
  const cantidad = d.cantidad ?? linea.cantidad;
  const precio = d.precio ?? linea.precio;
  const bruto = precio * cantidad;
  const descuento = d.descuento ?? linea.descuento;
  await ctx.lineas.put({ ...fila, cantidad, precio, descuento, total: bruto - descuento, notas: d.notas ?? linea.notas, fhmod: ahora() });
  const guardado = await recalcula(ctx, carrito);
  const detalle = await detalleDe(ctx, guardado);
  await publicaEvento(ctx, "modificada", detalle);
  return detalle;
}

/** Quita una linea del carrito (solo mientras esta abierto). */
export async function quitarLinea(ctx: ContextoCarrito, iapp: string, entrada: QuitarLinea): Promise<DetalleCarrito> {
  const d = validado<QuitarLinea>(ZQuitarLinea, entrada);
  const fila = await ctx.lineas.get({ id: d.id });
  if (!fila) throw new NotFoundError("Esa linea no existe");
  const linea = lineaDe(fila);
  if (linea.iapp !== iapp) throw new NotFoundError("Esa linea no existe");
  const carrito = await carritoPorId(ctx, iapp, linea.icarrito);
  if (!carrito) throw new NotFoundError("Ese carrito no existe");
  if (carrito.estado !== ESTADO_CARRITO_ABIERTO) throw new ValidationError("El carrito ya no se puede editar");
  await ctx.lineas.delete({ id: linea.id });
  const guardado = await recalcula(ctx, carrito);
  const detalle = await detalleDe(ctx, guardado);
  await publicaEvento(ctx, "eliminada", detalle);
  return detalle;
}

/** Mueve el carrito de estado (confirmar o cobrar) y avisa del cambio. */
async function transicion(ctx: ContextoCarrito, iapp: string, entrada: TransicionCarrito, hasta: EstadoCarrito): Promise<Carrito> {
  const d = validado<TransicionCarrito>(ZTransicionCarrito, entrada);
  const carrito = await carritoPorId(ctx, iapp, d.id);
  if (!carrito) throw new NotFoundError("Ese carrito no existe");
  if (!transicionValida(carrito.estado, hasta)) throw new ValidationError(`No se puede pasar de «${carrito.estado}» a «${hasta}»`);
  if (hasta === "confirmado") {
    const lineas = await lineasDe(ctx, carrito.id);
    if (!lineas.length) throw new ValidationError("El carrito no tiene lineas");
  }
  const guardado = carritoDe(await guarda(ctx, "carritos", { id: carrito.id }, { estado: hasta, iusuario: d.iusuario ?? carrito.iusuario, fhmod: ahora() }));
  const detalle = await detalleDe(ctx, guardado);
  await publicaEvento(ctx, hasta === "confirmado" ? "confirmado" : "cobrado", detalle);
  return guardado;
}

/** Confirma el carrito: deja de ser editable y pasa a ser una venta. */
export async function confirmarCarrito(ctx: ContextoCarrito, iapp: string, entrada: TransicionCarrito): Promise<Carrito> {
  return await transicion(ctx, iapp, entrada, "confirmado");
}

/** Cobra el carrito: el dinero entro. */
export async function cobrarCarrito(ctx: ContextoCarrito, iapp: string, entrada: TransicionCarrito): Promise<Carrito> {
  return await transicion(ctx, iapp, entrada, "cobrado");
}

/** Los productos del catalogo con su precio y sus promociones (los consulta el consumidor). */
export async function buscarProductos(ctx: ContextoCarrito, iapp: string, filtros: FiltrosProductos): Promise<ProductoCarrito[]> {
  const busqueda = ctx.servicios.busqueda;
  if (!busqueda) return [];
  const limite = Math.max(1, Math.min(100, filtros.limite ?? 50));
  const productos = await busqueda(iapp, filtros.q ?? "", limite);
  const salida: ProductoCarrito[] = [];
  for (const p of productos) {
    const promociones = await promocionesDe(ctx, iapp, p.id);
    salida.push({ ...p, promociones });
  }
  return salida;
}
