---
title: "Skill: pagos (intentos por app)"
tags: [der, skills]
aliases: [pagos]
---

# Skill: pagos (intentos por app)

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/050-Plugins/pag-pagos.md`

## Que es

Los **intentos de pago** de una APP (aislados por `iapp`: `riogo24`, un hotel, una tienda). Tres metodos:
`transferencia` (instrucciones con la cuenta de la app + comprobante + verificacion de un admin), `tarjeta` (la resuelve
un proveedor) y `efectivo` (se acuerda por el canal configurado, whatsapp por defecto).

Cada cambio de estado avisa al consumidor: `services.alCambiarEstado(intento, anterior, evento?)` (para notificar y mover el
tiquete del CRM). El tercer argumento es el evento del cambio (`clase`, `estadoAnterior`, `estado`, `datos`).

Ademas del pago, el plugin guarda los datos de la **transaccion** (medio real, id de transaccion, hora del pago y motivo)
y arma el **comprobante de pago** (numero, fecha, empresa, cliente, conceptos, subtotal, comision, total, estado,
referencia y un texto para WhatsApp).

## Montar

```ts
const pg = crearPagos({ db, cfg: { cuentas: { riogo24: { banco: "nequi", numero: "3001234567" } } }, services: { alCambiarEstado } });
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

## Tablas

| tabla | columnas |
|---|---|
| `pag_intentos` | `ipago` (pk), `iapp`, `itiquete`, `monto`, `moneda`, `metodo`, `banco`, `proveedor`, `estado`, `referencia` (unica), `url_pago`, `comprobante`, `jdatos` (json), `fhcre`, `fhact`, `medio_pago`, `txn_id`, `fh_pago`, `motivo`, `numero_comprobante` |
| `pag_eventos` | `id`, `iapp`, `ipago`, `clase`, `estadoAnterior`, `estado`, `datos` (json), `fhcre` |
| `pag_pasarelas` | `ipasarela` (pk), `iapp`, `metodo`, `proveedor`, `nombre`, `llaves` (json, cifradas), `mascara`, `pct_bp`, `fijo`, `iva_bp`, `bactiva`, `fhcre` |
| `pag_cuentas` | `icuenta` (pk), `iapp`, `ipasarela`, `metodo`, `banco`, `tipo`, `numero`, `titular`, `documento`, `breb_tipo`, `breb_valor`, `bactiva` |
| `pag_repartos` | `id` (pk), `iapp`, `iempresa`, `ipasarela`, `metodo`, `peso_bp`, `bactiva`, `fhcre` |
| `pag_valores` | `ivalor` (pk), `proveedor` (unico), `pct_bp`, `iva_bp`, `fijo`, `url_doc`, `fhactual` |

- `ipago`: id interno (`pg_...`). `referencia`: token publico (el que lleva el cliente).
- `metodo`: `transferencia | tarjeta | efectivo`. `banco`: texto libre (lo declara la app).
- `proveedor`: `simulado | wompi | stripe | mercadopago | manual`.
- `estado`: `creado | pendiente | en_verificacion | aprobado | rechazado | anulado | error | expirado` (**ocho**).
- `medio_pago`, `txn_id`, `fh_pago`, `motivo`: los datos de la transaccion que dio el proveedor (CARD, PSE, NEQUI…; el id
  `txn_...`; la hora del pago; el motivo del rechazo).
- `numero_comprobante`: el numero del comprobante de pago (`COM-{fecha}-{secuencia}`, la secuencia es de la app y del dia).
- `jdatos`: lo del metodo (instrucciones, cuenta, canal, descripcion) y lo de la factura (`items`, `empresa`, `cliente`,
  `dinero`).

**El seed suma las columnas nuevas** (`medio_pago`, `txn_id`, `fh_pago`, `motivo`, `numero_comprobante`) la primera vez que
corre: no borra ni cambia nada viejo. Correr el seed al desplegar.

## Rutas

