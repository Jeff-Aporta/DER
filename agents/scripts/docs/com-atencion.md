## Qué resuelve

La bandeja de atención al cliente por WhatsApp y Telegram: canales, clientes, chats, un bot que propone o responde y la calificación de cada respuesta.

Es reutilizable: no depende de ningún CRM ni de ninguna app concreta.

## Cuándo usarlo

- Atiendes clientes por WhatsApp o Telegram y quieres una bandeja con canales, clientes y chats.
- Quieres un bot que proponga o conteste, y calificar cada respuesta.
- No te sirve si necesitas un CRM completo: este plugin no depende de ninguno.

## Configuración

## Permisos y seguridad

## Rutas

## Ejemplos

## Detalle y reglas

### Modelo

`com_atencion_canales` (cuenta del negocio, única por canal+cuenta → una empresa), `com_atencion_clientes` (todo lo mapeable del
cliente final), `com_atencion_chats` (id + código de 4 dígitos, modo, ventana de 24 h), `com_atencion_mensajes` (la
cabecera: origen cliente/usuario/bot, texto, cita, estado y hora) con una tabla `com_atencion_mensaje_*` por cada cosa que puede
llevar (archivos, opciones, cobro, ubicación, contactos, reacción, envíos, propuesta, textos y fuentes), `com_atencion_entrenamientos` y
`com_atencion_calificaciones`. Referencias abiertas, sin FK; ids de texto ordenables por llegada.

### Reglas

- **Aislamiento**: toda fila lleva `iempresa` y todo verbo la recibe; lo de otra empresa es 404. En HTTP la empresa y el
  usuario salen de `services.contexto` (el consumidor, p. ej. el CRM).
- **Un solo contrato**: `ZMensaje` y sus partes definen el mensaje para el front, el API y el agente; un campo desconocido es un
  fallo. Lo que no cabe en el canal se dice antes de enviar, con su ruta y su motivo. WhatsApp no deja escribir fuera de las 24 h.
- **Propuesta = mensaje**: lo que propone el bot es un mensaje con estado `propuesta`; no aparece en la conversación, en la
  calificación ni en la limpieza, y al aprobarlo se envía exactamente lo que se vio.
- **Varios envíos**: un mensaje puede salir en varias partes; su estado es el de la menos avanzada, y reintentar manda solo las que faltan.
- **Orden**: por la hora del canal y, a igualdad, por id.
- **Borrado**: el mensaje se va con todo lo que cuelga de él, también si lo borra un SQL directo.
- **Modo**: `auto` (el bot responde solo) o `entrenamiento` (el bot propone; el humano envía, corrige, reporta error de
  redacción con contexto o descarta). Las correcciones y reportes quedan como ejemplos de entrenamiento.
- **Calificación**: enlace con id de chat + código de 4 dígitos (tiempo constante, bloqueo por intentos), por mensaje
  saliente, 1 a 5 con motivos, dentro de `plazoCalificacionDias` (10).
- Entrantes idempotentes por id externo (wamid, message_id).
- **Mensajes que no salieron**: un rechazo queda `fallido` y un corte de conexión, `sin_confirmar` (pudo haber llegado).
  Reintentar reusa el mismo mensaje, y dos personas a la vez producen un solo envío.
- **Limpieza**: un `fallido` se queda mientras se pueda reintentar. A las 24 h de lo último que escribió el cliente se borra,
  solo si el registro real del canal confirma que no salió; si salió se corrige y, sin prueba, se queda.

### Servidor y seed

`crearAtencion({ db, cfg, services })` con los verbos de la skill. `seed()` crea las tablas en cualquier motor
(SQLite, PostgreSQL, PGlite, D1…) y vincula los canales de `cfg.canales`; repetirlo no duplica nada.

### Lo que pone la app

El plugin guarda y ordena la conversación; lo que depende de cómo trabaja cada negocio lo pone la app que lo consume. Por ejemplo, un CRM puede:

- llamar «Manual» al modo `entrenamiento` y apagarlo solo tras un rato sin actividad del equipo;
- dejar que el bot proponga solo si alguien del equipo tiene el chat abierto;
- guardar el borrador de cada agente y avisar «X está escribiendo…» por WebSocket;
- transcribir las notas de voz antes de enviarlas, porque el audio caduca y el texto no.

Esas reglas viven en el API de la app, no aquí.
