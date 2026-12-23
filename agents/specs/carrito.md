---
title: "Spec: el carrito de venta (plugin `car-carritos`)"
Estado: vigente
Autor: Jeff Aporta
tags: [der, specs, carrito, venta, crm]
aliases: [carrito, car-carritos, spec-carrito]
---

# Spec: el carrito de venta (plugin `car-carritos`)

> El QUÉ de una venta que se negocia en una conversación: un carrito por cliente y conversación, con sus líneas, sus
> totales y su estado. La consume el CRM (el panel del asesor), la app del cliente (el mismo carrito, en vivo) y el
> componente del kit (`<iswc-cart>`, fase C4 del plan del CRM asesor).
>
> Origen: plan del CRM asesor (autor, 22-dic-2026), fase C3 (`der-carrito`).

## Lo que es

- Un **carrito** pertenece a una app (`iapp`), a un **cliente** y a una **conversación** (los dos pueden faltar).
- Un carrito tiene **líneas**: el producto del catálogo, la cantidad, las notas o personalizaciones, el precio unitario y
  la promoción (su descuento).
- Los **totales** los calcula el servidor: `subtotal` (la suma de `precio × cantidad`), `descuento` (la suma de los
  descuentos de las líneas) y `total` (`subtotal − descuento`).
- El **estado** del carrito es uno de tres: `abierto` → `confirmado` → `cobrado` (y no hay vuelta atrás).
- El **dinero son enteros** en la unidad mínima de la moneda (centavos): nunca decimales, para que el total sea el mismo
  en todos los motores.

## Requisitos

- **[W-CAR-1]** Un carrito nuevo se abre con la primera línea que se agrega a un cliente o a una conversación; las líneas
  siguientes se acumulan en ese mismo carrito mientras siga `abierto`.
- **[W-CAR-2]** El servidor es quien calcula los totales: el que llama no puede fijar el total del carrito, solo el
  precio unitario de la línea (y ni eso si el catálogo lo impone).
- **[W-CAR-3]** El **precio y el nombre** los manda el catálogo del consumidor (los servicios `producto`, `busqueda` y
  `promociones`): la línea guarda la foto del producto en el momento de agregarla.
- **[W-CAR-4]** La **promoción** de un producto se resta de su línea: un porcentaje sobre el total de la línea o un monto
  fijo, y el descuento nunca deja la línea en negativo.
- **[W-CAR-5]** Las **notas o personalizaciones** de la línea se guardan tal cual (lo que el cliente pidió).
- **[W-CAR-6]** Un carrito `confirmado` o `cobrado` **ya no se edita**: agregar, modificar o quitar una línea de un carrito
  que no está `abierto` es un error.
- **[W-CAR-7]** Las transiciones son sólo `abierto` → `confirmado` → `cobrado`: un carrito `cobrado` no vuelve a abrirse ni
  se vuelve a cobrar.
- **[W-CAR-8]** Un carrito sin líneas **no se confirma**.
- **[W-CAR-9]** El carrito está **aislado por `iapp`**: el carrito de otra app es un 404 (nunca se distingue de uno que no
  existe).
- **[W-CAR-10]** Cada cambio del carrito (línea agregada, modificada o quitada, carrito confirmado o cobrado) **se avisa en
  vivo** por el WebSocket de DER (el tipo `carrito`), de modo que el asesor y la app del cliente ven el mismo carrito.
- **[W-CAR-11]** El plugin declara sus **permisos**: `carrito.ver`, `carrito.editar`, `carrito.confirmar` y
  `carrito.cobrar`.
- **[W-CAR-12]** El **actor** (el asesor) queda registrado en el carrito que confirma o cobra.

## Lo que NO es

- El plugin **no conoce el catálogo**: solo lo consulta al consumidor (el catálogo vive en la app, no en DER).
- El plugin **no cobra**: el cobro de verdad es de otra fase (Wompi); aquí el carrito solo marca que el dinero entró.
- El plugin **no manda mensajes**: avisar al cliente es del CRM (todo envío lleva actor y confirmación humana).

## Las rutas

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `carrito?ichat=&icliente=` | El carrito de un cliente o de una conversación, con sus líneas y sus totales. |
| `GET` | `carrito/s?ichat=&icliente=&estado=` | Los carritos de la app (permiso `carrito.ver`). |
| `POST` | `carrito/s/agregar` | Agrega una línea (producto, cantidad, notas, precio y promoción). |
| `POST` | `carrito/s/modificar` | Modifica una línea (cantidad, precio, notas o descuento). |
| `POST` | `carrito/s/quitar` | Quita una línea. |
| `POST` | `carrito/s/confirmar` | Confirma el carrito (permiso `carrito.confirmar`). |
| `POST` | `carrito/s/cobrar` | Cobra el carrito (permiso `carrito.cobrar`). |
| `GET` | `carrito/s/productos?q=` | Los productos del catálogo con su precio y sus promociones. |

## Cómo se prueba

- `tests/plugins/car-carritos/carrito.test.ts`: caja negra sobre el router real (agregar, modificar, quitar, confirmar,
  cobrar, el aislamiento por app y el aviso en vivo).
- `tests/plugins/car-carritos/carrito-totales.test.ts`: las reglas puras (el descuento de una promoción, las transiciones,
  los estados y los permisos que declara el plugin).