| Ruta | Que hace |
|---|---|
| `POST pagos/intento` | crea el intento (la app sale de la cabecera `x-app` o de la sesion) |
| `GET pagos/intento/{referencia}` | el pago del cliente con sus instrucciones y su historial (publica: el token) |
| `GET pagos/intento/{referencia}/historial` | la bitacora de estados del pago (publica: el token; aislada por app) |
| `GET pagos/intento/{referencia}/comprobante` | el comprobante de pago con su texto para WhatsApp (publica: el token) |
| `POST pagos/s/comprobante` | el cliente sube el comprobante: pasa a `en_verificacion` (publica: el token) |
| `POST pagos/s/verificar` | un admin (permiso `pagos.verificar`) aprueba o rechaza (hace falta `ipago` o `referencia`) |
| `POST pagos/s/webhook/{proveedor}` | el aviso del proveedor (publica, solo con firma valida) |
| `GET pagos?estado=&metodo=&proveedor=&itiquete=&desde=&hasta=&page=&pageSize=` | la pagina de pagos de la app (permiso `pagos.ver`) |
| `POST pagos/s/simular/{ipago}` | endpoint de pruebas: fuerza el resultado |
| `POST pagos/s/reparto` | guarda el reparto ENTERO de una empresa (permiso `pasarelas.administrar`): si los pesos de un metodo no suman el 100 % da 422 y no guarda nada |
| `GET pagos/s/resumen?iempresa=&desde=&hasta=` | el total cobrado y, por cuenta, lo recibido, los cobros y los porcentajes (permiso `pasarelas.ver`) |

`desde`/`hasta` filtran por la fecha de creacion (un solo dia se toma entero: de 00:00 a 23:59:59).

## Las rutas: los comodines `@ # $ %`

Las rutas del plugin se declaran en su JSON (`index.ts`) con los **comodines** de la gramática (cada uno con UN solo
significado):

| Comodín | Cita a | Ejemplo (este plugin) | Se expande a |
|---|---|---|---|
| `@name` `@singular` `@plural` | el espacio de nombres del PLUGIN | `@plural/verificar` | `pagos/verificar` |
| `@<clave>#<attr>` | una ENTIDAD del plugin (su clave en `entities`) | `@intentos#singular` | `pagos/intento` (su `singular` RESUELTO) |
| `$<clave>` | el `path` de un PATH IRREGULAR del plugin | — | — |
| `%<clave>` | un ALIAS del plugin (la tabla `alias` o el `alias:` de una ruta) | `%intento/historial` | `pagos/intento/{referencia}/historial` |

```jsonc
// src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts
alias: { intento: "@intentos#singular/{referencia}" },  // %intento -> pagos/intento/{referencia}
entities: {
  intentos: { name: "@name.intento", singular: "@singular/intento", plural: "@plural/intentos", ... },
  eventos:  { name: "@name.evento",  singular: "@singular/evento",  plural: "@plural/eventos", ... },
},
irregularPaths: {
  crearIntento:     { method: "POST", path: "@intentos#singular", ... },        // = pagos/intento
  consultaIntento:  { method: "GET",  path: "%intento", ... },                  // = pagos/intento/{referencia}
  historialIntento: { method: "GET",  path: "%intento/historial", ... },        // = pagos/intento/{referencia}/historial
  comprobanteIntento: { method: "GET", path: "%intento/comprobante", ... },    // = pagos/intento/{referencia}/comprobante
  verificarPago:    { method: "POST", path: "@plural/verificar", ... },         // = pagos/verificar
},
```

- **Un comodín NO cambia la URL servida**: sólo la compacta. `%intento/historial` se sigue sirviendo en
  `pagos/intento/{referencia}/historial`.
- **`%` es para el fragmento con PARÁMETROS** (`%intento` lleva el `{referencia}`); `@<clave>#<attr>` es para el
  atributo de una entidad; `@plural`/`@singular`, para el espacio de nombres del plugin.
- **Son HERMÉTICOS**: un comodín sólo vale dentro de este plugin (nunca se ve el de otro).
- **Son OPCIONALES**: un `path` literal y extenso (`pagos/intento/{referencia}/historial`) sigue siendo válido y sirve
  lo mismo.
- El motor **FALLA al cargar** el plugin si un comodín no existe, si una entidad se cita sin selector, si una clave se
  repite en un espacio o si hay un **ciclo** (`$a` → `$b` → `$a`).
- La gramática completa está en la skill `plugins.md` y en la spec `50-plugins.md` (W-PLG-148).

## Las pasarelas compartidas y su reparto

Las pasarelas son de la APP (no de una empresa): se registran una vez y las empresas se reparten entre ellas con un peso.

- `metodo` de la pasarela: `linea | transferencia | efectivo`. `pct_bp`, `fijo` e `iva_bp` nulos = los valores de
  fabrica del proveedor (`pag_valores`).
