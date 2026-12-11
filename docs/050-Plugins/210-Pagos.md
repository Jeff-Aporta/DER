---
title: "Pagos: intentos de pago por app (transferencia, tarjeta y efectivo)"
Estado: vigente
Autor: 
tags: [plugins, pagos, iapp, transferencia, tarjeta, efectivo, proveedores, webhook]
aliases: [Pagos, pagos]
---

# Pagos

Los **intentos de pago** de una app: cuanto se debe, como se paga y en que estado queda. Todo esta **aislado por `iapp`**
(la instancia de negocio: `riogo24`, un hotel, una tienda): una app nunca ve los pagos de otra.

Tres metodos:

| Metodo | Como funciona | Quien lo resuelve |
|---|---|---|
| `transferencia` | el cliente recibe las instrucciones (los datos de la cuenta de la app) y sube el comprobante; el pago pasa a `en_verificacion` | un admin con el permiso `pagos.verificar` |
| `tarjeta` | el pago lo resuelve un proveedor (por defecto `wompi`, pero el consumidor manda: el CRM usa `simulado` y su Wompi real es BYOK): el cliente paga en el `url_pago` | el proveedor (su webhook) |
| `efectivo` | el pago queda `pendiente` con el texto de acordarlo por el canal configurado (`whatsapp` por defecto) | el comercio, por ese canal |

## Entidades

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

## Rutas

> Las rutas de este plugin se declaran en el JSON con el token del espacio de nombres (`@plural/…`), que el motor expande
> dentro del plugin: `@plural/intento` = `pagos/intento`. **La URL servida no cambia**; sólo se compacta el prefijo
> repetido.

| Ruta | Seguridad | Que hace |
|---|---|---|
| `POST @plural/intento` | sesion | crea el intento (la app sale de la cabecera `x-app` o de la sesion) |
| `GET @plural/intento/{referencia}` | publica (el token) | el pago del cliente con sus instrucciones y su historial |
| `GET @plural/intento/{referencia}/historial` | publica (el token) | la bitacora de estados del pago (aislada por app) |
| `GET @plural/intento/{referencia}/comprobante` | publica (el token) | el comprobante de pago con su texto para WhatsApp |
| `POST @plural/comprobante` | publica (el token) | el cliente sube el comprobante: el pago pasa a `en_verificacion` |
| `POST @plural/verificar` | permiso `pagos.verificar` | un admin aprueba o rechaza el comprobante recibido |
| `POST @plural/webhook/{proveedor}` | publica (solo con firma valida) | el aviso del proveedor: mueve el pago |
| `GET @plural?estado=&metodo=&proveedor=&itiquete=&desde=&hasta=&page=&pageSize=` | permiso `pagos.ver` | la pagina de pagos de la app |
| `POST @plural/simular/{ipago}` | sesion | endpoint de pruebas: fuerza el resultado (el del proveedor simulado) |

`POST @plural/intento` acepta `{ metodo, monto, moneda?, banco?, itiquete?, proveedor?, descripcion?, items?, empresa?,
cliente?, dinero? }` y devuelve el intento con su `referencia`. `desde`/`hasta` filtran por la fecha de creacion (un solo
dia se toma entero). `POST @plural/verificar` exige `ipago` o `referencia`: sin ninguno responde 400.

## Maquina de estados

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

## Proveedores (adaptadores)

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

### Firmas de los webhooks

| Proveedor | Como firma | Como se verifica |
|---|---|---|
| Wompi | `signature.checksum` del evento | `SHA256(valores de signature.properties en su orden + timestamp + secreto)` (las dos formas de `properties`: objeto o arreglo de rutas) |
| Stripe | cabecera `stripe-signature: t=<ts>,v1=<firma>` | `HMAC-SHA256(<llave>, "<ts>.<cuerpo>")` (tolerancia de 5 minutos) |
| MercadoPago | cabeceras `x-signature: ts=<ts>,v1=<firma>` y `x-request-id` | `HMAC-SHA256(<llave>, "id:<data.id>;request-id:<x-request-id>;ts:<ts>;")` con la parte alfanumerica de la llave en minusculas |

La comparacion es en tiempo constante. Sin firma valida la ruta responde 401 y el pago no se mueve.

### El adaptador de Wompi de la plataforma (LEGADO)

- El monto viaja en **centavos** (`amount_in_cents`): el monto del intento es en pesos, salvo `centavos: true`.
- El host sale de `cfg.entorno` (`produccion` o `sandbox`); `cfg.url` manda sobre el. Nunca `api.wompi.co` (no existe).
- `verificar`/`detalle` preguntan por el id de transaccion si lo hay y, si no, por `?reference=`.
- Crea una transaccion directa, no un payment link: la via **soportada** de Wompi en el ecosistema es el servicio BYOK del
  CRM (una sola implementacion de Wompi). Este adaptador sirve para pruebas y avisos.

## Configuracion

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

## El comprobante de pago

`GET @plural/intento/{referencia}/comprobante` (o el verbo `comprobante(referencia)`) devuelve el comprobante:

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

## Montar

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

## El pin del CRM

El CRM (y cualquier consumidor) usa este plugin por CDN, con un **SHA de 40 hex** fijado en su `deno.json` (nunca
`@main`). Cuando cambia el contrato (columnas, rutas, verbos, hook o el mapa canonico) hay que **subir el pin** al SHA del
commit de DER que trae el cambio: el detalle de que cambio y que hay que revisar del lado del CRM esta en la skill
`agents/skills/pagos.md` (seccion "El pin en api-crm").

## Pruebas

`tests/plugins/pagos.test.ts` (caja negra sobre el router real): los tres metodos (transferencia con instrucciones,
comprobante y verificacion; efectivo con su texto de WhatsApp; tarjeta con el proveedor simulado que aprueba y que
rechaza), el proveedor sin llave (deshabilitado y lo dice), la firma del webhook de los tres proveedores (valida mueve el
pago, invalida responde 401), el aislamiento por app (lista, detalle, comprobante y verificacion) y el hook de cambio de
estado.

`tests/plugins/pagos-wompi.test.ts`: el webhook de Wompi con la **forma real** del evento (`signature.properties` como
objeto y la transaccion en `data.data.transaction`) y con la forma antigua (arreglo de rutas), el checksum malo (401 y el
pago no se mueve), `crearIntento` con Wompi (el monto en centavos, el host del entorno y la consulta por el id de
transaccion), los filtros `desde`/`hasta`, la ruta del historial con su aislamiento, `@plural/verificar` sin `ipago` ni
`referencia` (400), `moverEstado` con una transicion invalida (no lanza: la registra) y el comprobante de pago. El
`fetch` de Wompi es simulado en todas: nunca sale a la red.
