/**
 * Plugin de carrito: el JSON TRANSVERSAL de la venta que un asesor lleva en la conversacion con un cliente.
 *
 * Un carrito por cliente y conversacion, con sus lineas (el producto del catalogo, la cantidad, las notas o
 * personalizaciones, el precio y la promocion), sus totales (subtotal, descuento y total) y su estado: `abierto` lo
 * negocia el asesor, `confirmado` ya es una venta y `cobrado` el dinero entro. Los precios son enteros en la unidad
 * minima de la moneda (centavos).
 *
 *   car_carritos  (id, iapp, icliente, ichat, estado, moneda, subtotal, descuento, total, iusuario, notas, fhcre, fhmod)
 *   car_lineas    (id, iapp, icarrito, iproducto, nombre, cantidad, precio, descuento, total, notas, posicion, fhcre, fhmod)
 *
 * Las entidades NO se publican por CRUD (`exposed: false`): el carrito se habla por sus PROCEDIMIENTOS (consultar,
 * listar, agregar, modificar, quitar, confirmar, cobrar y buscar productos), que son los que consumen el CRM, la app
 * del cliente y el componente del kit.
 *
 * El CATALOGO no lo conoce el plugin: los precios, los costos y las promociones se los pide al consumidor (los
 * servicios `producto`, `busqueda` y `promociones`). Si el consumidor no los da, el precio lo pone quien llama.
 *
 * Cada cambio del carrito se avisa en vivo por el WebSocket de DER (el tipo `carrito`), al asesor y a la app del
 * cliente, que ven el MISMO carrito.
 *
 * ```ts
 * const cr = createClient(carritosPlugin, { baseUrl: "/api", headers: auth.headers });
 * const carrito = await cr.agregarLinea({ ichat, iproducto: "itm_1", cantidad: 2, notas: "sin cebolla" });
 * await cr.confirmarCarrito({ id: carrito.carrito.id });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { b36, listar, nonNullable, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { BASE_OCULTA } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { consultaLimpia } from "./fns/reglas.ts";
import type { AgregarLinea, Carrito, DetalleCarrito, ModificarLinea, ProductoCarrito, QuitarLinea, TransicionCarrito } from "./schemas.ts";
import { ESTADOS_CARRITO, ESTADO_CARRITO_ABIERTO, MONEDA_DEFECTO_CARRITO, ZAgregarLinea, ZModificarLinea, ZQuitarLinea, ZTransicionCarrito } from "./schemas.ts";

export * from "./schemas.ts";

/** JSON transversal de carrito: las dos entidades (no publicadas por CRUD) y los procedimientos del carrito. */
export const carritosPlugin: PluginDef = {
  name: "carritos",
  description: "El carrito de venta de un cliente o de una conversacion: sus lineas (producto, cantidad, notas, precio y promocion), sus totales y su estado (abierto, confirmado o cobrado). Aislado por `iapp`; el catalogo lo consulta al consumidor.",
  singular: "carrito",
  plural: "carrito/s",
  entities: {
    carritos: {
      ...BASE_OCULTA,
      name: "@name.carrito",
      singular: "@singular",
      plural: "@plural",
      table: "car_carritos",
      description: "El carrito de un cliente en una conversacion: lo que se esta negociando, con sus totales y su estado.",
      schema: {
        description: "Tabla de carritos: una fila por carrito, con su cliente, su conversacion, su estado y sus totales ya calculados.",
        columns: {
          id: { type: "string", pk, b36, length: 40, listar, description: "Identificador del carrito (base 36, lo genera el motor)." },
          iapp: { type: "string", length: 40, nonNullable, listar, description: "App (instancia de negocio) dueña del carrito; una app nunca ve los carritos de otra." },
          icliente: { type: "string", length: 40, listar, description: "Cliente del carrito (el id del cliente en el CRM, si lo hay)." },
          ichat: { type: "string", length: 40, listar, description: "Conversacion del carrito (el id del chat, si lo hay)." },
          estado: { type: "string", enum: ESTADOS_CARRITO, default: ESTADO_CARRITO_ABIERTO, nonNullable, listar, description: "Estado del carrito: `abierto` (se negocia), `confirmado` (es una venta) o `cobrado` (el dinero entro)." },
          moneda: { type: "string", length: 8, default: MONEDA_DEFECTO_CARRITO, listar, description: "Moneda del carrito (los importes son enteros en la unidad minima: centavos)." },
          subtotal: { type: "int", default: 0, listar, description: "Suma de las lineas antes del descuento (el precio por la cantidad)." },
          descuento: { type: "int", default: 0, listar, description: "Suma de los descuentos de las lineas (lo que se resta por las promociones)." },
          total: { type: "int", default: 0, listar, description: "Lo que paga el cliente: el subtotal menos el descuento." },
          iusuario: { type: "string", length: 120, description: "Asesor que confirmo o cobro el carrito." },
          notas: { type: "text", description: "Notas del carrito (lo que agreed el asesor, con el cliente)." },
          fhcre: { type: "datetime", nonNullable, listar, description: "Fecha y hora en que se abrio el carrito." },
          fhmod: { type: "datetime", listar, description: "Fecha y hora del ultimo cambio del carrito." },
        },
      },
    },
    lineas: {
      ...BASE_OCULTA,
      name: "@name.linea",
      singular: "@singular/linea",
      plural: "@plural/lineas",
      table: "car_lineas",
      description: "Una linea del carrito: el producto del catalogo con su cantidad, sus notas o personalizaciones, su precio y su promocion.",
      schema: {
        description: "Tabla de lineas de carrito: una fila por linea, con el producto, la cantidad, el precio unitario y el descuento de su promocion.",
        columns: {
          id: { type: "string", pk, b36, length: 40, listar, description: "Identificador de la linea (base 36, lo genera el motor)." },
          iapp: { type: "string", length: 40, nonNullable, listar, description: "App dueña de la linea." },
          icarrito: { type: "string", length: 40, nonNullable, listar, description: "Carrito al que pertenece la linea." },
          iproducto: { type: "string", length: 80, nonNullable, listar, description: "Producto del catalogo que se lleva el cliente (el id del catalogo del consumidor)." },
          nombre: { type: "string", length: 160, nonNullable, listar, description: "Nombre del producto en el momento de agregar la linea (la foto del catalogo)." },
          cantidad: { type: "int", nonNullable, listar, description: "Cuantas unidades se llevan (siempre mas de cero)." },
          precio: { type: "int", nonNullable, listar, description: "Precio UNITARIO del producto (en la unidad minima de la moneda)." },
          descuento: { type: "int", default: 0, listar, description: "Descuento de la linea (lo que se resta por su promocion)." },
          total: { type: "int", default: 0, listar, description: "Total de la linea: el precio por la cantidad, menos el descuento." },
          notas: { type: "text", description: "Notas o personalizaciones de la linea (lo que el cliente pidio)." },
          posicion: { type: "int", default: 0, listar, description: "Orden de la linea dentro del carrito." },
          fhcre: { type: "datetime", nonNullable, listar, description: "Fecha y hora en que se agrego la linea." },
          fhmod: { type: "datetime", listar, description: "Fecha y hora del ultimo cambio de la linea." },
        },
      },
    },
  },
  irregularPaths: {
    consultaCarrito: {
      description: "`GET carrito?ichat=&icliente=`: el carrito de un cliente o de una conversacion, con sus lineas y sus totales.",
      method: "GET",
      path: "@singular",
      security: "protected",
      returns: "json",
      action: {
        /** `GET carrito?ichat=&icliente=`: el carrito de un cliente o de una conversacion, con sus lineas y sus totales. */
        fn: function consultaCarrito(this: ClientPlugin, query: { ichat?: string; icliente?: string }): Promise<DetalleCarrito> {
          return this.call<DetalleCarrito>("consultaCarrito", undefined, consultaLimpia(query));
        },
      },
    },
    listarCarritos: {
      description: "`GET carrito/s?ichat=&icliente=&estado=`: los carritos de la app; exige el permiso `carrito.ver`.",
      method: "GET",
      path: "@plural",
      security: { action: "carrito.ver" },
      returns: "json",
      action: {
        /** `GET carrito/s?ichat=&icliente=&estado=`: los carritos de la app (exige el permiso `carrito.ver`). */
        fn: function listarCarritos(this: ClientPlugin, query?: { ichat?: string; icliente?: string; estado?: string }): Promise<Carrito[]> {
          return this.call<Carrito[]>("listarCarritos", undefined, consultaLimpia(query));
        },
      },
    },
    agregarLinea: {
      description: "`POST carrito/s/agregar`: agrega una linea al carrito del cliente o de la conversacion (y lo abre si no habia); el precio y la promocion los pone el catalogo del consumidor.",
      method: "POST",
      path: "@plural/agregar",
      security: { action: "carrito.editar" },
      zod: ZAgregarLinea,
      returns: "json",
      action: {
        /** `POST carrito/s/agregar`: agrega una linea al carrito (producto, cantidad, notas, precio y promocion). */
        fn: function agregarLinea(this: ClientPlugin, input: AgregarLinea): Promise<DetalleCarrito> {
          return this.call<DetalleCarrito>("agregarLinea", input);
        },
      },
    },
    modificarLinea: {
      description: "`POST carrito/s/modificar`: modifica una linea del carrito (cantidad, precio, notas o descuento).",
      method: "POST",
      path: "@plural/modificar",
      security: { action: "carrito.editar" },
      zod: ZModificarLinea,
      returns: "json",
      action: {
        /** `POST carrito/s/modificar`: modifica una linea del carrito (cantidad, precio, notas o descuento). */
        fn: function modificarLinea(this: ClientPlugin, input: ModificarLinea): Promise<DetalleCarrito> {
          return this.call<DetalleCarrito>("modificarLinea", input);
        },
      },
    },
    quitarLinea: {
      description: "`POST carrito/s/quitar`: quita una linea del carrito.",
      method: "POST",
      path: "@plural/quitar",
      security: { action: "carrito.editar" },
      zod: ZQuitarLinea,
      returns: "json",
      action: {
        /** `POST carrito/s/quitar`: quita una linea del carrito. */
        fn: function quitarLinea(this: ClientPlugin, input: QuitarLinea): Promise<DetalleCarrito> {
          return this.call<DetalleCarrito>("quitarLinea", input);
        },
      },
    },
    confirmarCarrito: {
      description: "`POST carrito/s/confirmar`: confirma el carrito (deja de ser editable y pasa a venta); exige el permiso `carrito.confirmar`.",
      method: "POST",
      path: "@plural/confirmar",
      security: { action: "carrito.confirmar" },
      zod: ZTransicionCarrito,
      returns: "json",
      action: {
        /** `POST carrito/s/confirmar`: confirma el carrito (exige el permiso `carrito.confirmar`). */
        fn: function confirmarCarrito(this: ClientPlugin, input: TransicionCarrito): Promise<Carrito> {
          return this.call<Carrito>("confirmarCarrito", input);
        },
      },
    },
    cobrarCarrito: {
      description: "`POST carrito/s/cobrar`: cobra el carrito (el dinero entro); exige el permiso `carrito.cobrar`.",
      method: "POST",
      path: "@plural/cobrar",
      security: { action: "carrito.cobrar" },
      zod: ZTransicionCarrito,
      returns: "json",
      action: {
        /** `POST carrito/s/cobrar`: cobra el carrito (exige el permiso `carrito.cobrar`). */
        fn: function cobrarCarrito(this: ClientPlugin, input: TransicionCarrito): Promise<Carrito> {
          return this.call<Carrito>("cobrarCarrito", input);
        },
      },
    },
    buscarProductos: {
      description: "`GET carrito/s/productos?q=`: los productos del catalogo con su precio y sus promociones (los consulta el consumidor).",
      method: "GET",
      path: "@plural/productos",
      security: "protected",
      returns: "json",
      action: {
        /** `GET carrito/s/productos?q=&limite=`: los productos del catalogo con su precio y sus promociones. */
        fn: function buscarProductos(this: ClientPlugin, query?: { q?: string; limite?: number }): Promise<ProductoCarrito[]> {
          return this.call<ProductoCarrito[]>("buscarProductos", undefined, consultaLimpia(query));
        },
      },
    },
  },
};