- Las **llaves** se cifran (AES-GCM con `cfg.cifrado.secreto`) y **nunca** se devuelven: solo sale la `mascara`.
- Una **cuenta** (`pag_cuentas`) necesita el numero de la cuenta o la llave Bre-B; su `metodo` lo pone el servidor.
- El **reparto** (`pag_repartos`) son los pesos (`peso_bp`, puntos basicos: `10000` = 100 %) de una empresa; dentro de
  cada metodo suman `10000` (el efectivo no lleva peso y una sola pasarela vale el 100 %). Se guarda entero: si no
  suma, `422` con lo que falta o lo que sobra y no se guarda nada.
- El **elector de cuenta** (funcion pura en `fns/reparto.ts`): la de mayor `peso x (total + este cobro) - recibido`; en
  empate, la de menor id. Una cuenta inactiva o sin datos no se elige.
- El efectivo es de fabrica: **no se borra**; y tampoco una pasarela con enlaces vivos o con repartos activos.
- Permisos: `pasarelas.ver` (ver) y `pasarelas.administrar` (escribir).

## Maquina de estados

`creado → pendiente | en_verificacion | aprobado | rechazado | anulado | error | expirado`; `pendiente → en_verificacion |
aprobado | rechazado | anulado | error | expirado`; `en_verificacion → aprobado | rechazado | pendiente | anulado | error |
expirado`; `aprobado → anulado`; `rechazado → pendiente | anulado`; `anulado` es terminal; `error → pendiente | aprobado |
rechazado | anulado`; `expirado → pendiente | aprobado | anulado`.

**EL MAPA CANONICO** (la palabra del proveedor → el estado interno) esta en el plugin: `estadoDe(texto)` y
`MAPA_ESTADO_PAGO` (`src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts`). No hay un segundo mapa: quien tenga su propio, que lo borre.
`MAPA_ESTADO_WOMPI` es el de Wompi (PENDING/APPROVED/DECLINED/VOIDED/ERROR/EXPIRED) y `ESTADO_PASADELA` el inverso (el
estado interno → la palabra del proveedor, la que ve el cliente).

`moverEstado(ipago, nuevo, clase?, datos?)` mueve el pago **sin lanzar**: si la transicion no vale, la deja registrada en
el historial (clase `transicion`) y devuelve `{ok: false, error}`. Para la conciliacion, que no debe caerse por un pago ya
cerrado. `cambiaEstado` (el interno) si lanza.

## Proveedores

El contrato es `ProveedorPago` (`nombre`, `habilitado`, `crearIntento`, `verificar`, `detalle?`, `webhook`). **Sin llave en
`cfg` el adaptador queda deshabilitado y lo dice** (el intento no se crea y el webhook se rechaza). `detalle?` es
opcional: si el adaptador lo trae, el plugin guarda con el estado el id de transaccion, el medio, la hora y el motivo.

| proveedor | regla (simulado) | firma de su webhook |
|---|---|---|
| `simulado` | `aprueba`, `rechaza`, `monto` (con `montoMaximo`) o `pendiente` | `x-simulado-firma`: HMAC-SHA256 del cuerpo |
| `wompi` | - | `signature.checksum` = `SHA256(valores de signature.properties en su orden + timestamp + secreto)` |
| `stripe` | - | `stripe-signature`: `v1` = HMAC-SHA256 de `<ts>.<cuerpo>` |
| `mercadopago` | - | `x-signature`: `v1` = HMAC-SHA256 de `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` |

La llave de MercadoPago se reduce a su parte alfanumerica en minusculas. Las comparaciones son en tiempo constante.

### El adaptador de Wompi (LEGADO)

- El checksum usa los **valores** de `signature.properties` en el orden en que llegan. `properties` llega como **objeto**
  (la forma real) o como arreglo de rutas (la forma antigua: se resuelven contra `data`). Las dos valen.
- El monto viaja en **centavos** (`amount_in_cents`): el monto del intento es en pesos, salvo `centavos: true` (el monto
  ya viene en centavos).
- El host sale de `cfg.entorno` (`produccion` o `sandbox`; `cfg.url` manda sobre el). **Nunca** `api.wompi.co` (no existe).
- `verificar`/`detalle` preguntan por el id de transaccion si lo hay y, si no, por `?reference=`.
- `habilitado: false` apaga un adaptador que si tiene llave.

**Es el adaptador legado de la plataforma**: crea una transaccion directa, no un payment link. La via **soportada** de
Wompi en el ecosistema es el servicio BYOK del CRM (la llave de cada empresa): una sola implementacion de Wompi. El
adaptador sirve para pruebas y avisos.

**El proveedor por defecto**: `cfg.proveedorTarjeta` (por defecto `wompi`) es el que usa el metodo `tarjeta`. El CRM
configura `simulado` (su Wompi real es BYOK): el que manda es el del consumidor, no el del plugin.

