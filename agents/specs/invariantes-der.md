---
title: "Invariantes de DER — el catálogo de casos base y el protocolo de consistencia"
Estado: vigente
Autor: Jeff Aporta
tags: [agents, specs, invariantes, salud, consistencia]
aliases: [invariantes, invariantes-der, catalogo-de-invariantes, casos-base]
---

# Invariantes de DER — el catálogo de casos base y el protocolo de consistencia

> El QUÉ: qué es una invariante de DER, cuáles son las de este framework, cómo se comprueban y a quién se avisa
> cuando una se rompe. El CÓMO (el inspector, el runner, los comandos) está en
> [`agents/salud/README.md`](../salud/README.md) y en el propio inspector (`agents/scripts/auditoria/invariantes.ts`).

## Qué es una invariante (de esta API)

Una **invariante** es una afirmación sobre los datos que, si se rompe, significa «algo está mal y se nota». El sistema
la comprueba sola y, si se rompe, **no arregla nada por su cuenta**: avisa.

DER vigila sus propias tablas: las de sus plugins (pagos, tiquetes, errores y embeddings). Cada invariante es un
**caso base** (fácil de comprobar, con los criterios claros) y cada una dice de dónde salen los datos.

## El protocolo (igual que en todas las APIs)

```
detectar ──(t0)──▶ esperar 1 min ──▶ reconfirmar ──(t0+1min)──▶ ¿sigue roto? ──▶ esperar 1 min ──▶ reconfirmar
                                                                                            │
                                                                     resuelto ◀──── sí ──────┴──── no ──▶ REPORTAR ERROR
                                                                     (se cierra, sin ruido)              │
                                                                                                    ▼
                                                                                    despertar el ADMIN de ESTA API
```

| # | Regla | Por qué |
|---|---|---|
| P1 | **Detectar no repara.** El detector solo observa y reporta. | Reparar a ciegas rompe los datos y las garantías de los libros/colas. |
| P2 | **Doble confirmación a 1 min y a 2 min.** Solo si la segunda vez sigue roto se reporta. | Evita el ruido de un estado transitorio. |
| P3 | **Reapertura.** Si el error se resolvió solo, se cierra **sin ruido**; si vuelve a romperse, es un error nuevo. | Un sistema que se autosanea no debe despertar al admin. |
| P4 | **Deduplicación por huella.** La misma invariante rota en el mismo objeto no genera dos errores. | Sin esto, 38 vídeos en curso = 38 reportes. |
| P5 | **Reporte al sistema de errores** (el plugin `sis-errores` de DER), nunca a un canal suelto. | Un solo sitio donde se ven los errores, con su cola y su bitácora. |
| P6 | **El admin lo declara la API** (aquí, la suite). | El reporte dice a quién hay que despertar. |
| P7 | **Todo invariante es barato de comprobar.** | Un detector caro en cada tic es un detector que no se usa. |
| P8 | **Un detector que falla no tumba el sistema.** | Un detector caído no puede tirar el sistema abajo. |
| P9 | **Cada invariante tiene su prueba WHAT.** | Una invariante sin prueba es una intención. |
| P10 | **Nada se borra sin confirmación.** | Lo publicado se archiva; los datos reales no se tocan. |

## El catálogo de invariantes de DER (10 casos base)

| Nombre | Condición exacta | Fuente | Coste | Admin | Acción segura |
|---|---|---|---|---|---|
| `pago-en-mapa` | Todo `pag_intentos.estado` ∈ `ESTADOS_PAGO` **y** existe su par en `MAPA_ESTADO_PAGO` (sin estado huérfano) | `pag_intentos` (`pag-pagos/schemas.ts`) | barato | DER | reportar |
| `pago-transicion-legal` | Para cada `pag_eventos`: `(estadoAnterior, estado)` ∈ `TRANSICIONES_PAGO` (tabla canónica) | `pag_eventos` (`pag-pagos/schemas.ts`) | barato | DER | reportar |
| `pago-aprobado-con-fecha` | `estado='aprobado'` ⇒ `fh_pago`/`txn_id` no nulos; `estado ∈ (pendiente, en_verificacion)` ⇒ `fh_pago` nulo | `pag_intentos` | barato | DER | **reportar y marcar** (limpiar `fh_pago`) |
| `pago-aprobado-sin-pedido` | `pag_intentos.estado='aprobado'` ⇒ referencia a un tiquete que EXISTE (o la referencia es nula) | `pag_intentos` + `ops_tks` | medio | DER | reportar |
| `pago-abierto-obsoleto` | `pag_intentos` en `pendiente`/`en_verificacion` con más de 72 h sin moverse (`fhact`) | `pag_intentos` | barato | DER | reportar |
| `tk-estado-valido` | `ops_tks.estado` ∈ los estados que admite su tipo (`ops_tks_tipos.estados`; si no, los de fábrica) y, si ∈ estados de cierre, `bfinalizado=1` | `ops_tks` + `ops_tks_tipos` | barato | DER | **reportar y marcar** (marcar `bfinalizado`) |
| `tk-cerrado-con-tareas-abiertas` | `ops_tks.estado` ∈ estados de cierre ∧ ∃ pendiente sin hacer (`jtodo`) del mismo tiquete | `ops_tks` | medio | DER | reportar |
| `tk-historial-completo` | Cada cambio de `ops_tks.estado` tiene fila en `ops_tks_eventos` con su `estadoAnterior` | `ops_tks` + `ops_tks_eventos` | medio | DER | reportar |
| `error-abierto-sin-dueno` | `errores.estado='asignado'` ⇒ `asignado_a`/`fasignado` no nulos; `resuelto` ⇒ `fhresuelto` + `resuelto_por` | la cola de errores (`sis_errores`) | barato | DER | reportar |
| `embedding-una-fila-por-ref` | Por (`modelo`,`dims`,`tipo`,`entidad`,`id`) hay ≤ 1 fila en la caché de embeddings | `dat_embeddings_cache` | medio | DER | reportar |

