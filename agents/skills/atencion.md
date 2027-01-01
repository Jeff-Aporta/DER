---
title: "Skill: atencion"
tags: [der, skills]
aliases: [atencion]
---

# Skill: atencion

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/050-Plugins/com-atencion.md` · relacionadas: [[transversales/der/docs/050-Plugins/inventario|inventario]], [[mensajes|mensajes.md]], [[calificaciones|calificaciones.md]]

## Cuando usarla

- Vas a montar una **bandeja conversacional** (WhatsApp o Telegram) con bot y atencion humana, o a integrar la que
  ya existe (el CRM del estudio la usa completa).
- Necesitas **propuestas**: que el bot proponga y una persona apruebe, corrija o rechace.
- Necesitas **modo manual por chat**, calificacion del cliente final o saber que cabe en cada canal.
- Vas a componer, enviar, mostrar o proponer un mensaje: su forma es el **contrato** y no se vuelve a escribir.

```ts
await at.registrarEntrante({ canal: "whatsapp", icuenta, cliente, mensaje });   // llega un mensaje
await at.proponer(iempresa, { ichat, texto });                                  // el bot propone
await at.setModo(iempresa, { ichat, modo: "entrenamiento" });                   // Manual / Auto
```

## Qué es

Bandeja de **atención conversacional omnicanal** (WhatsApp, Telegram, Messenger e Instagram) REUTILIZABLE: no conoce al CRM. El aislamiento es por `iempresa` (cualquier inquilino); el consumidor aporta la sesión con `services.contexto(req, sesion) → { iusuario, iempresa }` (el CRM lo hace con `crm.contexto`). Extiende lo que hacen `mensajes` (hilo) y `calificaciones` (nota) con dirección, canal, tipos, modo de entrenamiento y calificación del cliente final.

## Tablas (`exposed: false`)

| tabla | qué es |
|---|---|
| `com_atencion_canales` | número/bot del negocio: `canal`, `icuenta` (phone_number_id / bot), `nombre`, `cuenta`, `modo`; (`canal`,`icuenta`) ÚNICO: una cuenta pertenece a una sola empresa |
| `com_atencion_clientes` | cliente final: `iexterno` (wa_id/BSUID, user_id TG), `nombre`, `username`, `idioma`, `jetiquetas`, `icontacto`, primer/último contacto |
| `com_atencion_chats` | un cliente en un canal: `codigo` (4 dígitos), `modo` (null hereda del canal), `fhventana` (24 h WA), `estado` |
| `com_atencion_mensajes` | la cabecera: `v`, `direccion`, `origen` (cliente\|usuario\|bot), `iusuario`, `tipo`, `texto`, `ireply` (cita), `estado`, `intentos`, `fhintento`, `fhenvio` (hora del canal), `hora` (`fhenvio` o, si no hay, `fhcre`; ordena la conversación) y `jcrudo` (lo que mandó el canal y no tiene columna; no sale en el mensaje) |
| `com_atencion_mensaje_archivos` | archivos por su id de almacén (nunca una URL), con `clase`, `pie`, `segundos`, `mime`, `bytes` |
| `com_atencion_mensaje_opciones` | opciones y cuál eligió el cliente (`elegida`, `irespuesta`, `via`, `fheleccion`) |
| `com_atencion_mensaje_cobro`, `_ubicacion`, `_contactos`, `_reaccion` | lo que lleva, si lo lleva |
| `com_atencion_mensaje_entregas` | un envío por parte (`orden`) e `intento`: `iexterno` (wamid), `estado`, `motivo`, `error` y sus horas |
| `com_atencion_mensaje_propuesta`, `_fuentes` | por qué lo propuso el bot, con qué modelo, de dónde salen los datos y qué se decidió |
| `com_atencion_mensaje_textos` | transcripción y traducciones |
| `com_atencion_entrenamientos` | ejemplos: `correccion` (propuesto vs corregido) o `error_redaccion` (motivo) con `jcontexto` (últimos 10 mensajes) |
| `com_atencion_calificaciones` | nota 1–5 por mensaje con `jmotivos` y comentario |

## El contrato del mensaje

Un mensaje se define UNA vez, en `com-atencion/contrato/`, y lo usan igual el front, el API y el agente. Cada campo sale de su
columna; los tipos se infieren.

| forma | para qué |
|---|---|
| `ZContenido` | lo que se compone: `texto`, `archivos[]`, `opciones[]`, `cobro`, `ubicacion`, `contactos[]`, `reaccion`, `ireply` |
| `ZMensajeNuevo` | el contenido y a qué chat va |
| `ZPropuesta` | lo que devuelve el agente: el contenido, su `motivo` y sus `fuentes[]` |
| `ZMensaje` | el mensaje completo, como sale del API |
| `ZEventoMensaje` | lo que viaja en vivo: `nuevo`, `estado`, `borrado` |
| `ZCapacidades` | lo que admite un canal y sus topes |

- Es estricto: un campo desconocido es un fallo, y el error dice la ruta (`opciones[2].titulo`). Sin contenido no hay mensaje;
  con opciones hace falta texto; una reacción va sola.
- `ajustarA(contenido, CAPACIDADES.whatsapp)` devuelve qué no cabe y por qué **antes** de enviar (lista vacía = cabe). El plugin
  la aplica en todo envío. `GET atencion/s/capacidades` da los mismos topes.
- `contenidoDe(mensaje)` devuelve lo que se compuso, listo para otro igual; `estadoDeEntregas(entregas)`, el estado del mensaje:
  el del envío menos avanzado, contando el último intento de cada parte.
- Fuera de Deno se consume compilado, por el SHA de DER: `dist/contrato/mensaje.js` (módulo ES con zod dentro),
  `mensaje.d.ts` y `mensaje.schema.json` (lo que se le da al agente). Tras tocar el contrato: `deno task contrato:build`.

```ts
await at.enviar(iempresa, {
  ichat,
  texto: "¿Cuál prefieres?",
  archivos: [{ iarchivo: "a1", clase: "imagen", pie: "La carta" }],
  opciones: [{ titulo: "Pizza" }, { titulo: "Pasta" }],
  cobro: { ipedido: "p1", valor: 25000, moneda: "COP", asume: "cliente" },
  iusuario,
});
```

`services.entregar` recibe el mensaje y devuelve un resultado por envío: `{ iexterno }`, o una lista si salió en varias partes
(`[{ iexterno }, { error, motivo }]`). Al reintentar trae como `pendiente` solo las partes que faltan. El aviso del canal se
aplica con `at.avanzarEstado(id, "leido", { iexterno, fh })`.

Un entrante trae los campos del contenido, `iexterno`, `fh`, y además `elige: { imensaje, orden, via }` si tocó una opción y
`crudo` con lo que no tiene columna.

**Migración**: `seed()` pasa una base con `jcontenido` a estas tablas, en una transacción: vuelve a armar cada contenido, lo
compara con el original y solo entonces retira las columnas viejas. Si uno no cuadra, no cambia nada y dice cuáles. Los
borradores pasan a propuestas. Repetirla no hace nada. Una vista o un disparador del consumidor que use esas columnas hay que
retirarlo antes.

## Montar

```ts
const at = crearAtencion({
  db,
  cfg: { plazoCalificacionDias: 10, maxIntentosCodigo: 5, ventanaHoras: 24, canales: [{ iempresa: "acme", canal: "whatsapp", icuenta: "1522115", nombre: "Soporte", modo: "entrenamiento" }] },
  services: {
    contexto: async (req, sesion) => { const c = await crm.contexto(sesion.id, req.headers.get("x-empresa")); return { iusuario: c.iusuario, iempresa: c.iempresa }; },
    entregar: (canal, cliente, mensaje) => gateway.enviar(canal, cliente, mensaje),   // devuelve { iexterno }
    alMensaje: (mensaje, chat) => emitirSse(mensaje, chat),
  },
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, crm, at] });
await router.seed();   // tablas en cualquier motor + canales de cfg (idempotente)
```

## Flujo

1. El gateway (que verifica la firma) llama `at.registrarEntrante({ canal, icuenta, cliente, mensaje })`: la cuenta decide la empresa; idempotente por `mensaje.iexterno`; devuelve `{ nuevo, chat, mensaje, modo }`. Cuenta sin vincular → `canal: null`, nada se guarda.
2. El bot llama `at.proponer(iempresa, { ichat, texto })`: en `auto` se envía solo (`origen: bot`); en `entrenamiento` queda una **propuesta**: un mensaje con estado `propuesta`, con la forma exacta de lo que se enviaría.
3. El humano: `POST atencion/s/propuestas/resolver { id, accion }`: `enviar` tal cual, `corregir` (+`texto`: se envía corregido y se guarda el ejemplo), `reportar` (+`motivo`: error de redacción con contexto, no se envía) o `descartar`.
4. `POST atencion/s/enviar` (humano; el contenido del contrato, si cabe en el canal), `POST atencion/s/modo { ichat | icanal, modo }`, `GET atencion/s/chats|mensajes|propuestas|entrenamientos`.

## Mensajes que no salieron

| `estado` | Qué significa | Reintentar |
|---|---|---|
| `pendiente` | en camino | no |
| `enviado`, `entregado`, `leido` | el canal lo tiene, le llegó, lo vio | no |
| `sin_confirmar` | se cortó la conexión: pudo haber llegado | sí, avisando que podría repetirse |
| `fallido` | el canal lo rechazó o nunca salió (`falloDeEntregas(m.entregas)` da el `motivo` y el `error`) | sí, mientras la ventana del chat siga abierta |

- `services.entregar` lanza `new ErrorEntrega(motivo, texto)` para decir el motivo (`rechazado`, `ventana_cerrada`,
  `destinatario_invalido`, `conexion`). Un error cualquiera es `rechazado`; un corte de red o un tiempo agotado, `conexion`.
- **Reintentar** (`at.reintentar(iempresa, iusuario, { id })`, `POST atencion/s/mensajes/reintentar`) manda el MISMO mensaje:
  suma `intentos` y mueve `fhintento`. Dos a la vez = una entrega; la otra devuelve `reintentado: false`. Si no puede salir
  responde 400 con el motivo; `retryBlock(mensaje, canal, ventana)` se lo dice al cliente para no pintar el botón.
- **Ventana** (`at.ventanas(iempresa, ichats)`, `GET atencion/s/chats/ventanas?ichats=a,b`): `fhcliente`, `fhvence` y
  `vencida`. Son `ventanaHoras` (24) desde lo último que escribió el cliente, y es el único criterio de la limpieza.
- **Limpieza** (`at.depurarFallidos({ ahoraMs?, lote? })`): vencida la ventana pregunta a `services.evidencia(mensaje, ligados)`.
  `salio` corrige estado, id externo y hora; `no_salio` borra; `sin_prueba` (o sin el servicio) lo deja. Nunca toca un
  entrante, un enviado ni un `sin_confirmar`. `services.alDepurar` recibe lo borrado y lo recuperado para difundirlo.
- `at.marcarInterrumpidos()` pasa a `sin_confirmar` lo que lleva más de 5 minutos en camino. `at.avanzarEstado(id, estado)`
  y `at.fijarHora(id, fh)` aplican los avisos del canal: un estado solo avanza.
- `declararTareas("deno", at.tareas())` corre las dos cosas cada 10 minutos y deja una línea con las cuentas, sin contenido.

## Calificación del cliente final (rutas públicas)

Enlace = id del chat + código de 4 dígitos. `GET atencion/calificacion?ichat=&codigo=` lista los mensajes enviados con su plazo (`vigente`); `POST atencion/s/calificar { ichat, codigo, imensaje, valor 1..5, motivos[], comentario }`. Plazo `cfg.plazoCalificacionDias` (10 por defecto); recalificar reemplaza; tras `maxIntentosCodigo` códigos malos el chat se bloquea 15 min (429). Código y chat inválidos dan el mismo 404.

## Verbos de servidor

`registrarCanal`, `canalDe`, `registrarEntrante`, `enviar`, `proponer`, `resolverPropuesta`, `setModo`, `chats`, `mensajes`, `propuestas`, `entrenamientos`, `vistaCalificacion`, `calificar`, `reintentar`, `ventanas`, `avanzarEstado`, `fijarHora`, `marcarInterrumpidos`, `depurarFallidos`, `tareas`.

## Errores comunes

- Sin `services.contexto` las rutas protegidas fallan: el plugin no inventa la empresa.
- Sin `services.entregar` los salientes quedan `pendiente` (el gateway los toma de la tabla).
- Mensajes de otra empresa o chats ajenos responden «No existe» (404) sin distinguir el motivo.

## Modo Manual, presencia y borradores del equipo (como lo consume el CRM)

- **Manual = `entrenamiento`**. La base y el plugin siguen usando `entrenamiento`; la interfaz del CRM y su API
  (`POST /api/inbox/modo`) lo llaman **Manual**. El modo es **por chat** y **temporal**: se apaga solo a los 30
  minutos sin actividad del equipo y el front lo devuelve a `auto` al cerrar la pestaña (guarda los chats que el
  mismo encendio y los suelta).
- **Presencia**: en Manual el bot solo propone si hay alguien del equipo en ese chat. El CRM lo aplica en
  `proponerConReglas`: cuando no hay nadie, la propuesta se descarta con `omitido: "sin_presencia"`. El bot pregunta
  por `GET /api/bot/presencia?ichat=`.
- **Borradores del equipo**: el CRM guarda el borrador de cada agente por chat (`crm_borradores`) para
  mostrar "X esta escribiendo..." y no pisarse; lo que propone el bot es otra cosa: un mensaje con estado `propuesta`.
- **Numeros de prueba**: los chats que nacen de un numero de PRUEBA arrancan en Manual (los marca el CRM).
- **Adjuntos con transcripcion**: una nota de voz o de video se transcribe al enviarse; el texto sobrevive a que el
  audio caduque.

## Estructura y MCP

`index.ts` (el JSON transversal y su `mcp`) · `schemas.ts` (los tipos, el Zod y las constantes) · `fns/` (el catálogo de
funciones, SIN barrel: `fns/logica.ts` con las reglas, `fns/mensajes.ts` que arma y guarda el mensaje, `fns/entregas.ts` con los envíos, `fns/salientes.ts` con el reintento y la limpieza, `fns/migracion.ts`, `fns/contexto.ts` con el puente con el server y `fns/servidor.ts`
con la fábrica) · `contrato/` (`tablas.ts` con las columnas, `schemas.ts` con las formas y sus reglas, `index.ts`) · `server.ts` (sólo cableado). El plugin **expone MCP**: los procedimientos `capacidades`, `chats`, `mensajes`, `ventanas`, `enviar`, `reintentar`, `propuestas`, `resolver`, `modo`, `entrenamientos`, `calificacion` y `calificar` (sus entidades no se publican por CRUD). La seguridad de cada herramienta es la de su ruta.
El consumidor lo apaga con `cfg.plugins: { "com-atencion": false }`.