## Reglas

- Todo esta aislado por `iapp`: un pago de otra app es 404 (nunca se distingue).
- La app sale de la cabecera `x-app` o de la claim `iapp` de la sesion; sin app, la lista da 400.
- La transferencia necesita la cuenta de la app en `cfg.cuentas` (o `cfg.cuentaPorDefecto`): si no hay, 400.
- El efectivo queda `pendiente` con el texto `se acuerda por WhatsApp` (o por el canal de `cfg.canalEfectivo`).
- Cada cambio de estado deja evento y llama a `services.alCambiarEstado(intento, anterior, evento?)`.
- El webhook guarda en el intento los datos de la transaccion (medio, id, hora, motivo) y los deja tambien en el evento.

## El comprobante de pago

`GET pagos/intento/{referencia}/comprobante` (o el verbo `comprobante(referencia)`) devuelve:

```ts
{
  numero, fecha, empresa: { iapp, nombre }, cliente: { telefono, nombre } | null, referencia, estado, estado_pago,
  conceptos: [{ nombre, cantidad, valor_unitario, valor_total }], subtotal, comision, asume_comision, total,
  neto_empresa, medio_pago, txn_id, fh_pago, texto
}
```

- Los conceptos salen de `jdatos.items`; si no hay, uno solo con la `descripcion` y el monto.
- El subtotal es la suma de los conceptos; la comision y el total salen de `jdatos.dinero` (`bruto`, `comision`, `neto`,
  `asume_comision`); sin ellos, el total es el monto del intento y la comision 0.
- La empresa y el cliente son los que puso el consumidor al crear el intento: **no se inventa nada** (sin NIT, sin
  direccion, sin correo: no existen). `texto` es el comprobante en texto plano, listo para WhatsApp.

## Errores comunes

- Un proveedor sin llave da 400 al crear el intento y 400 en su webhook: falta configurarla.
- Un comprobante sobre un pago que no esta `pendiente` da 409; sobre un pago que no es transferencia, 400.
- Verificar un pago que no esta `en_verificacion` da 409; sin `ipago` ni `referencia`, 400.
- Un webhook sin firma valida da 401 y el pago no se mueve.
- `pagos/s/verificar` sin `ipago` ni `referencia` da 400 (no 404: no se sabe que pago es).

## El pin en api-crm

El CRM usa este plugin por CDN: `"@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<SHA de 40 hex>/"`.
**Nunca** `@main`.

**Lo que hay que pinear (contrato que cambio):**

| Que | Donde | Como lo ve el CRM |
|---|---|---|
| columnas nuevas | `pag_intentos` | `medio_pago`, `txn_id`, `fh_pago`, `motivo`, `numero_comprobante` (el tipo `IntentoPago` crece) |
| columnas nuevas | `pag_intentos` | `iempresa`, `ipasarela` (el intento recuerda que empresa cobra y por que pasarela) |
| tablas nuevas | `pag_pasarelas`, `pag_cuentas`, `pag_repartos`, `pag_valores` | las pasarelas compartidas, las cuentas de cada una, el reparto por empresa y los valores de fabrica |
| rutas | `POST pagos/s/reparto` y `GET pagos/s/resumen` | el CRM guarda el reparto de su empresa y lee cuanto se recibio en cada pasarela |
| hook | `services.alCambiarEstado` | tercer argumento opcional `evento` (`clase`, `estadoAnterior`, `estado`, `datos`) |
| rutas | `GET pagos/intento/{referencia}/historial` y `.../comprobante` | el CRM puede leer la bitacora y el comprobante por HTTP |
| verbos | `moverEstado`, `historialIntento`, `comprobante` | la conciliacion puede mover un pago sin lanzar |
| mapa canonico | `estadoDe`, `MAPA_ESTADO_PAGO`, `MAPA_ESTADO_WOMPI`, `ESTADO_PASADELA` | el CRM puede borrar sus tres mapas y usar el del plugin |
| adaptador | Wompi | centavos, host por entorno, checksum con `properties` como objeto, consulta por id de transaccion |

**El SHA:** el del commit de DER que trae este cambio (40 hex, nunca `@main`). El pin de `api-crm/deno.json` esta hoy en
`2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1`: hay que **subirlo** al SHA nuevo cuando el commit de DER exista. Este cambio
ya esta commiteado: el SHA es `20382f01ba00512dcd2a4e816efa014a3564255d` (las pasarelas compartidas con su reparto).