Notas de la lectura exacta (para que el detector y el que lo lee digan lo mismo):

- `pago-en-mapa`: el estado tiene que estar en el catálogo **y** tener su par en el mapa canónico (el valor del mapa).
- `pago-transicion-legal`: el evento de alta no cuenta (no tiene estado anterior); los demás, contra la tabla.
- `pago-aprobado-sin-pedido`: la entidad dueña por defecto es el tiquete transversal (`ops_tks`); si la app no usa
  tiquetes, el caso **no es evaluable** (y no se reporta nada).
- `tk-estado-valido`: el catálogo de estados es el que declara la app (la fila de `ops_tks_tipos`); si el tipo no
  declara, se usan los de fábrica (`ESTADOS_TK` y `ESTADOS_CIERRE_TK`). Un estado que no está en ninguno de los dos
  catálogos es un estado huérfano.
- `tk-historial-completo`: dos mitades del mismo caso: todo evento de clase `estado` guarda el estado anterior, y todo
  tiquete cuyo estado ya no es el del alta tiene al menos un evento de clase `estado`.
- `embedding-una-fila-por-ref`: dos filas con la misma referencia significan que la caché guarda dos veces el mismo vector.

## Cómo se expresan: la suite de salud (el sistema de pruebas del kit ISWC)

El mecanismo periódico (cada cuánto se comprueba, la reconfirmación, el reporte y el despertar del admin) **lo
construye el sistema de salud del kit ISWC** (contexto `consistencia`), no DER. DER solo declara sus casos base.

La declaración de DER vive en `agents/salud/der.json` (una suite por API):

| Campo | Qué es |
|---|---|
| `app` / `api` | Quién es la app y la API que se vigila (aquí, `der`). |
| `admin` | **Quién atiende los fallos** (obligatorio): es el admin de ESTA API. |
| `intervaloMin` | Cada cuánto se repasa la suite: **30 min** (decisión del autor, 11-dic-2026). |
| `checks[].caso` | El identificador del caso (estable: es la clave del cooldown y del historial). |
| `checks[].descripcion` | Qué se mira, en una frase. |
| `checks[].tipo` | `comando` (aquí: el inspector), `endpoint` o `funcion`. |
| `checks[].comando` | La orden que se ejecuta: `deno run -A agents/scripts/auditoria/invariantes.ts --caso <caso>`. |
| `checks[].criterio` | **Cómo se sabe que está bien** (es lo que se manda en el reporte). |
| `checks[].intervaloMin` | Cada cuánto se repite ESTE caso (30 min). |
| `checks[].timeoutMs` | El tiempo máximo del caso (60 s). |
| `checks[].reconfirmacion` | Su temporizador propio: `{cadaMin: 1, holguraMin: 2}` = **reconfirmar a 1 min y a 2 min**. |

El comando de un caso sale con **código 0 si el caso está sano** y con **código 1 si está roto**: el runner de salud
reconfirma el rojo (1 min y 2 min) y, si persiste, lo reporta al sistema de errores de DER con el `admin` de la suite.
Si el rojo se resuelve solo, se cierra sin ruido y no se avisa a nadie.

## El admin de destino

DER **no tiene admin registrado** en el registro de admins del ecosistema (`herramientas/admins.json`): hoy su vigía es
el gate del repo. La suite declara `admin: "dsh-sync"` (el rol que gobierna los repos transversales y corre el gate),
de modo que el reporte tiene a quién despertar.

> **PENDIENTE (decisión del autor):** registrar un admin propio de DER (o confirmar que es `dsh-sync`) para que el
> sistema de errores lo despierte a él y no al rol genérico.

## Qué marca el detector (y qué no)

