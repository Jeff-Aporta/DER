---
title: Pagos
tags: [plugin, pag-pagos, der]
aliases: [pag-pagos, pagos, 210-Pagos]
---

# Pagos

## Qué resuelve

Los intentos de pago de una app: cuánto se debe, cómo se paga (transferencia, tarjeta o efectivo) y en qué estado está.

Además, las **pasarelas compartidas**: las cuentas de cobro de la app (con sus llaves cifradas), el **reparto** por
empresa (el peso de cada pasarela, que dentro de cada método suma el 100 %) y los **valores de fábrica** de cada
proveedor (su comisión, su IVA y el enlace a su documentación).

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
- Varias empresas cobran con las **mismas cuentas** y cada una lleva su parte: eso es el reparto (los pesos en puntos
  básicos, `10000` = 100 %).
- Los proveedores cambian de comisión: eso son los **valores de fábrica** (datos, no código).

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/05-operacion-y-pagos/pag-pagos/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { pagosPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `pagos.intento` | `pag_intentos` | `pagos/intento` · `pagos/s/intentos` | no se publica por CRUD | Un intento de pago de una app: cuánto se debe, por qué método y proveedor, y en qué estado va. Su `referencia` es el token público con el que el cliente lo consulta. |
| `pagos.evento` | `pag_eventos` | `pagos/evento` · `pagos/s/eventos` | no se publica por CRUD | Un evento del historial de un intento de pago: alta, comprobante, cambio de estado, webhook, verificación o transición rechazada. |
| `pagos.pasarela` | `pag_pasarelas` | `pagos/pasarela` · `pagos/s/pasarelas` | completo | Una pasarela de cobro de la app: por que metodo cobra, con que proveedor, sus llaves (cifradas) y la comision que aplica. Las empresas se reparten entre las pasarelas con un peso. |
| `pagos.cuenta` | `pag_cuentas` | `pagos/cuenta` · `pagos/s/cuentas` | completo | Una cuenta de cobro: los datos con los que la empresa recibe (banco, numero, titular y la llave Bre-B). Es la fila que el reparto pesa. |
| `pagos.reparto` | `pag_repartos` | `pagos/reparto` · `pagos/s/repartos` | completo | El reparto de una empresa: el peso (en puntos basicos) de cada una de sus pasarelas. Los pesos de un metodo suman 100 %. |
| `pagos.valor` | `pag_valores` | `pagos/valor` · `pagos/s/valores` | completo | Los valores de FABRICA de un proveedor: su comision, su IVA y el enlace a su documentacion. Los datos, no el codigo. |

## Columnas por entidad

### `pag_intentos` (pagos.intento)

Intentos de pago por app, con el método, el proveedor, el estado y los datos de la transacción.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `ipago` | varchar(40) | PK | no | — | — | Id interno del intento de pago (`pg_...`). |
| `iapp` | varchar(40) |  | no | — | — | App (instancia de negocio) dueña del intento; una app nunca ve los pagos de otra. |
| `itiquete` | varchar(40) |  | sí | — | — | Id del tiquete al que se asocia el pago, si lo hay. |
| `iempresa` | varchar(40) |  | sí | — | — | Empresa que cobra (la que tiene el reparto de sus cuentas). |
| `ipasarela` | varchar(40) |  | sí | — | — | Pasarela por la que se cobra (la cuenta que quedo elegida en el reparto). |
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

### `pag_pasarelas` (pagos.pasarela)

Tabla `pag_pasarelas`: una fila por pasarela de cobro de la app (no es de una empresa).

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `ipasarela` | varchar(40) | PK | no | — | texto base 36 que genera el motor | Identificador de la pasarela: texto en base 36 que genera el motor. |
| `iapp` | varchar(40) |  | sí | — | — | App (instancia de negocio) duena de la pasarela (la pone el servidor: la de la peticion). |
| `metodo` | string |  | no | — | `linea` · `transferencia` · `efectivo` | Como cobra: `linea` (lo resuelve un proveedor), `transferencia` (a una cuenta) o `efectivo`. |
| `proveedor` | string |  | no | — | `simulado` · `wompi` · `stripe` · `mercadopago` · `manual` | Quien procesa el cobro: `simulado`, `wompi`, `stripe`, `mercadopago` o `manual`. |
| `nombre` | varchar(120) |  | no | — | — | Nombre de la pasarela (lo ve la gente). |
| `llaves` | json |  | sí | — | — | Las llaves del proveedor, CIFRADAS: nunca se devuelven (solo sale la mascara). |
| `mascara` | varchar(40) |  | sí | — | — | La mascara de las llaves (los ultimos caracteres): es lo unico que se ve. |
| `pct_bp` | int |  | sí | — | — | Comision propia en puntos basicos (10000 = 100 %); nula = la de fabrica del proveedor. |
| `fijo` | int |  | sí | — | — | Comision fija (en la unidad menor del dinero); nula = la de fabrica. |
| `iva_bp` | int |  | sí | — | — | IVA de la comision en puntos basicos; nulo = el de fabrica. |
| `bactiva` | bool |  | no | `true` | — | Si la pasarela se puede usar en el reparto. |
| `fhcre` | datetime |  | sí | — | — | Fecha y hora de alta de la pasarela. |

### `pag_cuentas` (pagos.cuenta)

Tabla `pag_cuentas`: una fila por cuenta de cobro (de una pasarela de transferencia o de linea).

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `icuenta` | varchar(40) | PK | no | — | texto base 36 que genera el motor | Identificador de la cuenta: texto en base 36 que genera el motor. |
| `iapp` | varchar(40) |  | sí | — | — | App duena de la cuenta (la pone el servidor). |
| `ipasarela` | varchar(40) |  | no | — | — | Pasarela a la que pertenece la cuenta. |
| `metodo` | string |  | sí | — | `linea` · `transferencia` · `efectivo` | Metodo de la pasarela a la que pertenece la cuenta (lo pone el servidor). |
| `banco` | varchar(60) |  | sí | — | — | Banco de la cuenta. |
| `tipo` | varchar(40) |  | sí | — | — | Tipo de cuenta (ahorro, corriente…). |
| `numero` | varchar(60) |  | sí | — | — | Numero de la cuenta. |
| `titular` | varchar(160) |  | sí | — | — | Titular de la cuenta. |
| `documento` | varchar(40) |  | sí | — | — | Documento del titular. |
| `breb_tipo` | varchar(20) |  | sí | — | — | Tipo de la llave Bre-B (si la hay). |
| `breb_valor` | varchar(200) |  | sí | — | — | La llave Bre-B (si la hay). |
| `bactiva` | bool |  | no | `true` | — | Si la cuenta se puede elegir en un cobro. |

### `pag_repartos` (pagos.reparto)

Tabla `pag_repartos`: una fila por pasarela en el reparto de una empresa.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | texto base 36 que genera el motor | Identificador del reparto: texto en base 36 que genera el motor. |
| `iapp` | varchar(40) |  | sí | — | — | App duena del reparto (la pone el servidor). |
| `iempresa` | varchar(40) |  | no | — | — | Empresa a la que pertenece el reparto. |
| `ipasarela` | varchar(40) |  | no | — | — | Pasarela que recibe esta parte. |
| `metodo` | string |  | sí | — | `linea` · `transferencia` · `efectivo` | Metodo de la pasarela (los pesos se suman dentro de cada metodo; lo pone el servidor). |
| `peso_bp` | int |  | no | — | — | Peso de la pasarela en puntos basicos (10000 = 100 %). |
| `bactiva` | bool |  | no | `true` | — | Si la empresa sigue usando esta pasarela. |
| `fhcre` | datetime |  | sí | — | — | Fecha y hora del reparto (desde aqui empieza a contar el reparto). |

### `pag_valores` (pagos.valor)

Tabla `pag_valores`: una fila por proveedor con sus valores de fabrica.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `ivalor` | varchar(40) | PK | no | — | texto base 36 que genera el motor | Identificador del valor: texto en base 36 que genera el motor. |
| `proveedor` | string | único | no | — | `simulado` · `wompi` · `stripe` · `mercadopago` · `manual` | Proveedor al que pertenece este valor de fabrica. |
| `pct_bp` | int |  | no | — | — | Comision de fabrica en puntos basicos (10000 = 100 %). |
| `iva_bp` | int |  | no | — | — | IVA de fabrica de la comision, en puntos basicos. |
| `fijo` | int |  | no | — | — | Comision fija de fabrica (en la unidad menor del dinero). |
| `url_doc` | varchar(500) |  | sí | — | — | Enlace a la documentacion del proveedor. |
| `fhactual` | datetime |  | sí | — | — | Fecha del valor de fabrica (cuando se actualizo). |

## Rutas

### CRUD de las entidades

| Entidad | Colección | Un registro | Acciones | Seguridad |
| --- | --- | --- | --- | --- |
| `pagos.pasarela` | `/pagos/s/pasarelas` | `/pagos/pasarela/{ipasarela}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | según la acción |
| `pagos.cuenta` | `/pagos/s/cuentas` | `/pagos/cuenta/{icuenta}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | según la acción |
| `pagos.reparto` | `/pagos/s/repartos` | `/pagos/reparto/{id}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | según la acción |
| `pagos.valor` | `/pagos/s/valores` | `/pagos/valor/{ivalor}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | según la acción |

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/pagos/s/reparto` | `guardarReparto` | pública | `POST pagos/s/reparto`: guarda el reparto ENTERO de una empresa (el peso de cada una de sus pasarelas; dentro de cada metodo los pesos suman 100 %). |
| GET | `/pagos/s/resumen` | `resumen` | pública | `GET pagos/s/resumen?iempresa=&desde=&hasta=`: el total cobrado y, por cuenta, lo recibido, los cobros y los porcentajes (real y pedido). |
| POST | `/pagos/intento` | `crearIntento` | sesión | `POST pagos/intento`: crea el intento de pago de la app (la app sale de la cabecera `x-app` o de la sesión) y devuelve su `referencia`. |
| GET | `/pagos/intento/{referencia}` | `consultaIntento` | pública | `GET pagos/intento/{referencia}`: el pago del cliente con su token, con su estado, instrucciones e historial. |
| GET | `/pagos/intento/{referencia}/historial` | `historialIntento` | pública | `GET pagos/intento/{referencia}/historial`: la bitácora de estados del pago. |
| GET | `/pagos/intento/{referencia}/comprobante` | `comprobanteIntento` | pública | `GET pagos/intento/{referencia}/comprobante`: el comprobante de pago (número, fecha, empresa, cliente, conceptos, subtotal, comisión, total, estado y texto para WhatsApp). |
| POST | `/pagos/s/comprobante` | `subirComprobante` | pública | `POST pagos/s/comprobante`: el cliente sube el comprobante de su transferencia y el pago pasa a `en_verificacion`. |
| POST | `/pagos/s/verificar` | `verificarPago` | pública | `POST pagos/s/verificar`: un admin con el permiso `pagos.verificar` aprueba o rechaza el comprobante recibido. |
| POST | `/pagos/s/webhook/{proveedor}` | `webhookPago` | pública | `POST pagos/s/webhook/{proveedor}`: el aviso del proveedor, aceptado solo con la firma válida de su llave; mueve el estado del pago. |
| GET | `/pagos/s` | `listarPagos` | pública | `GET pagos`: la página de pagos de la app, filtrable por estado, método, proveedor y tiquete; exige el permiso `pagos.ver`. |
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
| `cifrado` | objeto | — |

```ts
const pg = crearPagos({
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
| `pagos.pasarela` | sí | sí | todas | `prePost` · `prePut` |
| `pagos.cuenta` | sí | sí | todas | `prePost` · `prePut` |
| `pagos.reparto` | sí | sí | todas | `prePost` · `prePut` |
| `pagos.valor` | sí | sí | todas | `prePost` · `prePut` |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 9: `POST /pagos/s/reparto`, `GET /pagos/s/resumen`, `GET /pagos/intento/{referencia}`, `GET /pagos/intento/{referencia}/historial`, `GET /pagos/intento/{referencia}/comprobante`, `POST /pagos/s/comprobante`, … | ninguna sesión |
| sesión | 2: `POST /pagos/intento`, `POST /pagos/s/simular/{ipago}` | una sesión válida |
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | 24: `GET /pagos/pasarela/{ipasarela}`, `POST /pagos/pasarela`, `PUT /pagos/pasarela/{ipasarela}`, `DELETE /pagos/pasarela/{ipasarela}`, `GET /pagos/s/pasarelas`, `GET /pagos/s/pasarelas?q=<QuerySpec>`, … | lo que decida la definición de seguridad de la entidad, acción por acción |

Las pasarelas, sus cuentas, su reparto y los valores de fábrica se administran por CRUD con dos acciones:
`pasarelas.ver` (leer) y `pasarelas.administrar` (escribir). El reparto entero se guarda por
`POST pagos/s/reparto` (acción `pasarelas.administrar`) y el resumen se pide por `GET pagos/s/resumen`
(acción `pasarelas.ver`).

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/pag-pagos-01.json","alt":"Diagrama er 1 de pag-pagos","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":757}
```

Versión estática: [SVG](../999-Adjuntos/er/pag-pagos.svg) · [PNG](../999-Adjuntos/er/pag-pagos.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/pag-pagos-02.json","alt":"Diagrama component-diagram 2 de pag-pagos","atributos":"diagram-style=paradigm","ancho":934,"alto":629}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### post · `POST /pagos/pasarela`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-03.json","alt":"Diagrama flowchart 3 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":592}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-04.json","alt":"Diagrama sequence 4 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":537}
```

---

### list · `GET /pagos/s/pasarelas`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-05.json","alt":"Diagrama flowchart 5 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":494}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-06.json","alt":"Diagrama sequence 6 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":468}
```

---

### post · `POST /pagos/cuenta`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-07.json","alt":"Diagrama flowchart 7 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":614}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-08.json","alt":"Diagrama sequence 8 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":547}
```

---

### list · `GET /pagos/s/cuentas`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-09.json","alt":"Diagrama flowchart 9 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":487}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-10.json","alt":"Diagrama sequence 10 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":468}
```

---

### post · `POST /pagos/reparto`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-11.json","alt":"Diagrama flowchart 11 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":635}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-12.json","alt":"Diagrama sequence 12 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":547}
```

---

### list · `GET /pagos/s/repartos`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-13.json","alt":"Diagrama flowchart 13 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":456}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-14.json","alt":"Diagrama sequence 14 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":468}
```

---

### post · `POST /pagos/valor`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-15.json","alt":"Diagrama flowchart 15 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":629}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-16.json","alt":"Diagrama sequence 16 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":556}
```

---

### list · `GET /pagos/s/valores`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-17.json","alt":"Diagrama flowchart 17 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":452}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-18.json","alt":"Diagrama sequence 18 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":468}
```

---

### guardarReparto · `POST /pagos/s/reparto`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-19.json","alt":"Diagrama flowchart 19 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":649}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-20.json","alt":"Diagrama sequence 20 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":716}
```

---

### resumen · `GET /pagos/s/resumen`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-21.json","alt":"Diagrama flowchart 21 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":492}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-22.json","alt":"Diagrama sequence 22 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":878}
```

---

### crearIntento · `POST /pagos/intento`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-23.json","alt":"Diagrama flowchart 23 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":685}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-24.json","alt":"Diagrama sequence 24 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":795}
```

---

### consultaIntento · `GET /pagos/intento/{referencia}`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-25.json","alt":"Diagrama flowchart 25 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":424}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-26.json","alt":"Diagrama sequence 26 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":816}
```

---

### historialIntento · `GET /pagos/intento/{referencia}/historial`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-27.json","alt":"Diagrama flowchart 27 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":393}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-28.json","alt":"Diagrama sequence 28 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":726}
```

---

### comprobanteIntento · `GET /pagos/intento/{referencia}/comprobante`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-29.json","alt":"Diagrama flowchart 29 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":316}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-30.json","alt":"Diagrama sequence 30 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":686}
```

---

### subirComprobante · `POST /pagos/s/comprobante`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-31.json","alt":"Diagrama flowchart 31 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":630}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-32.json","alt":"Diagrama sequence 32 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":716}
```

---

### verificarPago · `POST /pagos/s/verificar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-33.json","alt":"Diagrama flowchart 33 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":681}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-34.json","alt":"Diagrama sequence 34 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":716}
```

---

### webhookPago · `POST /pagos/s/webhook/{proveedor}`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-35.json","alt":"Diagrama flowchart 35 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":419}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-36.json","alt":"Diagrama sequence 36 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":816}
```

---

### listarPagos · `GET /pagos/s`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-37.json","alt":"Diagrama flowchart 37 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":510}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-38.json","alt":"Diagrama sequence 38 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":862}
```

---

### simularPago · `POST /pagos/s/simular/{ipago}`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/pag-pagos-39.json","alt":"Diagrama flowchart 39 de pag-pagos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":733}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/pag-pagos-40.json","alt":"Diagrama sequence 40 de pag-pagos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":795}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { pagosServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";

const pagos = createServer(pagosServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [pagos] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { pagosPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";

const pagos = createClient(pagosPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Las pasarelas compartidas y su reparto

Las **pasarelas** son de la APP (no de una empresa): se registran una vez y las empresas se reparten entre ellas con un
peso. Los datos:

| Dato | Qué es |
| --- | --- |
| `pag_pasarelas` | la pasarela: `metodo` (`linea`, `transferencia`, `efectivo`), `proveedor`, `nombre`, las llaves (cifradas) y su comisión propia (`pct_bp`, `fijo`, `iva_bp`; nulos = los de fábrica) |
| `pag_cuentas` | la cuenta que recibe el dinero de una pasarela: banco, tipo, número, titular, documento y la llave Bre-B (hace falta cuenta o llave) |
| `pag_repartos` | el reparto de una empresa: el peso (`peso_bp`, en puntos básicos) de cada una de sus pasarelas |
| `pag_valores` | los valores de fábrica por proveedor: su comisión, su IVA y el enlace a su documentación (son datos, no código) |

Las reglas:

- Los pesos de una empresa suman **exactamente 10000** (100 %) dentro de cada método; el efectivo no lleva peso y una
  sola pasarela en el método vale el 100 % sin preguntar. El reparto se guarda **entero** (`POST /pagos/s/reparto`): si no
  suma, la respuesta es **422** con lo que falta o lo que sobra y **no se guarda nada**.
- Al cobrar, la cuenta que recibe es la que más lejos está de lo que le toca: la de mayor `peso x (total + este cobro) -
  recibido`; en empate, la de menor id. Una cuenta inactiva o sin datos no se elige.
- Las llaves se guardan **cifradas** (AES-GCM, con `cfg.cifrado.secreto`) y **nunca** vuelven en una respuesta: solo sale
  su máscara.
- El efectivo es de fábrica: **no se borra**; y tampoco se borra una pasarela con enlaces vivos (pagos sin pagar) o con
  repartos activos.
- El resumen (`GET /pagos/s/resumen?iempresa=&desde=&hasta=`) dice el total cobrado y, por cuenta, lo recibido, los
  cobros y los porcentajes (real y pedido).

El **elector de cuenta** es una función pura (`fns/reparto.ts`): `elegiCuenta(candidatos, total, cobro)` devuelve la
cuenta que más lejos está de lo que le toca. Se puede probar sin base de datos.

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

**El mapa canonico** de la palabra del proveedor al estado interno vive en el plugin: `estadoDe(texto)`, `MAPA_ESTADO_PAGO`
y `MAPA_ESTADO_WOMPI` (`src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts`), con `ESTADO_PASADELA` al reves (el estado interno → la palabra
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
  crearIntento(intento: IntentoPago): Promise<{ referencia: string; url_pago?: string; txn_id?: string; medio?: string }>;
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
const pg = createClient(pagosPlugin, { baseUrl: "/api", headers: auth.headers });
const intento = await pg.crearIntento({ metodo: "transferencia", monto: 25000, banco: "nequi" });
await pg.subirComprobante({ referencia: intento.referencia, comprobante: "arch_1" });
const mio = await pg.consultaIntento(intento.referencia);
```

### Fijar la versión

Quien consume el plugin por CDN lo fija a un **SHA de 40 caracteres** (nunca `@main`). Cuando cambia el contrato (columnas, rutas, verbos, ganchos o el mapa de estados) hay que subir ese pin al commit de DER que trae el cambio.

### Pruebas

`tests/plugins/pag-pagos/pagos.test.ts` (caja negra sobre el router real): los tres metodos (transferencia con instrucciones,
comprobante y verificacion; efectivo con su texto de WhatsApp; tarjeta con el proveedor simulado que aprueba y que
rechaza), el proveedor sin llave (deshabilitado y lo dice), la firma del webhook de los tres proveedores (valida mueve el
pago, invalida responde 401), el aislamiento por app (lista, detalle, comprobante y verificacion) y el hook de cambio de
estado.

`tests/plugins/pag-pagos/pagos-wompi.test.ts`: el webhook de Wompi con la **forma real** del evento (`signature.properties` como
objeto y la transaccion en `data.data.transaction`) y con la forma antigua (arreglo de rutas), el checksum malo (401 y el
pago no se mueve), `crearIntento` con Wompi (el monto en centavos, el host del entorno y la consulta por el id de
transaccion), los filtros `desde`/`hasta`, la ruta del historial con su aislamiento, `pagos/s/verificar` sin `ipago` ni
`referencia` (400), `moverEstado` con una transicion invalida (no lanza: la registra) y el comprobante de pago. El
`fetch` de Wompi es simulado en todas: nunca sale a la red.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `210-Pagos`.

## Código

La carpeta del plugin es `src/03-plugins/05-operacion-y-pagos/pag-pagos/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