```bash
# 1. el SHA del commit de DER (el que lleva este cambio), en la raiz del repo
git rev-parse HEAD
# 2. subir el pin del CRM a ese SHA
#    api-crm/deno.json -> "imports": { "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<SHA>/" }
# 3. en el repo del CRM: el lock se rehace (deno cache) y se corre el gate
deno task test:all
```

**Que hay que revisar del lado del CRM al pinear:** que el tipo `IntentoPago` que usa siga cuadrando (si el CRM crea el
intento a mano, que no es por `crearIntento` del plugin, tiene que poner `numero_comprobante` para que el comprobante
tenga numero), que su `alCambiarEstado` acepte el tercer argumento, y que sus mapas de estado propios puedan delegar en
`estadoDe` del plugin (una sola verdad).

---

## Cambios en este commit (auditoría §5.4 - D-1..D-4)

### D-1: Estados y transiciones
- Mapa canónico `MAPA_ESTADO_PAGO` y `MAPA_ESTADO_WOMPI` completos (ya existían).
- Transiciones `TRANSICIONES_PAGO` validadas en `cambiaEstado` (lanza) y `moverEstado` (no lanza, registra error).
- Función `estadoDe(texto)` para delegar en una sola verdad.

### D-2: Campos de transacción/factura
**Campos ya existentes en `IntentoPago`:**
- `medio_pago` (string): medio real (CARD, PSE, NEQUI, DAVIPLATA, BANCOLOMBIA_QR, etc.)
- `txn_id` (string): id de transacción del proveedor (`txn_...`)
- `fh_pago` (datetime): fecha/hora real del pago
- `motivo` (string): motivo/código de rechazo
- `numero_comprobante` (string): número del comprobante (`COM-{fecha}-{seq}`)
- `jdatos.items` (ConceptoPago[]): conceptos estructurados con cantidad y valor
- `jdatos.dinero` (DineroPago): desglose bruto/comisión/neto/asume_comision
- `jdatos.empresa` / `jdatos.cliente`: datos para el comprobante

### D-3: Eventos
- Tabla `pag_eventos` con historial completo (`clase`, `estadoAnterior`, `estado`, `datos`, `fhcre`).
- Hook `services.alCambiarEstado(intento, anterior, evento?)` con **tercer argumento opcional `evento`** (`clase`, `estadoAnterior`, `estado`, `datos`).
- Webhook guarda datos de transacción en el intento y en el evento del historial.
- `moverEstado` para conciliación: no lanza en transición inválida, registra clase `transicion` y devuelve `{ok:false,error}`.

### D-4: Seed y pruebas
- Seed suma columnas nuevas (`medio_pago`, `txn_id`, `fh_pago`, `motivo`, `numero_comprobante`) sin borrar datos viejos.
- Pruebas nuevas en `tests/plugins/pag-pagos/pagos-wompi.test.ts`:
  - **P1**: Conciliación con link vencido pero APPROVED en Wompi → queda aprobado.
  - **P3**: `crearIntento` con Wompi guarda `txn_id` real y consulta por id de transacción.
  - **P4**: Webhook con `payment_method: "NEQUI"` guarda medio real.
  - **P5**: Webhook `DECLINED` con `status_detail` guarda motivo de rechazo consultable.
  - **P7**: Webhook reintento tras fallo intermedio no duplica ni deja pago atascado.
  - **P12/P12b**: Ventana anti-replay (5 min) en webhook Wompi: timestamp viejo o futuro → 401.

### Adaptador Wompi (legacy) - mejoras
- **Ventana anti-replay**: valida `timestamp` del evento (±5 min, como Stripe). Eventos fuera de ventana → 401.
- Checksum soporta `properties` como **objeto** (forma real) y como **arreglo de rutas** (forma antigua).
- Consulta a Wompi por `id` de transacción si existe, si no por `?reference=`.
- Monto en **centavos** (`amount_in_cents`), host por `cfg.entorno` (`production.wompi.co` / `sandbox.wompi.co`), **nunca** `api.wompi.co`.

### Contrato que cambia (para pinear en api-crm)
| Qué | Dónde | Cómo lo ve el CRM |
|---|---|---|
| Ventana anti-replay en webhook Wompi | `adaptadorWompi.webhook` | Eventos con timestamp >5 min dan 401 (antes pasaban) |
| `moverEstado` no lanza en transición inválida | `server.ts:140-153` | Conciliación puede reintentar sin caerse |
| Tercer argumento `evento` en `alCambiarEstado` | `server.ts:132, 151` | Consumidor recibe `clase`, `estadoAnterior`, `estado`, `datos` |