Los dos casos marcados «reportar y marcar» tocan **solo campos derivados**:

- `pago-aprobado-con-fecha`: limpiar `fh_pago` (la hora del pago que el proveedor no confirmó) de un intento abierto.
- `tk-estado-valido`: marcar `bfinalizado` (que lo decide el estado) de un tiquete en estado de cierre.

**Nunca** se toca un saldo, una numeración (el número de comprobante) ni un historial (`pag_eventos`,
`ops_tks_eventos`). Marcar es opt-in (`--marcar`) y por defecto el inspector abre la base de datos **de solo lectura**.

## La evaluación en vivo (el estado real del nodo)

El inspector se corrió contra las bases de datos REALES del nodo (en solo lectura, con `--todos`):

| Base de datos | Qué trae | Resultado |
|---|---|---|
| `/opt/muestralo/muestralo-riogo24-api/root/db/app.sqlite` | `ops_tks`, `ops_tks_tipos`, `ops_tks_eventos`, `ops_errores` | 4 OK · 0 roto · 6 no evaluable |
| `/opt/crm/api-crm/datos/crm.sqlite` | `tiquetes_tiquetes`, `errores` | 4 OK · 0 roto · 6 no evaluable |
| `/opt/crm/api-crm/datos/embeddings.sqlite` | `dat_embeddings_cache` | 1 OK · 0 roto · 9 no evaluable |
| `/opt/crm/api-crm/datos/repo/crm.sqlite` | `errores` | 1 OK · 0 roto · 9 no evaluable |
| `/root/work/projs/crm/api-crm/datos/crm.sqlite` | `tiquetes_tiquetes`, `errores` | 4 OK · 0 roto · 6 no evaluable |
| `/root/work/transversales/muestralo-api/root/db/app.sqlite` | `ops_tks`, `ops_tks_tipos`, `ops_tks_eventos`, `ops_errores` | 4 OK · 0 roto · 6 no evaluable |
| `/root/work/projs/cocontable/api-cocontable/datos/central.sqlite` | `ops_tks`, `ops_tks_tipos`, `ops_tks_eventos` | 3 OK · 0 roto · 7 no evaluable |

**Ninguna invariante sale rota en el estado real** (no hay nada que reportar todavía). Lo que la evaluación deja claro:

- **Los cinco casos de pago NO son evaluables**: en el nodo no hay NI UNA base de datos con `pag_intentos` ni con
  `pag_eventos` (se barrieron 2.418 bases de datos del árbol de repos). El plugin `pag-pagos` todavía no tiene pagos
  en producción.
- **Las tablas de tiquetes están VACÍAS** (`ops_tks`: 0 filas; `tiquetes_tiquetes`: 0 filas): su «OK» es de verdad
  vacuo hasta que haya tiquetes.
- **`error-abierto-sin-dueno` sí tiene dientes**: las 39 filas de `errores` del CRM se comprueban de verdad. Pero las
  tablas reales (`errores` y `ops_errores`) son del plugin viejo de la CRM: sus columnas son `atendido_por`, `ftoma` y
  `atendido`, **no** las del plugin de DER (`asignado_a`, `fasignado`, `resuelto_por`, `fhresuelto`). La invariante
  está escrita contra el esquema CANÓNICO de `sis-errores` (`src/03-plugins/01-sistema/sis-errores/client.ts:70`):
  cuando una app migre a ese plugin, la tabla `sis_errores` tendrá esas columnas y la comprobación será completa.
- La caché de embeddings (`dat_embeddings_cache`) tiene 0 filas: su «OK» también es vacuo.

## Criterios de aceptación (las pruebas)

- Con el estado ROTO sembrado, el detector ve la violación (con su caso, su objeto y su detalle); con el estado SANO,
  no ve nada. Una prueba por invariante (`tests/invariantes/casos.test.ts`).
- La suite declara un caso por invariante, con su comando, su intervalo (30 min) y su reconfirmación (1 min y 2 min)
  (`tests/invariantes/suite.test.ts`).
- El admin de destino está declarado y es el que viaja en el reporte.
- El protocolo con reloj inyectado (detectar → reconfirmar a 1 min → reconfirmar a 2 min → reportar una vez → no
  duplicar → cerrar en silencio si se resuelve) lo prueban las pruebas del propio sistema de salud, en el kit
  (`is-webcomponents`, `agents/tests/salud/consistencia.test.ts`): DER no reimplementa el runner.

## Qué NO hace este catálogo

- No repara nada por su cuenta (salvo los dos campos derivados, y solo si se pide).
- No lleva su propio runner ni su propio cooldown (eso es del sistema de salud del kit).
- No enciende ningún detector en el VPS: los detectores se activan a mano.
- No inventa invariantes: cada una sale de un estado o un contrato real de DER (sus tablas y sus tablas canónicas).
