---
title: Identidad
tags: [plugin, id-identity, der]
aliases: [id-identity, identity, 010-Seguridad]
---

# Identidad

## Qué resuelve

Quién es quién: usuarios, contraseñas, inicio de sesión y sesiones con JWT.

## Cuándo usarlo

- Tu app necesita usuarios, contraseñas, inicio de sesión y sesiones con JWT.
- Quieres endurecer el login (intentos, bloqueos) con una sola configuración.
- Quieres entrar con teléfono y clave corta, con apodo por app, o enlazar personas por invitación.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/02-identidad/id-identity/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { identity as identityPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `identity.usuarios` | `id_usuarios` | `usuario` · `usuarios` | completo | La persona o cuenta que inicia sesión; guarda su hash de contraseña y se administra por CRUD (la contraseña llega en un campo virtual y nunca se guarda). |
| `identity.sesiones` | `id_sesiones` | `sesion` · `sesiones` | no se publica por CRUD | Una sesión por token emitido (identificada por su `jti`): permite revocarla y listar los dispositivos con sesión abierta del usuario. |
| `identity.intentos` | `id_intentos` | `intento` · `intentos` | no se publica por CRUD | Un renglón por cada intento de inicio de sesión (correcto, fallido o bloqueado); de aquí sale el conteo de fallos que dispara el bloqueo. |
| `identity.codigos` | `id_codigos` | `codigo` · `codigos` | no se publica por CRUD | Un renglón por cada código de un solo uso emitido: a quién se mandó, cuándo vence, cuántos intentos lleva y en qué estado está (la copia del sistema). |
| `identity.eventos` | `id_eventos` | `evento` · `eventos` | no se publica por CRUD | Bitácora de acciones de seguridad (login, cierre de todas las sesiones, cambio de contraseña, bloqueo, dispositivo nuevo, viaje imposible) filtrable por usuario, acción y fechas. |
| `identity.identidades` | `id_identidades` | `identidad` · `identidades` | no se publica por CRUD | Con qué se reconoce a una persona en cada canal: su teléfono o la referencia que da el canal; un canal y un valor son de una sola persona. |
| `identity.claves` | `id_claves` | `clave` · `claves` | no se publica por CRUD | La clave corta de cada persona, guardada solo como hash. |
| `identity.frenos` | `id_frenos` | `freno` · `frenos` | no se publica por CRUD | Los contadores de intentos: por cuenta, por dirección de red y por app; se escriben con comparación, así que dos intentos a la vez cuentan dos. |
| `identity.equipos` | `id_equipos` | `equipo` · `equipos` | no se publica por CRUD | Los equipos desde los que una persona ya entró; sin uno de ellos la clave corta no basta. |
| `identity.invitaciones` | `id_invitaciones` | `invitacion` · `invitaciones` | no se publica por CRUD | Invitaciones de un solo uso para enlazar el canal de una persona; vencen y se pueden anular. |
| `identity.locales` | `id_locales` | `local` · `locales` | no se publica por CRUD | Usuarios de una sola app, que entran con apodo y contraseña; el mismo apodo en dos apps son dos personas. |

## Columnas por entidad

### `id_usuarios` (identity.usuarios)

Tabla `id_usuarios`: una fila por cuenta, con su hash de contraseña y su estado.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iusuario` | varchar(120) | PK | no | — | — | Identificador del usuario (el nombre de usuario con que inicia sesión); es la llave primaria y viaja como `sub` del JWT. |
| `nombre` | varchar(200) |  | sí | — | — | Nombre para mostrar de la persona. |
| `email` | varchar(200) |  | sí | — | — | Correo electrónico del usuario. |
| `telefono` | varchar(20) |  | sí | — | — | Número de teléfono en E.164 de la persona; es lo que permite entrar con un código de un solo uso por WhatsApp. |
| `bactivo` | bool |  | sí | `true` | — | Si la cuenta está activa; una cuenta inactiva no puede iniciar sesión ni usar tokens ya emitidos. |
| `jdata` | json |  | sí | — | — | JSON libre con datos adicionales del usuario definidos por la app. |
| `creado` | datetime |  | sí | — | — | Fecha y hora en que se creó la cuenta. |
| `hash` | varchar(300) |  | sí | — | — | Hash PBKDF2-SHA256 de la contraseña (formato `pbkdf2-sha256$iteraciones$sal$hash`); columna oculta que nunca se devuelve ni se consulta. |

### `id_sesiones` (identity.sesiones)

Tabla `id_sesiones`: una fila por token emitido, con el dispositivo y la vigencia.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `jti` | varchar(64) | PK | no | — | — | Identificador único de la sesión; es el `jti` del token y la llave primaria. |
| `iusuario` | varchar(120) |  | no | — | — | Usuario dueño de la sesión. |
| `emitido` | datetime |  | sí | — | — | Fecha y hora en que se emitió el token de la sesión. |
| `expira` | datetime |  | sí | — | — | Fecha y hora en que vence la sesión. |
| `brevocado` | bool |  | sí | `false` | — | Si la sesión fue revocada (logout, logout de todas, cambio de contraseña); una sesión revocada no valida su token. |
| `ip` | varchar(64) |  | sí | — | — | Dirección IP desde la que se abrió la sesión. |
| `user_agent` | varchar(400) |  | sí | — | — | Cabecera user-agent completa del navegador o cliente que inició sesión. |
| `dispositivo` | varchar(40) |  | sí | — | — | Tipo de dispositivo derivado del user-agent. |
| `so` | varchar(60) |  | sí | — | — | Sistema operativo derivado del user-agent. |
| `navegador` | varchar(60) |  | sí | — | — | Navegador derivado del user-agent. |
| `huella` | varchar(40) |  | sí | — | — | Huella del dispositivo: SHA-256 del user-agent, usada para detectar un equipo no visto antes. |
| `ultimo_acceso` | datetime |  | sí | — | — | Fecha y hora del último uso del token de la sesión (se actualiza como máximo una vez por minuto). |
| `iapp` | varchar(60) |  | sí | — | — | App a la que está atada la sesión (la de un usuario local); vacía si sirve en todas. |

### `id_intentos` (identity.intentos)

Tabla `id_intentos`: una fila por intento de inicio de sesión.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iintento` | int | PK | no | — | — | Identificador autoincremental del intento. |
| `iusuario` | varchar(120) |  | sí | — | — | Usuario con el que se intentó iniciar sesión (puede no existir). |
| `ip` | varchar(64) |  | sí | — | — | Dirección IP desde la que se hizo el intento. |
| `user_agent` | varchar(400) |  | sí | — | — | Cabecera user-agent completa del intento. |
| `dispositivo` | varchar(40) |  | sí | — | — | Tipo de dispositivo derivado del user-agent. |
| `so` | varchar(60) |  | sí | — | — | Sistema operativo derivado del user-agent. |
| `navegador` | varchar(60) |  | sí | — | — | Navegador derivado del user-agent. |
| `resultado` | varchar(20) |  | no | — | — | Resultado del intento: `ok`, `fallo` o `bloqueado`. |
| `motivo` | varchar(60) |  | sí | — | — | Causa del resultado cuando no fue correcto: `credenciales`, `usuario_inexistente`, `usuario_inactivo`, `bloqueo`, `dispositivo_nuevo` o `viaje_imposible`. |
| `creado` | datetime |  | sí | — | — | Fecha y hora del intento. |

### `id_codigos` (identity.codigos)

Tabla `id_codigos`: una fila por código emitido.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `idotp` | varchar(64) | PK | no | — | — | Identificador único del código emitido. |
| `telefono` | varchar(20) |  | sí | — | — | Número en E.164 al que se envió el código. |
| `iusuario` | varchar(120) |  | sí | — | — | Usuario al que pertenece ese número. |
| `estado` | varchar(20) |  | sí | — | — | Estado del código: `pendiente`, `usado`, `agotado` o `expirado`. |
| `expira` | datetime |  | sí | — | — | Fecha y hora en que el código deja de servir. |
| `intentos` | int |  | sí | `0` | — | Intentos fallidos de verificación. |
| `maxIntentos` | int |  | sí | — | — | Intentos que se permiten antes de anular el código. |
| `canal` | varchar(40) |  | sí | — | — | Canal por el que salió el código (por defecto, `whatsapp`). |
| `actor` | varchar(60) |  | sí | — | — | Quién emitió el código (el sistema: `sistema-otp`). |
| `creado` | datetime |  | sí | — | — | Fecha y hora en que se emitió el código. |

### `id_eventos` (identity.eventos)

Tabla `id_eventos`: una fila por evento de seguridad.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `ievento` | varchar(64) | PK | no | — | — | Identificador único del evento. |
| `iusuario` | varchar(120) |  | sí | — | — | Usuario al que se refiere el evento. |
| `accion` | varchar(80) |  | no | — | — | Acción registrada: `login`, `logout_all`, `password`, `bloqueo`, `dispositivo_nuevo` o `viaje_imposible`. |
| `entidad` | varchar(80) |  | sí | — | — | Entidad sobre la que recayó la acción, cuando aplica. |
| `entidad_id` | varchar(120) |  | sí | — | — | Identificador del registro de esa entidad, cuando aplica. |
| `ip` | varchar(64) |  | sí | — | — | Dirección IP desde la que se originó el evento. |
| `user_agent` | varchar(400) |  | sí | — | — | Cabecera user-agent completa del cliente que originó el evento. |
| `dispositivo` | varchar(40) |  | sí | — | — | Tipo de dispositivo derivado del user-agent. |
| `jdata` | json |  | sí | — | — | JSON libre con el detalle adicional del evento. |
| `creado` | datetime |  | sí | — | — | Fecha y hora del evento. |

### `id_identidades` (identity.identidades)

Tabla `id_identidades`: una fila por canal y valor.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iidentidad` | varchar(250) | PK | no | — | — | El canal y el valor juntos (`canal:valor`): la llave impide que sea de dos personas. |
| `iusuario` | varchar(120) |  | no | — | — | Persona a la que pertenece. |
| `canal` | varchar(40) |  | no | — | — | Canal en el que se la reconoce (`whatsapp`, `telegram`…). |
| `valor` | varchar(200) |  | no | — | — | El teléfono en E.164 o la referencia del canal. |
| `cuenta` | varchar(120) |  | sí | — | — | Cuenta de negocio con la que se vio la referencia (una referencia solo vale dentro de su cuenta). |
| `bverificada` | bool |  | sí | `false` | — | Si el canal la confirmó; sin verificar cede ante quien la demuestre. |
| `creado` | datetime |  | sí | — | — | Fecha y hora en que se enlazó. |

### `id_claves` (identity.claves)

Tabla `id_claves`: una fila por persona con clave corta.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iusuario` | varchar(120) | PK | no | — | — | Persona dueña de la clave. |
| `hash` | varchar(300) |  | no | — | — | Hash PBKDF2-SHA256 de la clave, con sal y el secreto del servidor. |
| `fhmod` | datetime |  | sí | — | — | Fecha y hora del último cambio. |

### `id_frenos` (identity.frenos)

Tabla `id_frenos`: una fila por contador.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `ifreno` | varchar(250) | PK | no | — | — | Qué cuenta: `cuenta:…`, `red:…` o `app:…`. |
| `cuenta` | int |  | sí | `0` | — | Intentos apuntados. |
| `desde` | bigint |  | sí | `0` | — | Primer intento de la cuenta actual (milisegundos). |
| `hasta` | bigint |  | sí | `0` | — | Hasta cuándo hay que esperar (milisegundos). |
| `version` | int |  | sí | `0` | — | Sube en cada escritura: ordena a los que compiten. |

### `id_equipos` (identity.equipos)

Tabla `id_equipos`: una fila por equipo conocido.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iequipo` | varchar(64) | PK | no | — | — | Huella del secreto que guarda el navegador (el secreto no se guarda). |
| `iusuario` | varchar(120) |  | no | — | — | Persona que entró desde ese equipo. |
| `creado` | datetime |  | sí | — | — | Fecha y hora en que se recordó. |

### `id_invitaciones` (identity.invitaciones)

Tabla `id_invitaciones`: una fila por invitación.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iinvitacion` | varchar(64) | PK | no | — | — | Identificador de la invitación. |
| `huella` | varchar(64) |  | no | — | — | Huella del código (el código solo se ve al crearla). |
| `iusuario` | varchar(120) |  | no | — | — | Persona invitada. |
| `canal` | varchar(40) |  | no | — | — | Canal por el que se canjea. |
| `creada_por` | varchar(120) |  | no | — | — | Quién la creó. |
| `creado` | datetime |  | sí | — | — | Fecha y hora en que se creó. |
| `expira` | datetime |  | sí | — | — | Fecha y hora en que deja de servir. |
| `estado` | varchar(20) |  | no | — | — | `viva`, `usada` o `anulada`. |
| `usada` | datetime |  | sí | — | — | Fecha y hora en que se canjeó. |

### `id_locales` (identity.locales)

Tabla `id_locales`: una fila por apodo de una app.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `ilocal` | varchar(120) | PK | no | — | — | La app y el apodo juntos (`app:apodo`): la llave impide repetirlo. |
| `iapp` | varchar(60) |  | no | — | — | App a la que pertenece. |
| `apodo` | varchar(40) |  | no | — | — | Apodo, en minúsculas. |
| `iusuario` | varchar(120) |  | no | — | — | La cuenta de `id_usuarios`. |
| `bcambiar` | bool |  | sí | `true` | — | Si debe cambiar la contraseña al entrar. |
| `creado` | datetime |  | sí | — | — | Fecha y hora en que se creó. |

## Rutas

### CRUD de las entidades

| Entidad | Colección | Un registro | Acciones | Seguridad |
| --- | --- | --- | --- | --- |
| `identity.usuarios` | `/usuarios` | `/usuario/{iusuario}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | sesión y permiso |

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/usuarios/login` | `login` | pública | Inicia sesión con usuario y contraseña; valida los datos, responde con el token JWT, su vigencia y el usuario (401 si son inválidos, 429 si hay bloqueo por intentos). |
| POST | `/usuario/renovar` | `renovar` | sesión | Con un token vigente emite otro de la misma sesión con la vigencia completa; falla si el token venció, fue revocado o la sesión no es renovable. |
| DELETE | `/usuario/logout` | `logout` | sesión | Cierra la sesión del token actual: la revoca en el servidor y el cliente olvida el token. |
| DELETE | `/usuario/logout/all` | `logoutAll` | sesión | Cierra la cuenta en todos los dispositivos: revoca todas las sesiones del usuario y devuelve cuántas fueron. |
| GET | `/usuario/sessions` | `sessions` | sesión | Lista las sesiones vigentes del usuario con IP, dispositivo, sistema operativo, navegador, último acceso y cuál es la actual. |
| PUT | `/usuario/password` | `password` | sesión | Cambia la contraseña del usuario de la sesión (exige la actual y aplica la política de longitud) y revoca las demás sesiones. |
| GET | `/usuarios/events` | `events` | sesión | Consulta la auditoría de eventos, filtrable por usuario, acción y rango de fechas, con paginación. |
| POST | `/usuarios/otp` | `otpSolicitar` | pública | Pide un código de un solo uso para el número dado y lo manda por el canal configurado (WhatsApp); devuelve hasta cuándo vive. 404 si no hay ningún usuario con ese número. |
| POST | `/usuarios/otp/verificar` | `otpVerificar` | pública | Entrega el código recibido: si es correcto abre la sesión (el mismo token que el login con contraseña) y si no, cuenta el intento y avisa cuando se agotan. |
| POST | `/usuarios/login/clave` | `loginClave` | pública | Entra con el teléfono (o la referencia) y la clave corta desde un equipo que ya entró con esa cuenta; cada fallo cuenta y a partir del tercero hay que esperar. 404 si la app no usa clave corta. |
| POST | `/usuarios/login/local` | `loginLocal` | pública | Entra con el apodo y la contraseña de un usuario de la app de la petición; en la primera entrada exige una contraseña nueva. 404 si no se usan usuarios locales. |
| PUT | `/usuario/clave-corta` | `cambiarClave` | sesión | Pone la clave corta del usuario de la sesión; si ya tiene una exige la actual, y sus fallos cuentan igual que al entrar. |
| GET | `/.well-known/jwks.json` | `jwks` | pública | Publica la llave pública del emisor en formato JWKS (ruta estándar), disponible solo cuando se firma con ES256. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `secret` | texto | — |
| `pepper` | texto | — |
| `expiresIn` | número | — |
| `issuer` | texto | — |
| `iterations` | número | — |
| `admin` | objeto | — |
| `security` | objeto | — |
| `trustProxy` | número | — |
| `trustedIssuers` | lista | — |
| `jwt` | objeto | — |
| `renovable` | sí/no | — |
| `cookie` | texto | — |
| `otp` | objeto | — |
| `clave` | objeto | — |
| `locales` | sí/no | — |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `identity.usuarios` | sí | sí | todas | `prePost` · `prePut` |
| `identity.sesiones` | no | no | ninguna | — |
| `identity.intentos` | no | no | ninguna | — |
| `identity.codigos` | no | no | ninguna | — |
| `identity.eventos` | no | no | ninguna | — |
| `identity.identidades` | no | no | ninguna | — |
| `identity.claves` | no | no | ninguna | — |
| `identity.frenos` | no | no | ninguna | — |
| `identity.equipos` | no | no | ninguna | — |
| `identity.invitaciones` | no | no | ninguna | — |
| `identity.locales` | no | no | ninguna | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 6: `POST /usuarios/login`, `POST /usuarios/otp`, `POST /usuarios/otp/verificar`, `POST /usuarios/login/clave`, `POST /usuarios/login/local`, `GET /.well-known/jwks.json` | ninguna sesión |
| sesión | 7: `POST /usuario/renovar`, `DELETE /usuario/logout`, `DELETE /usuario/logout/all`, `GET /usuario/sessions`, `PUT /usuario/password`, `GET /usuarios/events`, … | una sesión válida |
| sesión y permiso | 6: `GET /usuario/{iusuario}`, `POST /usuario`, `PUT /usuario/{iusuario}`, `DELETE /usuario/{iusuario}`, `GET /usuarios`, `GET /usuarios?q=<QuerySpec>` | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/id-identity-01.json","alt":"Diagrama er 1 de id-identity","atributos":"diagram-style=paradigm color=viewer"}
```

Versión estática: [SVG](../999-Adjuntos/er/id-identity.svg) · [PNG](../999-Adjuntos/er/id-identity.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/id-identity-02.json","alt":"Diagrama component-diagram 2 de id-identity","atributos":"diagram-style=paradigm","ancho":934,"alto":355}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### post · `POST /usuario`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-identity-03.json","alt":"Diagrama flowchart 3 de id-identity","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer"}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-identity-04.json","alt":"Diagrama sequence 4 de id-identity","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer"}
```

---

### list · `GET /usuarios`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-identity-05.json","alt":"Diagrama flowchart 5 de id-identity","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer"}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-identity-06.json","alt":"Diagrama sequence 6 de id-identity","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer"}
```

---

### login · `POST /usuarios/login`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-identity-07.json","alt":"Diagrama flowchart 7 de id-identity","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer"}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-identity-08.json","alt":"Diagrama sequence 8 de id-identity","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer"}
```

---

### renovar · `POST /usuario/renovar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-identity-09.json","alt":"Diagrama flowchart 9 de id-identity","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer"}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-identity-10.json","alt":"Diagrama sequence 10 de id-identity","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer"}
```

---

### logout · `DELETE /usuario/logout`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-identity-11.json","alt":"Diagrama flowchart 11 de id-identity","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer"}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-identity-12.json","alt":"Diagrama sequence 12 de id-identity","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer"}
```

---

### logoutAll · `DELETE /usuario/logout/all`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-identity-13.json","alt":"Diagrama flowchart 13 de id-identity","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer"}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-identity-14.json","alt":"Diagrama sequence 14 de id-identity","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer"}
```

---

### sessions · `GET /usuario/sessions`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-identity-15.json","alt":"Diagrama flowchart 15 de id-identity","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer"}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-identity-16.json","alt":"Diagrama sequence 16 de id-identity","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer"}
```

---

### password · `PUT /usuario/password`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-identity-17.json","alt":"Diagrama flowchart 17 de id-identity","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer"}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-identity-18.json","alt":"Diagrama sequence 18 de id-identity","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer"}
```

---

### events · `GET /usuarios/events`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-identity-19.json","alt":"Diagrama flowchart 19 de id-identity","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer"}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-identity-20.json","alt":"Diagrama sequence 20 de id-identity","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer"}
```

---

### otpSolicitar · `POST /usuarios/otp`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-identity-21.json","alt":"Diagrama flowchart 21 de id-identity","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer"}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-identity-22.json","alt":"Diagrama sequence 22 de id-identity","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer"}
```

---

### otpVerificar · `POST /usuarios/otp/verificar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-identity-23.json","alt":"Diagrama flowchart 23 de id-identity","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer"}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-identity-24.json","alt":"Diagrama sequence 24 de id-identity","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer"}
```

---

### loginClave · `POST /usuarios/login/clave`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-identity-25.json","alt":"Diagrama flowchart 25 de id-identity","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer"}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-identity-26.json","alt":"Diagrama sequence 26 de id-identity","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer"}
```

