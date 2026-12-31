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

## Configuración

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

## Permisos y seguridad

Las pasarelas, sus cuentas, su reparto y los valores de fábrica se administran por CRUD con dos acciones:
`pasarelas.ver` (leer) y `pasarelas.administrar` (escribir). El reparto entero se guarda por
`POST pagos/s/reparto` (acción `pasarelas.administrar`) y el resumen se pide por `GET pagos/s/resumen`
(acción `pasarelas.ver`).

## Rutas

## Ejemplos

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
