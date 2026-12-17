---
title: Pagos
tags: [plugin, pag-payments, der]
aliases: [pag-payments, pagos, 210-Pagos]
---

# Pagos

## Qué resuelve

Los intentos de pago de una app: cuánto se debe, cómo se paga (transferencia, tarjeta o efectivo) y en qué estado está.

Los **intentos de pago** de una app: cuanto se debe, como se paga y en que estado queda. Todo esta **aislado por `iapp`**
(la instancia de negocio: `riogo24`, un hotel, una tienda): una app nunca ve los pagos de otra.

Tres metodos:

| Metodo | Como funciona | Quien lo resuelve |
|---|---|---|
| `transferencia` | el cliente recibe las instrucciones (los datos de la cuenta de la app) y sube el comprobante; el pago pasa a `en_verificacion` | un admin con el permiso `pagos.verificar` |
| `tarjeta` | el pago lo resuelve un proveedor (por defecto `wompi`, pero el consumidor manda: el CRM usa `simulado` y su Wompi real es BYOK): el cliente paga en el `url_pago` | el proveedor (su webhook) |
| `efectivo` | el pago queda `pendiente` con el texto de acordarlo por el canal configurado (`whatsapp` por defecto) | el comercio, por ese canal |

## Cuándo usarlo

- Tu app cobra y debe registrar el intento de pago, su método (transferencia, tarjeta o efectivo) y su estado.
- Cada app (por `iapp`) debe ver solo sus pagos.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/05-operations-and-payments/pag-payments/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { paymentsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/pag-payments/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `pagos.intento` | `pag_intentos` | `pagos/intento` · `pagos/s/intentos` | no se publica por CRUD | Un intento de pago de una app: cuánto se debe, por qué método y proveedor, y en qué estado va. Su `referencia` es el token público con el que el cliente lo consulta. |
| `pagos.evento` | `pag_eventos` | `pagos/evento` · `pagos/s/eventos` | no se publica por CRUD | Un evento del historial de un intento de pago: alta, comprobante, cambio de estado, webhook, verificación o transición rechazada. |

## Columnas por entidad

### `pag_intentos` (pagos.intento)

Intentos de pago por app, con el método, el proveedor, el estado y los datos de la transacción.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `ipago` | varchar(40) | PK | no | — | — | Id interno del intento de pago (`pg_...`). |
| `iapp` | varchar(40) |  | no | — | — | App (instancia de negocio) dueña del intento; una app nunca ve los pagos de otra. |
| `itiquete` | varchar(40) |  | sí | — | — | Id del tiquete al que se asocia el pago, si lo hay. |
| `monto` | int |  | no | — | — | Monto a pagar, en entero, en la moneda del intento. |
| `moneda` | varchar(8) |  | no | `"COP"` | — | Código de la moneda del pago; `COP` por defecto. |
| `metodo` | string |  | no | — | `transferencia` · `tarjeta` · `efectivo` | Método de pago: `transferencia`, `tarjeta` o `efectivo`. |
| `banco` | varchar(60) |  | sí | — | — | Banco o medio de la transferencia (texto libre que declara la app, como `nequi`). |
| `proveedor` | string |  | no | — | `simulado` · `wompi` · `stripe` · `mercadopago` · `manual` | Quién procesa el pago: `simulado`, `wompi`, `stripe`, `mercadopago` o `manual` (transferencia y efectivo, sin pasarela). |
| `estado` | string |  | no | `"creado"` | `creado` · `pendiente` · `en_verificacion` · `aprobado` · `rechazado` · `anulado` · `error` · `expirado` | Estado del pago: creado, pendiente, en_verificacion, aprobado, rechazado, anulado, error o expirado. |
| `referencia` | varchar(64) | único | no | — | — | Token público e irrepetible del intento: con él el cliente consulta su pago y sube su comprobante. |
| `url_pago` | varchar(500) |  | sí | — | — | Dirección del checkout del proveedor donde el cliente paga con tarjeta. |
| `comprobante` | varchar(200) |  | sí | — | — | Id del archivo del comprobante de transferencia subido por el cliente. |
| `jdatos` | json |  | sí | — | — | JSON con lo propio del método (instrucciones, cuenta, canal, descripción) y de la factura (items, empresa, cliente y dinero). |
| `fhcre` | datetime |  | no | — | — | Fecha y hora de creación del intento. |
| `fhact` | datetime |  | sí | — | — | Fecha y hora del último cambio del intento. |
| `medio_pago` | varchar(40) |  | sí | — | — | Medio real con que se pagó, según el proveedor (CARD, PSE, NEQUI, DAVIPLATA, BANCOLOMBIA_QR). |
| `txn_id` | varchar(80) |  | sí | — | — | Id de la transacción en el proveedor. |
| `fh_pago` | datetime |  | sí | — | — | Fecha y hora en que el proveedor registró el pago. |
| `motivo` | varchar(500) |  | sí | — | — | Motivo del rechazo o del error del pago, cuando el proveedor lo informa. |
| `numero_comprobante` | varchar(64) |  | sí | — | — | Número del comprobante de pago con el formato `COM-{fecha}-{secuencia}`; la secuencia es por app y por día. |

### `pag_eventos` (pagos.evento)

Bitácora de eventos de los intentos de pago, aislada por app.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Id del evento. |
| `iapp` | varchar(40) |  | no | — | — | App dueña del evento. |
| `ipago` | varchar(40) |  | no | — | — | Id del intento de pago al que pertenece el evento. |
| `clase` | varchar(40) |  | no | — | — | Clase del evento (alta, comprobante, estado, webhook, verificación o transición). |
| `estadoAnterior` | varchar(40) |  | sí | — | — | Estado del pago antes del evento; vacío en el alta. |
| `estado` | varchar(40) |  | sí | — | — | Estado del pago después del evento. |
| `datos` | json |  | sí | — | — | Datos adicionales del evento en JSON. |
| `fhcre` | datetime |  | no | — | — | Fecha y hora del evento. |

## Rutas

### CRUD de las entidades

Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/pagos/intento` | `createIntent` | sesión | `POST pagos/intento`: crea el intento de pago de la app (la app sale de la cabecera `x-app` o de la sesión) y devuelve su `referencia`. |
| GET | `/pagos/intento/{referencia}` | `queryIntent` | pública | `GET pagos/intento/{referencia}`: el pago del cliente con su token, con su estado, instrucciones e historial. |
| GET | `/pagos/intento/{referencia}/historial` | `historialIntento` | pública | `GET pagos/intento/{referencia}/historial`: la bitácora de estados del pago. |
| GET | `/pagos/intento/{referencia}/comprobante` | `comprobanteIntento` | pública | `GET pagos/intento/{referencia}/comprobante`: el comprobante de pago (número, fecha, empresa, cliente, conceptos, subtotal, comisión, total, estado y texto para WhatsApp). |
| POST | `/pagos/s/comprobante` | `subirComprobante` | pública | `POST pagos/s/comprobante`: el cliente sube el comprobante de su transferencia y el pago pasa a `en_verificacion`. |
| POST | `/pagos/s/verificar` | `verificarPago` | pública | `POST pagos/s/verificar`: un admin con el permiso `pagos.verificar` aprueba o rechaza el comprobante recibido. |
| POST | `/pagos/s/webhook/{proveedor}` | `webhookPago` | pública | `POST pagos/s/webhook/{proveedor}`: el aviso del proveedor, aceptado solo con la firma válida de su llave; mueve el estado del pago. |
| GET | `/pagos/s` | `listPayments` | pública | `GET pagos`: la página de pagos de la app, filtrable por estado, método, proveedor y tiquete; exige el permiso `pagos.ver`. |
| POST | `/pagos/s/simular/{ipago}` | `simularPago` | sesión | `POST pagos/s/simular/{ipago}`: endpoint de pruebas que fuerza el resultado del proveedor simulado. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `moneda` | texto | `"COP"` |
| `cuentas` | mapa | `{}` |
| `cuentaPorDefecto` | objeto | — |
| `canalEfectivo` | texto | `"whatsapp"` |
| `proveedores` | objeto | `{}` |
| `proveedorTarjeta` | uno de `simulado` · `wompi` · `stripe` · `mercadopago` · `manual` | `"wompi"` |

```ts
const pg = createPayments({
  db,
  cfg: {
    moneda: "COP",
    cuentas: { riogo24: { banco: "nequi", numero: "3001234567", tipo: "ahorro", titular: "Rio Go 24" } },
    cuentaPorDefecto: { banco: "bancolombia", numero: "1234567890" },
    canalEfectivo: "whatsapp",
    proveedorTarjeta: "wompi",
    proveedores: {
      simulado: { regla: "pendiente" },
      wompi: { llave: "env:WOMPI_LLAVE", publica: "env:WOMPI_PUBLICA", entorno: "sandbox" },
      stripe: { llave: "env:STRIPE_LLAVE" },
      mercadopago: { llave: "env:MP_LLAVE" },
    },
  },
  services: { alCambiarEstado: (intento, anterior, evento) => { ... } },
});
```

- `cuentas` es **por app**: las instrucciones de una transferencia se arman con los datos de esa app (si no hay cuenta
  para la app, se usa `cuentaPorDefecto`; si no hay ninguna, el intento da 400).
- `canalEfectivo` es el canal por el que se acuerda el pago en efectivo (`whatsapp` por defecto); el texto del pago es
  `se acuerda por WhatsApp`.
- `proveedorTarjeta` es el proveedor del metodo `tarjeta` (`wompi` por defecto). **Manda el del consumidor**: el CRM
  configura `simulado` porque su Wompi es BYOK (la llave de cada empresa, en su propio servicio).
- Las llaves admiten `"env:NOMBRE"`.

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `pagos.intento` | no | no | ninguna | — |
| `pagos.evento` | no | no | ninguna | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 7: `GET /pagos/intento/{referencia}`, `GET /pagos/intento/{referencia}/historial`, `GET /pagos/intento/{referencia}/comprobante`, `POST /pagos/s/comprobante`, `POST /pagos/s/verificar`, `POST /pagos/s/webhook/{proveedor}`, … | ninguna sesión |
| sesión | 2: `POST /pagos/intento`, `POST /pagos/s/simular/{ipago}` | una sesión válida |
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permissions]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-er diagram-style=paradigm color=viewer
{
  "erDiagram": {
    "direction": "LR",
    "ratio": 1.6,
    "entities": [
      {
        "id": "pagos.intento",
        "name": "pagos/intento",
        "attributes": [
          {
            "name": "ipago",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Id interno del intento de pago (`pg_...`)."
          },
          {
            "name": "iapp",
            "type": "varchar(40)",
            "description": "App (instancia de negocio) dueña del intento; una app nunca ve los pagos de otra."
          },
          {
            "name": "itiquete",
            "type": "varchar(40)",
            "description": "Id del tiquete al que se asocia el pago, si lo hay."
          },
          {
            "name": "monto",
            "type": "int",
            "description": "Monto a pagar, en entero, en la moneda del intento."
          },
          {
            "name": "moneda",
            "type": "varchar(8)",
            "description": "Código de la moneda del pago; `COP` por defecto."
          },
          {
            "name": "metodo",
            "type": "varchar",
            "description": "Método de pago: `transferencia`, `tarjeta` o `efectivo`."
          },
          {
            "name": "banco",
            "type": "varchar(60)",
            "description": "Banco o medio de la transferencia (texto libre que declara la app, como `nequi`)."
          },
          {
            "name": "proveedor",
            "type": "varchar",
            "description": "Quién procesa el pago: `simulado`, `wompi`, `stripe`, `mercadopago` o `manual` (transferencia y efectivo, sin pasarela)."
          },
          {
            "name": "estado",
            "type": "varchar",
            "description": "Estado del pago: creado, pendiente, en_verificacion, aprobado, rechazado, anulado, error o expirado."
          },
          {
            "name": "referencia",
            "type": "varchar(64)",
            "description": "Token público e irrepetible del intento: con él el cliente consulta su pago y sube su comprobante."
          },
          {
            "name": "url_pago",
            "type": "varchar(500)",
            "description": "Dirección del checkout del proveedor donde el cliente paga con tarjeta."
          },
          {
            "name": "comprobante",
            "type": "varchar(200)",
            "description": "Id del archivo del comprobante de transferencia subido por el cliente."
          },
          {
            "name": "jdatos",
            "type": "json",
            "description": "JSON con lo propio del método (instrucciones, cuenta, canal, descripción) y de la factura (items, empresa, cliente y dinero)."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora de creación del intento."
          },
          {
            "name": "fhact",
            "type": "datetime",
            "description": "Fecha y hora del último cambio del intento."
          },
          {
            "name": "medio_pago",
            "type": "varchar(40)",
            "description": "Medio real con que se pagó, según el proveedor (CARD, PSE, NEQUI, DAVIPLATA, BANCOLOMBIA_QR)."
          },
          {
            "name": "txn_id",
            "type": "varchar(80)",
            "description": "Id de la transacción en el proveedor."
          },
          {
            "name": "fh_pago",
            "type": "datetime",
            "description": "Fecha y hora en que el proveedor registró el pago."
          },
          {
            "name": "motivo",
            "type": "varchar(500)",
            "description": "Motivo del rechazo o del error del pago, cuando el proveedor lo informa."
          },
          {
            "name": "numero_comprobante",
            "type": "varchar(64)",
            "description": "Número del comprobante de pago con el formato `COM-{fecha}-{secuencia}`; la secuencia es por app y por día."
          }
        ],
        "description": "Intentos de pago por app, con el método, el proveedor, el estado y los datos de la transacción.",
        "group": "g_pagos_pagos"
      },
      {
        "id": "pagos.evento",
        "name": "pagos/evento",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Id del evento."
          },
          {
            "name": "iapp",
            "type": "varchar(40)",
            "description": "App dueña del evento."
          },
          {
            "name": "ipago",
            "type": "varchar(40)",
            "description": "Id del intento de pago al que pertenece el evento."
          },
          {
            "name": "clase",
            "type": "varchar(40)",
            "description": "Clase del evento (alta, comprobante, estado, webhook, verificación o transición)."
          },
          {
            "name": "estadoAnterior",
            "type": "varchar(40)",
            "description": "Estado del pago antes del evento; vacío en el alta."
          },
          {
            "name": "estado",
            "type": "varchar(40)",
            "description": "Estado del pago después del evento."
          },
          {
            "name": "datos",
            "type": "json",
            "description": "Datos adicionales del evento en JSON."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora del evento."
          }
        ],
        "description": "Bitácora de eventos de los intentos de pago, aislada por app.",
        "group": "g_pagos_pagos"
      }
    ],
    "relations": [],
    "title": "Pagos · DER",
    "groups": [
      {
        "id": "g_pagos",
        "name": "Pagos · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_pagos_pagos",
        "name": "pagos",
        "hue": 190,
        "parent": "g_pagos",
        "palette": "#7ACFF4"
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/pag-payments.svg) · [PNG](../999-Adjuntos/er/pag-payments.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Pagos · Componentes",
    "layout": {
      "mode": "pack",
      "minGap": 72,
      "rowGap": 160,
      "colGutter": 120,
      "pkgCorridor": 360,
      "lanePitch": 32,
      "allowDiagonal": false
    },
    "packages": [
      {
        "id": "pkg-apps",
        "name": "Aplicaciones",
        "stereotype": "consumidores",
        "x": 40,
        "y": 80,
        "w": 240,
        "h": 200,
        "icon": "mdi:monitor-cellphone"
      },
      {
        "id": "pkg-api",
        "name": "Pagos",
        "stereotype": "DER · pagos",
        "x": 360,
        "y": 80,
        "w": 460,
        "h": 230,
        "icon": "mdi:api"
      },
      {
        "id": "pkg-db",
        "name": "Base de datos",
        "stereotype": "SQL",
        "x": 900,
        "y": 80,
        "w": 240,
        "h": 160,
        "prohibido": true,
        "icon": "mdi:database"
      }
    ],
    "components": [
      {
        "id": "app",
        "name": "App consumidora",
        "stereotype": "createClient",
        "package": "pkg-apps",
        "x": 60,
        "y": 120,
        "w": 200,
        "h": 64
      },
      {
        "id": "db",
        "name": "SQL",
        "stereotype": "tablas",
        "package": "pkg-db",
        "x": 920,
        "y": 120,
        "w": 200,
        "h": 64
      },
      {
        "id": "grp-sin",
        "name": "rutas del plugin",
        "stereotype": "paths",
        "package": "pkg-api",
        "x": 380,
        "y": 120,
        "w": 420,
        "h": 90,
        "items": [
          "POST /pagos/intento",
          "GET /pagos/intento/{referencia}",
          "GET /pagos/intento/{referencia}/historial",
          "GET /pagos/intento/{referencia}/comprobante",
          "POST /pagos/s/comprobante",
          "POST /pagos/s/verificar",
          "POST /pagos/s/webhook/{proveedor}",
          "GET /pagos/s",
          "POST /pagos/s/simular/{ipago}"
        ],
        "itemDescriptions": {
          "POST /pagos/intento": "`POST pagos/intento`: crea el intento de pago de la app (la app sale de la cabecera `x-app` o de la sesión) y devuelve su `referencia`.",
          "GET /pagos/intento/{referencia}": "`GET pagos/intento/{referencia}`: el pago del cliente con su token, con su estado, instrucciones e historial.",
          "GET /pagos/intento/{referencia}/historial": "`GET pagos/intento/{referencia}/historial`: la bitácora de estados del pago.",
          "GET /pagos/intento/{referencia}/comprobante": "`GET pagos/intento/{referencia}/comprobante`: el comprobante de pago (número, fecha, empresa, cliente, conceptos, subtotal, comisión, total, estado y texto para WhatsApp).",
          "POST /pagos/s/comprobante": "`POST pagos/s/comprobante`: el cliente sube el comprobante de su transferencia y el pago pasa a `en_verificacion`.",
          "POST /pagos/s/verificar": "`POST pagos/s/verificar`: un admin con el permiso `pagos.verificar` aprueba o rechaza el comprobante recibido.",
          "POST /pagos/s/webhook/{proveedor}": "`POST pagos/s/webhook/{proveedor}`: el aviso del proveedor, aceptado solo con la firma válida de su llave; mueve el estado del pago.",
          "GET /pagos/s": "`GET pagos`: la página de pagos de la app, filtrable por estado, método, proveedor y tiquete; exige el permiso `pagos.ver`.",
          "POST /pagos/s/simular/{ipago}": "`POST pagos/s/simular/{ipago}`: endpoint de pruebas que fuerza el resultado del proveedor simulado."
        }
      }
    ],
    "links": [
      {
        "from": "app",
        "to": "grp-sin",
        "label": "HTTP"
      }
    ]
  }
}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### createIntent · `POST /pagos/intento`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "crearIntento (POST /pagos/intento)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "crearIntento()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Pagos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Pagos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Pagos",
              "stereotype": "DER · pagos",
              "items": [
                "POST /pagos/intento"
              ]
            },
            "description": "`POST pagos/intento`: crea el intento de pago de la app (la app sale de la cabecera `x-app` o de la sesión) y devuelve su `referencia`."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Pagos",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta crearIntento()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Pagos",
            "kind": "class",
            "class": {
              "name": "PagosController",
              "stereotype": "ServerController",
              "methods": [
                "crearIntento()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /pagos/intento"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /pagos/intento"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "val"
      },
      {
        "from": "val",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "crearIntento (POST /pagos/intento)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Pagos",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /pagos/intento",
        "kind": "sync",
        "description": "`POST pagos/intento`: crea el intento de pago de la app (la app sale de la cabecera `x-app` o de la sesión) y devuelve su `referencia`."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "S",
        "label": "Ejecuta crearIntento()",
        "kind": "self"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### queryIntent · `GET /pagos/intento/{referencia}`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "consultaIntento (GET /pagos/intento/{referencia})",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "consultaIntento()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Pagos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Pagos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Pagos",
              "stereotype": "DER · pagos",
              "items": [
                "GET /pagos/intento/{referencia}"
              ]
            },
            "description": "`GET pagos/intento/{referencia}`: el pago del cliente con su token, con su estado, instrucciones e historial."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Pagos",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta consultaIntento()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Pagos",
            "kind": "class",
            "class": {
              "name": "PagosController",
              "stereotype": "ServerController",
              "methods": [
                "consultaIntento()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /pagos/intento/{referencia}"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /pagos/intento/{referencia}"
      },
      {
        "from": "ctl",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "consultaIntento (GET /pagos/intento/{referencia})",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Pagos",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /pagos/intento/{referencia}",
        "kind": "sync",
        "description": "`GET pagos/intento/{referencia}`: el pago del cliente con su token, con su estado, instrucciones e historial."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta consultaIntento()",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### historialIntento · `GET /pagos/intento/{referencia}/historial`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "historialIntento (GET /pagos/intento/{referencia}/historial)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "historialIntento()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Pagos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Pagos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Pagos",
              "stereotype": "DER · pagos",
              "items": [
                "GET /pagos/intento/{referencia}/historial"
              ]
            },
            "description": "`GET pagos/intento/{referencia}/historial`: la bitácora de estados del pago."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Pagos",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta historialIntento()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Pagos",
            "kind": "class",
            "class": {
              "name": "PagosController",
              "stereotype": "ServerController",
              "methods": [
                "historialIntento()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /pagos/intento/{referencia}/historial"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /pagos/intento/{referencia}/historial"
      },
      {
        "from": "ctl",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "historialIntento (GET /pagos/intento/{referencia}/historial)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Pagos",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /pagos/intento/{referencia}/historial",
        "kind": "sync",
        "description": "`GET pagos/intento/{referencia}/historial`: la bitácora de estados del pago."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta historialIntento()",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### comprobanteIntento · `GET /pagos/intento/{referencia}/comprobante`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "comprobanteIntento (GET /pagos/intento/{referencia}/comprobante)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "comprobanteIntento()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Pagos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Pagos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Pagos",
              "stereotype": "DER · pagos",
              "items": [
                "GET /pagos/intento/{referencia}/comprobante"
              ]
            },
            "description": "`GET pagos/intento/{referencia}/comprobante`: el comprobante de pago (número, fecha, empresa, cliente, conceptos, subtotal, comisión, total, estado y texto para WhatsApp)."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Pagos",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta comprobanteIntento()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Pagos",
            "kind": "class",
            "class": {
              "name": "PagosController",
              "stereotype": "ServerController",
              "methods": [
                "comprobanteIntento()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /pagos/intento/{referencia}/comprobante"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /pagos/intento/{referencia}/comprobante"
      },
      {
        "from": "ctl",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "comprobanteIntento (GET /pagos/intento/{referencia}/comprobante)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Pagos",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /pagos/intento/{referencia}/comprobante",
        "kind": "sync",
        "description": "`GET pagos/intento/{referencia}/comprobante`: el comprobante de pago (número, fecha, empresa, cliente, conceptos, subtotal, comisión, total, estado y texto para WhatsApp)."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta comprobanteIntento()",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### subirComprobante · `POST /pagos/s/comprobante`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "subirComprobante (POST /pagos/s/comprobante)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "subirComprobante()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Pagos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Pagos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Pagos",
              "stereotype": "DER · pagos",
              "items": [
                "POST /pagos/s/comprobante"
              ]
            },
            "description": "`POST pagos/s/comprobante`: el cliente sube el comprobante de su transferencia y el pago pasa a `en_verificacion`."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Pagos",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta subirComprobante()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Pagos",
            "kind": "class",
            "class": {
              "name": "PagosController",
              "stereotype": "ServerController",
              "methods": [
                "subirComprobante()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /pagos/s/comprobante"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /pagos/s/comprobante"
      },
      {
        "from": "ctl",
        "to": "val"
      },
      {
        "from": "val",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "subirComprobante (POST /pagos/s/comprobante)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Pagos",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /pagos/s/comprobante",
        "kind": "sync",
        "description": "`POST pagos/s/comprobante`: el cliente sube el comprobante de su transferencia y el pago pasa a `en_verificacion`."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta subirComprobante()",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### verificarPago · `POST /pagos/s/verificar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "verificarPago (POST /pagos/s/verificar)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "verificarPago()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Pagos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Pagos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Pagos",
              "stereotype": "DER · pagos",
              "items": [
                "POST /pagos/s/verificar"
              ]
            },
            "description": "`POST pagos/s/verificar`: un admin con el permiso `pagos.verificar` aprueba o rechaza el comprobante recibido."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Pagos",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta verificarPago()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Pagos",
            "kind": "class",
            "class": {
              "name": "PagosController",
              "stereotype": "ServerController",
              "methods": [
                "verificarPago()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /pagos/s/verificar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /pagos/s/verificar"
      },
      {
        "from": "ctl",
        "to": "val"
      },
      {
        "from": "val",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "verificarPago (POST /pagos/s/verificar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Pagos",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /pagos/s/verificar",
        "kind": "sync",
        "description": "`POST pagos/s/verificar`: un admin con el permiso `pagos.verificar` aprueba o rechaza el comprobante recibido."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta verificarPago()",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### webhookPago · `POST /pagos/s/webhook/{proveedor}`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "webhookPago (POST /pagos/s/webhook/{proveedor})",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "webhookPago()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Pagos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Pagos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Pagos",
              "stereotype": "DER · pagos",
              "items": [
                "POST /pagos/s/webhook/{proveedor}"
              ]
            },
            "description": "`POST pagos/s/webhook/{proveedor}`: el aviso del proveedor, aceptado solo con la firma válida de su llave; mueve el estado del pago."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Pagos",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta webhookPago()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Pagos",
            "kind": "class",
            "class": {
              "name": "PagosController",
              "stereotype": "ServerController",
              "methods": [
                "webhookPago()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /pagos/s/webhook/{proveedor}"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /pagos/s/webhook/{proveedor}"
      },
      {
        "from": "ctl",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "webhookPago (POST /pagos/s/webhook/{proveedor})",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Pagos",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /pagos/s/webhook/{proveedor}",
        "kind": "sync",
        "description": "`POST pagos/s/webhook/{proveedor}`: el aviso del proveedor, aceptado solo con la firma válida de su llave; mueve el estado del pago."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta webhookPago()",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### listPayments · `GET /pagos/s`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "listarPagos (GET /pagos/s)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "listarPagos()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Pagos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Pagos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Pagos",
              "stereotype": "DER · pagos",
              "items": [
                "GET /pagos/s"
              ]
            },
            "description": "`GET pagos`: la página de pagos de la app, filtrable por estado, método, proveedor y tiquete; exige el permiso `pagos.ver`."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Pagos",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta listarPagos()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Pagos",
            "kind": "class",
            "class": {
              "name": "PagosController",
              "stereotype": "ServerController",
              "methods": [
                "listarPagos()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /pagos/s"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /pagos/s"
      },
      {
        "from": "ctl",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "listarPagos (GET /pagos/s)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Pagos",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /pagos/s",
        "kind": "sync",
        "description": "`GET pagos`: la página de pagos de la app, filtrable por estado, método, proveedor y tiquete; exige el permiso `pagos.ver`."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta listarPagos()",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### simularPago · `POST /pagos/s/simular/{ipago}`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "simularPago (POST /pagos/s/simular/{ipago})",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "simularPago()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Pagos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Pagos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Pagos",
              "stereotype": "DER · pagos",
              "items": [
                "POST /pagos/s/simular/{ipago}"
              ]
            },
            "description": "`POST pagos/s/simular/{ipago}`: endpoint de pruebas que fuerza el resultado del proveedor simulado."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Pagos",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta simularPago()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Pagos",
            "kind": "class",
            "class": {
              "name": "PagosController",
              "stereotype": "ServerController",
              "methods": [
                "simularPago()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /pagos/s/simular/{ipago}"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /pagos/s/simular/{ipago}"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "val"
      },
      {
        "from": "val",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "simularPago (POST /pagos/s/simular/{ipago})",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Pagos",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /pagos/s/simular/{ipago}",
        "kind": "sync",
        "description": "`POST pagos/s/simular/{ipago}`: endpoint de pruebas que fuerza el resultado del proveedor simulado."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "S",
        "label": "Ejecuta simularPago()",
        "kind": "self"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { paymentsServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/pag-payments/index.ts";

const pagos = createServer(paymentsServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [pagos] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { paymentsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/pag-payments/index.ts";

const pagos = createClient(paymentsPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Entidades

| Tabla | Columnas |
|---|---|
| `pag_intentos` | `ipago` (pk), `iapp`, `itiquete`, `monto`, `moneda`, `metodo`, `banco`, `proveedor`, `estado`, `referencia` (unica), `url_pago`, `comprobante`, `jdatos` (json), `fhcre`, `fhact`, `medio_pago`, `txn_id`, `fh_pago`, `motivo`, `numero_comprobante` |
| `pag_eventos` | `id`, `iapp`, `ipago`, `clase`, `estadoAnterior`, `estado`, `datos` (json), `fhcre` |

- `ipago` es el id interno del intento (`pg_...`); `referencia` es su **token publico**: lo que lleva el cliente para
  consultar su pago y subir su comprobante (no se adivina).
- `metodo`: `transferencia | tarjeta | efectivo`. `banco`: texto libre (lo declara la app: `nequi`, `breb`... ).
- `proveedor`: `simulado | wompi | stripe | mercadopago | manual` (`manual` es el interno de la transferencia y del
  efectivo: no hay pasarela, hay una cuenta y un comprobante).
- `estado`: `creado | pendiente | en_verificacion | aprobado | rechazado | anulado | error | expirado` (**ocho** estados).
- `medio_pago`, `txn_id`, `fh_pago` y `motivo` son los datos de la **transaccion** (los da el proveedor: el medio real
  —CARD, PSE, NEQUI, DAVIPLATA, BANCOLOMBIA_QR…, el id `txn_…`—, la hora del pago y el motivo del rechazo).
- `numero_comprobante` es el numero del comprobante de pago (`COM-{fecha}-{secuencia}`; la secuencia es de la app y del
  dia).
- `comprobante` es el id del archivo subido (el del plugin de archivos).
- `jdatos` guarda lo del metodo: las instrucciones, los datos de la cuenta, el canal y la descripcion; y lo de la
  factura: `items` (los conceptos), `empresa`, `cliente` y `dinero` (el desglose).
- `pag_eventos` es el historial: alta, comprobante, cambio de estado, webhook, verificacion y transicion rechazada.

**El seed suma las columnas nuevas** (`medio_pago`, `txn_id`, `fh_pago`, `motivo`, `numero_comprobante`) la primera vez que
corre: no borra ni cambia nada viejo.

### Rutas

| Ruta | Seguridad | Que hace |
|---|---|---|
| `POST pagos/intento` | sesion | crea el intento (la app sale de la cabecera `x-app` o de la sesion) |
| `GET pagos/intento/{referencia}` | publica (el token) | el pago del cliente con sus instrucciones y su historial |
| `GET pagos/intento/{referencia}/historial` | publica (el token) | la bitacora de estados del pago (aislada por app) |
| `GET pagos/intento/{referencia}/comprobante` | publica (el token) | el comprobante de pago con su texto para WhatsApp |
| `POST pagos/s/comprobante` | publica (el token) | el cliente sube el comprobante: el pago pasa a `en_verificacion` |
| `POST pagos/s/verificar` | permiso `pagos.verificar` | un admin aprueba o rechaza el comprobante recibido |
| `POST pagos/s/webhook/{proveedor}` | publica (solo con firma valida) | el aviso del proveedor: mueve el pago |
| `GET pagos?estado=&metodo=&proveedor=&itiquete=&desde=&hasta=&page=&pageSize=` | permiso `pagos.ver` | la pagina de pagos de la app |
| `POST pagos/s/simular/{ipago}` | sesion | endpoint de pruebas: fuerza el resultado (el del proveedor simulado) |

`POST pagos/intento` acepta `{ metodo, monto, moneda?, banco?, itiquete?, proveedor?, descripcion?, items?, empresa?,
cliente?, dinero? }` y devuelve el intento con su `referencia`. `desde`/`hasta` filtran por la fecha de creacion (un solo
dia se toma entero). `POST pagos/s/verificar` exige `ipago` o `referencia`: sin ninguno responde 400.

### Maquina de estados

`creado → pendiente | en_verificacion | aprobado | rechazado | anulado | error | expirado`; `pendiente → en_verificacion |
aprobado | rechazado | anulado | error | expirado`; `en_verificacion → aprobado | rechazado | pendiente | anulado | error |
expirado`; `aprobado → anulado`; `rechazado → pendiente | anulado`; `anulado` es terminal; `error → pendiente | aprobado |
rechazado | anulado`; `expirado → pendiente | aprobado | anulado`.

**El mapa canonico** de la palabra del proveedor al estado interno vive en el plugin: `stateOf(texto)`, `MAPA_ESTADO_PAGO`
y `MAPA_ESTADO_WOMPI` (`src/03-plugins/05-operations-and-payments/pag-payments/schemas.ts`), con `ESTADO_PASADELA` al reves (el estado interno → la palabra
del proveedor). No hay un segundo mapa en el sistema: `cancelled`/`canceled` es `anulado` y `declined`/`failed` es
`rechazado`.

El cambio de estado valida la transicion, deja el evento en `pag_eventos` y avisa al consumidor con
`services.alCambiarEstado(intento, anterior, evento?)` (para notificar por WhatsApp y mover el tiquete del CRM). En el alta
el anterior es `null`. El verbo `moverEstado(ipago, nuevo, clase?, datos?)` es la variante que **no lanza**: si la
transicion no vale, la deja registrada en el historial (clase `transicion`) y devuelve `{ok: false, error}` (la
conciliacion no debe caerse por un pago ya cerrado).

### Proveedores (adaptadores)

El contrato es `ProveedorPago`:

```ts
type ProveedorPago = {
  nombre: "simulado" | "wompi" | "stripe" | "mercadopago" | "manual";
  habilitado: boolean;
  createIntent(intento: IntentoPago): Promise<{ referencia: string; url_pago?: string; txn_id?: string; medio?: string }>;
  verificar(referencia: string, txn_id?: string | null): Promise<EstadoPago>;
  detalle?(referencia: string, txn_id?: string | null): Promise<{ estado: EstadoPago; txn_id?: string; medio?: string; fh_pago?: string; motivo?: string }>;
  webhook(request: Request): Promise<{ referencia: string; estado: EstadoPago; txn_id?: string; medio?: string; fh_pago?: string; motivo?: string } | null>;
};
```

- **Sin llave en la configuracion el adaptador queda DESHABILITADO y lo dice**: el intento no se crea ("El proveedor
  «wompi» no esta habilitado: falta la llave en la configuracion") y el webhook se rechaza con el mismo motivo.
  `habilitado: false` apaga un adaptador que si tiene llave.
- `simulado` (siempre activo): aprueba o rechaza segun la regla de `cfg.proveedores.simulado.regla`
  (`aprueba`, `rechaza`, `monto` con `montoMaximo`, o `pendiente`); su webhook se firma con HMAC-SHA256 en la cabecera
  `x-simulado-firma`.
- `wompi`, `stripe` y `mercadopago` siguen el esquema real de cada uno: el `url_pago` es el checkout del proveedor y el
  webhook llega con su firma.
- `detalle?` es opcional: si el adaptador lo trae, el plugin guarda con el estado el id de transaccion, el medio real, la
  hora del pago y el motivo (y el webhook los guarda tambien).

#### Firmas de los webhooks

| Proveedor | Como firma | Como se verifica |
|---|---|---|
| Wompi | `signature.checksum` del evento | `SHA256(valores de signature.properties en su orden + timestamp + secreto)` (las dos formas de `properties`: objeto o arreglo de rutas) |
| Stripe | cabecera `stripe-signature: t=<ts>,v1=<firma>` | `HMAC-SHA256(<llave>, "<ts>.<cuerpo>")` (tolerancia de 5 minutos) |
| MercadoPago | cabeceras `x-signature: ts=<ts>,v1=<firma>` y `x-request-id` | `HMAC-SHA256(<llave>, "id:<data.id>;request-id:<x-request-id>;ts:<ts>;")` con la parte alfanumerica de la llave en minusculas |

La comparacion es en tiempo constante. Sin firma valida la ruta responde 401 y el pago no se mueve.

#### El adaptador de Wompi de la plataforma (LEGADO)

- El monto viaja en **centavos** (`amount_in_cents`): el monto del intento es en pesos, salvo `centavos: true`.
- El host sale de `cfg.entorno` (`produccion` o `sandbox`); `cfg.url` manda sobre el. Nunca `api.wompi.co` (no existe).
- `verificar`/`detalle` preguntan por el id de transaccion si lo hay y, si no, por `?reference=`.
- Crea una transaccion directa, no un payment link: la via **soportada** de Wompi en el ecosistema es el servicio BYOK del
  CRM (una sola implementacion de Wompi). Este adaptador sirve para pruebas y avisos.

### El comprobante de pago

`GET pagos/intento/{referencia}/comprobante` (o el verbo `comprobante(referencia)`) devuelve el comprobante:

```ts
{
  numero, fecha, empresa: { iapp, nombre }, cliente: { telefono, nombre } | null, referencia, estado, estado_pago,
  conceptos: [{ nombre, cantidad, valor_unitario, valor_total }], subtotal, comision, asume_comision, total,
  neto_empresa, medio_pago, txn_id, fh_pago, texto
}
```

- Los conceptos salen de `jdatos.items`; si no hay, uno solo con la `descripcion` y el monto.
- El subtotal es la suma de los conceptos; la comision, el total y el neto salen de `jdatos.dinero` (`bruto`, `comision`,
  `neto`, `asume_comision`); sin ellos, el total es el monto del intento y la comision 0.
- La empresa y el cliente son los que puso el consumidor: **no se inventa nada** (no hay NIT, direccion ni correo: no
  existen). `texto` es el comprobante en texto plano, listo para WhatsApp. No es una factura DIAN: es un comprobante
  interno y su texto lo dice.

### Montar

```ts
const router = createRouter(ctrls, { basePath: "/api", plugins: [pg] });
await router.seed();
```

Cliente:

```ts
const pg = createClient(paymentsPlugin, { baseUrl: "/api", headers: auth.headers });
const intento = await pg.createIntent({ metodo: "transferencia", monto: 25000, banco: "nequi" });
await pg.subirComprobante({ referencia: intento.referencia, comprobante: "arch_1" });
const mio = await pg.queryIntent(intento.referencia);
```

### Fijar la versión

Quien consume el plugin por CDN lo fija a un **SHA de 40 caracteres** (nunca `@main`). Cuando cambia el contrato (columnas, rutas, verbos, ganchos o el mapa de estados) hay que subir ese pin al commit de DER que trae el cambio.

### Pruebas

`tests/plugins/pag-payments/payments.test.ts` (caja negra sobre el router real): los tres metodos (transferencia con instrucciones,
comprobante y verificacion; efectivo con su texto de WhatsApp; tarjeta con el proveedor simulado que aprueba y que
rechaza), el proveedor sin llave (deshabilitado y lo dice), la firma del webhook de los tres proveedores (valida mueve el
pago, invalida responde 401), el aislamiento por app (lista, detalle, comprobante y verificacion) y el hook de cambio de
estado.

`tests/plugins/pag-payments/payments-wompi.test.ts`: el webhook de Wompi con la **forma real** del evento (`signature.properties` como
objeto y la transaccion en `data.data.transaction`) y con la forma antigua (arreglo de rutas), el checksum malo (401 y el
pago no se mueve), `createIntent` con Wompi (el monto en centavos, el host del entorno y la consulta por el id de
transaccion), los filtros `desde`/`hasta`, la ruta del historial con su aislamiento, `pagos/s/verificar` sin `ipago` ni
`referencia` (400), `moverEstado` con una transicion invalida (no lanza: la registra) y el comprobante de pago. El
`fetch` de Wompi es simulado en todas: nunca sale a la red.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permissions]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `210-Pagos`.

## Código

La carpeta del plugin es `src/03-plugins/05-operations-and-payments/pag-payments/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