---

### loginLocal · `POST /usuarios/login/local`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-identity-27.json","alt":"Diagrama flowchart 27 de id-identity","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer"}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-identity-28.json","alt":"Diagrama sequence 28 de id-identity","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer"}
```

---

### cambiarClave · `PUT /usuario/clave-corta`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-identity-29.json","alt":"Diagrama flowchart 29 de id-identity","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":660}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-identity-30.json","alt":"Diagrama sequence 30 de id-identity","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":779}
```

---

### jwks · `GET /.well-known/jwks.json`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-identity-31.json","alt":"Diagrama flowchart 31 de id-identity","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer"}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-identity-32.json","alt":"Diagrama sequence 32 de id-identity","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer"}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";

const identity = createServer(identityServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [identity] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { identity as identityPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";

const identity = createClient(identityPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Las tres puertas (registro global)

[![Las tres puertas](../999-Adjuntos/010-Diagramas/tres-puertas.svg)](../999-Adjuntos/010-Diagramas/tres-puertas.svg)

La seguridad del Router no depende de ningún plugin: depende de tres puertas de **libre definición** en el registro global (`registry.secure({...})`):

| Puerta | Firma | Qué decide |
|---|---|---|
| `extract(req)` | `Request → SessionInfo \| null` | saca la sesión del request (p. ej. del JWT). Sin esta puerta **no hay seguridad**: toda ruta se sirve (skip). |
| `protected(info)` | `SessionInfo \| null → boolean` | si hay sesión válida (default: `info !== null`). Una ruta `protected` sin sesión válida → 401. |
| `permissions(info, action, entity, { method, route })` | `→ { allowed, value?, reason? }` | si la acción se permite; `value` viaja a los handlers en `ctx.state.permiso`. Sin puerta: permitido. |

`SessionInfo` es `{ id, role?, claims?, ... }`: cualquier sistema que produzca eso sirve. La sesión de cada request viaja en `ctx.session` y `ctx.state.session`; `ctx.state.can(accion, entidad?)` evalúa la puerta de permisos desde un handler; `controller.permissions(accion)` hace lo mismo desde código (fuera de un request usa `registry.session`, el **singleton** de sesión que el cliente deja al hacer login).

Los plugins JSON de identidad y permisos **aportan implementaciones** de esas puertas: entran al registro solo donde el consumidor no definió la suya (y `registry.secure({...})` siempre gana). Así:

| Lo que carga el consumidor | Qué pasa |
|---|---|
| nada (ni plugins ni puertas) | sin seguridad: las rutas `protected` se sirven (skip) |
| `identityServer` | `extract` del JWT: rutas protegidas exigen sesión (401); sin puerta de permisos todo pasa |
| `identityServer` + `permisosServer` | además, matriz rol → acción (403 si se niega) |
| `permisosServer` + un `extract` propio | permisos con el sistema de identidad del consumidor |
| `identityServer` + un `permissions` propio | identidad DER con el sistema de permisos del consumidor |

Los dos plugins son **herméticos**: ninguno importa al otro. La relación `usuario` del DER de permisos apunta a la entidad `identity.usuarios` por nombre y solo resuelve si esa entidad está registrada.

### Clave corta, invitaciones y usuarios de una app

Se activan con `cfg.clave` (`{}` = por defecto) y `cfg.locales`. La clave corta son 4 letras o cifras y la protege el servidor: el tercer fallo espera 30 s, el cuarto 2 min y el quinto la cierra hasta entrar por WhatsApp. Los intentos se apuntan en la base antes de comparar, así que los simultáneos cuentan todos. Desde un equipo nuevo la clave no basta. El detalle está en la [skill de identidad](../../agents/skills/identity.md).

### Integración

```ts
import { createRouter, createServer, sqliteDatabase } from ".../src/02-controllers/server/sqlite.ts";
import { identityServer, permisosServer } from ".../src/03-plugins/index.ts";

const auth = createServer(identityServer, { db, cfg: { secret: "env:JWT_SECRET", expiresIn: 172800 /* 48 h, el default */, admin: { usuario: "admin", password: "env:ADMIN_PASSWORD" } }, env });
const permisos = createServer(permisosServer, { db, cfg: { admins: ["admin"], denyByDefault: false } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, permisos] });
await router.seed();                   // tablas de todos (incl. plugins) + seed de cada plugin
```

`createServer(json, { db, cfg, env })` valida `cfg` con el Zod del plugin (`.strict()`), resuelve `"env:NOMBRE"` (de `env` o del proceso; en Workers, el `env` del fetch) y devuelve el plugin armado: `controllers.<clave>` (un `ServerController` por entidad del JSON), `list`, `routes` (irregulares ya resueltas), `security` (puertas enlazadas), `seed()`, `state` y las operaciones como métodos (`auth.login(...)`, `auth.verify(token)`, `permisos.puede(usuario, empresa, accion)`, `permisos.exigir(...)`).

### Qué protege cada registro (por endpoint)

```ts
new ServerController(ProductoEntity, { db, security: { public: ["list", "get", "doc"] } });   // el resto: sesión + permisos
new ServerController(PedidoEntity, { db, security: true });                                   // todo protegido + permisos
new ServerController(NotaEntity,   { db, security: { permissions: false } });                 // sólo sesión
// sin `security` (ni en la entidad ni en el controller): pública
routes: [{ method: "GET", path: "reportes/x", security: "protected", handler }]               // sólo sesión; `true` = sesión + permisos
```

`security` se puede declarar en la **entidad** (compartida con el client) y el controller la sobreescribe. `SecurityDef`: `public` (gana), `protected` (`true` = todas las no públicas, o la lista), `permissions` (default `true`) y `actions` (ids personalizados). En rutas irregulares la seguridad se escribe en su **forma mínima** y se INFIERE (`action ⇒ permissions ⇒ protected`): nada/`false`/`"public"` = pública; `"protected"` = sólo sesión; `true` = sesión + permisos con el id de la ruta; `{ action: "apps.administrar" }` = sesión + permisos con esa acción. Nunca se escriben `protected` ni `permissions` a mano; la forma larga `{ protected, permissions, action }` sigue valiendo (compatibilidad). Lo que contradiga la inferencia (`{ protected: false, permissions: true }`, `{ permissions: false, action }`, `{ protected: false, action }`, una `action` vacía, o una `action` declarada en una acción pública) da **error al registrar la ruta** (nunca al pedirla) con la ruta y la combinación en el mensaje. `/doc` es pública por defecto (contexto para agentes); para protegerla, inclúyela en la lista `protected`. La seguridad se resuelve por ruta (`RouteInfo.security`).

Orden en cada request: `extract` → (ruta protegida) `protected` → (con `permissions`) puerta de permisos → `guard` → `pre*`/`preConfirm` → acción. En una ruta pública la sesión se intenta igual (`ctx.session`), pero un token inválido no la bloquea.

### Plugin de identidad

Las acciones de sesión son **paths de la entidad `usuarios`**: las que aún no conocen al usuario cuelgan del plural (`usuarios/…`); las del usuario de la sesión cuelgan del singular **sin pks** (`usuario/…`: el usuario es el del token). Solo el JWKS es un path irregular del plugin (ruta estándar).

| Path (acción) | Ruta | Seguridad | Qué hace |
|---|---|---|---|
| `login` | `POST usuarios/login` `{ usuario, password }` | pública | `{ token, tipo: "Bearer", expira, usuario }` · 401 «Usuario o contraseña inválidos» · 429 bloqueado |
| `renovar` | `POST usuario/renovar` | sesión | con un token vigente emite otro de la MISMA sesión con la vigencia completa (48 h por defecto, `expiresIn`); vencido o revocado 401; `renovable: false` 403 |
| `logout` | `DELETE usuario/logout` | sesión | revoca la sesión del token (204); el mismo token responde 401 después; con `cookie`, la borra |
| `logoutAll` | `DELETE usuario/logout/all` | sesión | revoca **todas** las sesiones del usuario y devuelve `{ revocadas }` |
| `sessions` | `GET usuario/sessions` | sesión | sesiones vigentes con IP, dispositivo, SO, navegador, último acceso y `actual` |
| `changePassword` | `PUT usuario/password` `{ actual, nueva }` | sesión | exige la actual, aplica la política, revoca las demás sesiones |
| `events` | `GET usuarios/events` | sesión | auditoría filtrable por `iusuario`, `accion`, `desde`, `hasta`, `limit`, `offset` |
| `jwks` (irregular) | `GET /.well-known/jwks.json` | pública | llave pública (solo con `jwt.alg: "ES256"`) |
| CRUD + list `usuario` / `usuarios` | REST | sesión + permisos | `usuarios` es `exposed` y `administrable`; `password` se recibe y nunca se guarda ni devuelve |

- **Usuarios:** `id_usuarios (iusuario string pk, nombre, email, bactivo, jdata, creado, hash)`. `hash` es una columna `hidden`: no se selecciona, no se retorna y no se puede pedir ni filtrar en `query()` (400). `sesiones`, `intentos` y `eventos` son `exposed: false`: solo se tocan por los paths de arriba.
- **Hash:** PBKDF2-SHA256 (100 000 iteraciones por defecto, el máximo de Workers) sobre `HMAC-SHA256(pepper, contraseña)`; `pepper` separado del `secret` (si falta, se usa el `secret`). Sal aleatoria de 16 bytes. Formato: `pbkdf2-sha256$<iter>$<sal>$<hash>`. Comparación en tiempo constante.
- **JWT HS384** (o **ES256** con `jwt: { alg, kid, privateJwk, publicJwk }` y `trustedIssuers` para aceptar tokens de otros emisores vía JWKS) con `sub` (iusuario), `jti` (sesión), `iat`, `exp`, `iss?` y `nombre?`. La verificación solo acepta el algoritmo configurado (un `alg: none` se rechaza), distingue «Token vencido» de «Token inválido: …» y exige la sesión `id_sesiones` vigente y el usuario activo. **El rol no viaja en el token:** se lee en cada request.
- **`extract`:** `Authorization: Bearer <token>` → `{ id: sub, claims }`; sin cabecera → `null` (anónimo).
- **`seed`:** crea `admin` si está configurado y no existe. La secret key debe tener al menos 32 caracteres y nunca se versiona: va por `env:`.

### Catálogo de roles homogéneo

Todos los plugins y APIs piden roles POR NOMBRE de este catálogo (nadie inventa sinónimos). Un rol es el nombre que se guarda en `id_roles`.

| Rol | Quién es | Alcance |
|---|---|---|
| `root` | desarrollo (la plataforma) | acceso total a todo y a todas las empresas |
| `admin` | administra la empresa o la app | usuarios, roles, configuración, baja de datos de SU ámbito |
| `auditor` | revisa y manda a solucionar | lee todo su ámbito, reporta, crea reportes/observaciones y SOLICITA solución (errores); no escribe datos de negocio |

Cada app puede declarar roles propios además de esos tres (por ejemplo, un CRM con `propietario`, `agente` y `lector`). Reglas: un rol nunca asigna ni toca uno mayor al suyo; `root` > `admin` > resto; `auditor` es transversal (no sube ni baja en la escala). **DER no define ninguno de esos nombres** (no hay constantes de roles en la libreria): cada app declara los suyos y los siembra (`cfg.acciones` y `cfg.roles` de `permisos`).

### El plugin de permisos (uno solo)

El sistema de permisos de DER es el plugin `permisos` (`id-permisos`): el **catálogo de acciones**, los **roles**, la
**matriz** (rol x acción) y las **asignaciones** viven en la base (`id_acciones`, `id_roles`, `id_matriz`,
`id_asignaciones`), y el código sólo comprueba **ACCIONES** (`usuarios.rol`, `tiquetes.ver`…). Ver
[[id-permisos|Permisos]].

Además, ese plugin es la **puerta del registro** (`security.permissions`): la acción de la ruta es su id estable
(`DELETE:/producto/{iproducto}`) y `cfg.aliases` la traduce a una clave del catálogo. Con `cfg.denyByDefault`, una
acción que no esté en el catálogo se NIEGA.

**Los roles base** son `root`, `admin` y `auditor` (más los que declare la app).

### Acciones de seguridad personalizadas

Por defecto cada ruta se evalúa con su id autogenerado (`DELETE:/producto/{iproducto}`). En el registro se puede vincular a una acción propia, que además puede compartirse entre rutas:

```ts
new ServerController(ProductoEntity, {
  db,
  security: {
    public: ["list", "get"],
    actions: {
      delete: "productos.eliminar",
      put: "productos.editar", putList: "productos.editar",       // dos rutas, una acción
      getCfg: "productos.config", putCfg: "productos.config",     // un id para leer y escribir (como CFG:/ de ISS)
    },
  },
  routes: [{ method: "GET", path: "reportes/ventas", security: { action: "reportes.ver" },
    async handler(_i, ctx) { const ok = await (ctx.state.can as CanFn)("auditoria"); /* ... */ } }],
});
createServer(permisosServer, { db, cfg: { accionesExtra: [{ clave: "auditoria.ver", grupo: "auditoria" }] } });   // capacidades sólo de código
```

- Una acción compartida por varios verbos admite un valor partido: `{ "GET": true, "PUT": false }`.
- **`ctx.state.can(accion, entidad?)`** evalúa la puerta de permisos desde el handler o los hooks. Sin puertas responde permitido (skip); con sesión anónima, el plugin de permisos niega.
- **Catálogo** (`GET /permisos?catalogo=1`): `[{ id, routes: [{ id, method, path }] }]`. Las capacidades solo de código aparecen con `routes: []`.
- **Perfil** (`GET /permisos/s/mios`): el mapa completo accion -> permitido (lo que pinta el front).
- **Matriz** (`PUT /permisos/s/roles/{irol}/matriz`): cambia celdas de un rol; una acción que no esté en el catálogo no concede nada.

### Anatomía de un plugin JSON

[![Anatomía de un plugin](../999-Adjuntos/010-Diagramas/anatomia-plugin.svg)](../999-Adjuntos/010-Diagramas/anatomia-plugin.svg)

- **El client y el server hablan el mismo idioma:** el server no es otro JSON, es el transversal con un push encima. Lo que el JSON define de la entidad (`EntityDef`) va a la entidad; lo demás (`hidden`, `actions`, `expose`, `sse`, `handler`/`sse` de endpoints y paths…) a la config del `ServerController`.
- **`exposed` y `administrable` explícitos por entidad:** `exposed: false` no publica ninguna ruta de la entidad; `administrable: false` publica solo lecturas (list, get, query, doc, getCfg): así el consumidor decide qué entidades del plugin se administran por CRUD (y el DER de permisos puede dar permisos sobre ellas).
- **Pojos indirectos:** `plugin.controllers.usuarios.pojo({ iusuario: "ana" })` o `registry.pojo("usuarios", ...)`; el plugin nunca exporta clases.
- **Paths irregulares** (`IrregularPath`: `{ method, path, prefix?, pks?, security?, zod?, returns?, action?, variant?, cfgVariants? }`): dentro de una entidad (`paths`) cuelgan de su `plural` (default) o `singular`, y con `pks` llevan las pks (`usuario/{iusuario}/sufijo`, el handler las recibe en `input.pks`); a nivel de plugin (`irregularPaths`) no pertenecen a ninguna entidad. El client los llama con `plugin.call("path", body?, pks?)` (valida `zod` antes del fetch); el server les pone `handler(input, ctx)` / `sse(input, send, ctx)` con `this` = el plugin armado.
- **Las operaciones de cada path:** la acción PRINCIPAL (`action: { fn, nombre? }`) y, si la misma url tiene otras formas, las variantes (`variant: { nombre: fn }`) con sus ajustes (`cfgVariants: { nombre: { zod?, returns? } }`). La `fn` (y las de las variantes) son funciones con `this` = el plugin armado (`ClientPlugin` o `ServerPlugin`) que quedan como métodos (`auth.login()`); las del `index.ts` son de cliente, las del `server.ts` de server, y el server puede sobreescribir las del cliente.
- **El nombre público de la acción** es, por defecto, la clave de la ruta (`action: { fn }` en `crear` → `plugin.crear`); si la operación conserva otro nombre histórico se declara (`action: { fn, nombre: "misPermisos" }` → `plugin.misPermisos`): el nombre público NUNCA cambia.
- **`cfgVariants` es PARALELO a `variant`** (las mismas claves): lo que no aparece se hereda de la acción principal (el zod de la ruta y su `returns`); sólo se puede sobrescribir el zod de entrada y el `returns` (path, método y seguridad son de la url: si cambian, es otra ruta). Una clave de `cfgVariants` que no exista en `variant` no compila y el Zod la rechaza en runtime.
- **Las operaciones del server que NO cuelgan de una url** se declaran en `ServerPluginDef.enProceso` (un objeto `{ nombre: fn }`) y quedan como métodos del plugin (p. ej. `asignarGlobal` de id-roles, `verify` de id-identity).
- Un guardián vigila la estructura y que ninguna entrada de cliente alcance nada del servidor (ni por `import type`).

#### Clientes

```ts
import { createClient, identity, permissions } from ".../src/03-plugins/client.ts";

const auth = createClient(identity, { baseUrl: "/api", onToken: (t) => guardar(t) });
await auth.login({ usuario: "ana", password: "..." });        // valida con el mismo Zod que el server; deja registry.session
const productos = new ClientController(ProductoEntity, { baseUrl: "/api", headers: auth.headers });  // manda el token
const permisos = createClient(permissions, { baseUrl: "/api", headers: auth.headers });
const { perms } = await permisos.profile();                     // GET /permisos
await permisos.load({ roles: [...], acciones: [...] });         // PUT /permisos
await permisos.catalog();                                       // GET /permisos?catalogo=1
await permisos.controllers.roles.query({ include: { acciones: true } });    // CRUD/list del DER
await auth.controllers.usuarios.post({ iusuario: "beto", password: "..." });
await auth.logout();                                            // DELETE usuario/logout, olvida el token y la sesión singleton
```

### Escribir un plugin propio

```ts
export const auditoria: PluginDef = {
  name: "auditoria",
  entities: {
    registros: {
      singular: "auditoria/registro", plural: "auditoria/registros", schema: {...}, security: true,
      exposed, administrable: false,                                     // solo lectura por CRUD
      paths: { resumen: { method: "GET", path: "resumen", security: "protected", action: { fn: function resumen(this: ClientPlugin) { return this.call("resumen"); } } } },   // auditoria/registros/resumen
    },
  },
  irregularPaths: {
    campana: { method: "GET", path: "@plural/campana" },                      // el espacio de nombres del plugin
    contador: { method: "GET", path: "$campana/contador" },                    // -> auditoria/campana/contador
    salud: { method: "GET", path: "@plural/salud" },                           // no pertenece a una entidad
  },
};
export const auditoriaServer: ServerPluginDef = Obj.insert(auditoria, {
  entities: { registros: { paths: { resumen: { async handler(this: ServerPlugin) { return this.controllers.registros.query({ pageSize: 10 }); } } } } },
  irregularPaths: { campana: { handler: () => ({ ok: true }) }, contador: { handler: () => ({ ok: true }) }, salud: { handler: () => ({ ok: true }) } },
  security: { permissions(this: ServerPlugin, info, action) { /* otra capa más */ return { allowed: true }; } },
  async seed(this: ServerPlugin) { /* datos iniciales */ },
});
```

**Los comodines de las rutas**: las rutas de un plugin se escriben con comodines que el motor expande **dentro del
plugin**: `@name`/`@singular`/`@plural` (su espacio de nombres), `@<entidad>#<attr>` (un atributo de una entidad),
`$<clave>` (el `path` de un irregular) y `%<clave>` (un alias). Una entidad se cita **siempre** con selector. Es
**hermético** (lo de un plugin no se ve en otro), **no cambia la URL servida** (sólo compacta el prefijo repetido) y el
motor **aborta al cargar** si un comodín no existe, si una entidad se cita sin selector, si una clave se repite en un
espacio o si hay un ciclo. Ver [[030-Entidades-y-rutas#los-comodines-de-las-rutas|Los comodines de las rutas]].

### Endurecimiento del login (`cfg.security` de identidad)

Configuración opcional, validada con `ZIdentitySecurityConfig` (`.strict()`). Sin ella el plugin se comporta como antes (sólo sesión y revocación), salvo que la auditoría de intentos y eventos **siempre** se escribe.

```ts
createServer(identityServer, { db, cfg: {
  secret: "env:JWT_SECRET",
  security: {
    maxAttempts: 5,        // fallos por IP o usuario antes de bloquear (1..100)
    windowSeconds: 900,    // ventana de conteo
    lockSeconds: 900,      // duración del bloqueo
    blockNewDevice: false, // true: rechaza un equipo no visto antes
    travel: { enabled: true, minMinutes: 5, block: false }, // cambio de IP en ventana corta
    password: { minLength: 12 }, // mínimo real: 8
  },
}});
```

#### Tablas de auditoría

| Tabla | Contenido |
|---|---|
| `identity_intentos` | un renglón por intento: `ip`, `user_agent`, `dispositivo`, `so`, `navegador`, `resultado` (`ok`/`fallo`/`bloqueado`), `motivo`, `creado` |
| `identity_eventos` | `login`, `logout_all`, `password`, `bloqueo`, `dispositivo_nuevo`, `viaje_imposible` con `ip`, `user_agent`, `dispositivo` y `jdata` libre |
| `identity_sesiones` | `jti`, `iusuario`, `emitido`, `expira`, `brevocado` + `ip`, `user_agent`, `dispositivo`, `so`, `navegador`, `huella` y `ultimo_acceso` (throttle de 60 s) |

#### Decisiones

1. **IP real:** con `trustProxy: N`, el salto N desde el final de `X-Forwarded-For`; con 0 (default), el primero; luego `X-Real-IP`.
2. **Dispositivo:** se deriva del `user-agent` (sin dependencias) y se identifica con `huella` = SHA-256 del UA.
3. **Bloqueo:** cuenta fallos por **IP o usuario** dentro de `max(windowSeconds, lockSeconds)`; al alcanzar `maxAttempts` responde **429** «Demasiados intentos fallidos» incluso con la contraseña correcta, y expira solo.
4. **Dispositivo nuevo:** el primer login de un usuario nunca es «nuevo»; se compara la `huella` contra sus sesiones.
5. **Viaje imposible (básico):** sin geolocalización; cambia la IP y pasan menos de `travel.minMinutes` desde el último login correcto. Con `block: true` responde 403; si no, sólo se audita.
6. **Cambio de contraseña:** exige la actual, aplica `password.minLength`, prohíbe reutilizar la misma y revoca todas las demás sesiones (la actual sigue viva). Registra el evento `password`.

### Capacidades: permisos compuestos y ámbito desde la petición

Una ruta declara sólo `security: { action }`. Quién decide lo resuelven las **capacidades** del Router:

- `permisos` se compone: los proveedores del consumidor y de los plugins (p. ej. **id-roles** con `cfg.politicas`) deciden primero; si ninguno opina, decide la puerta clásica del registro (id-permisos).
- `contexto` da el ámbito (`{ app, empresa }`) de la petición: `contextoDesdePeticion({ app: { query: "app" } })`, `{ param: "iapp" }`, `{ cabecera: "x-empresa" }` o `{ sesion: "iempresa" }`. Queda en `ctx.state.ambito`.

Ejemplo (vista admin-agentes: «rol global `root` O `admn_main` en la app de `?app=`»):

```ts
const roles = createServer(rolesServer, { db, cfg: { politicas: { "agentes.admin": { globales: ["root"], app: ["admn_main"] } } } });
createRouter(ctrls, { plugins: [agentes, roles], capacidades: { sesion, contexto: contextoDesdePeticion({ app: { query: "app" } }) } });
// en el plugin: admin: { method: "GET", path: "agentes/admin", security: { action: "agentes.admin" }, handler }
```

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `010-Seguridad`.

## Código

La carpeta del plugin es `src/03-plugins/02-identidad/id-identity/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
