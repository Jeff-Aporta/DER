---
title: Voz
tags: [plugin, sis-voz, der]
aliases: [sis-voz, voz, 160-Voz]
---

# Voz

## Qué resuelve

La voz con la que habla cada app: qué motor, qué voz y con qué tono convierte el texto en audio.

## Cuándo usarlo

- Cada app debe tener su voz: qué motor, qué voz y con qué tono se convierte el texto en audio.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/01-sistema/sis-voz/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { vozPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `voz.app` | `sis_voz_app` | `voz/app` · `voz/s/apps` | completo | La voz de una app: con qué motor, voz y perfil habla, y si está activa. |

## Columnas por entidad

### `sis_voz_app` (voz.app)

Tabla de voces por app: una fila por app con su configuración de síntesis.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iapp` | varchar(60) | PK | no | — | — | App a la que pertenece esta voz. |
| `motor` | varchar(20) |  | no | — | — | Motor que sintetiza la voz; lo implementa el consumidor. |
| `voz` | varchar(60) |  | no | — | — | Clave de la voz dentro del catálogo del motor. |
| `perfil` | varchar(20) |  | no | — | — | Perfil de generación: `rapido` (respuestas en vivo, sin tono) o `video` (texto con tono). |
| `idioma` | varchar(10) |  | no | — | — | Idioma de referencia (por ejemplo `es`) que el motor puede usar para elegir voz. |
| `tono` | varchar(40) |  | sí | — | — | Dirección actoral opcional, como suave, alegre o serio. |
| `activa` | bool |  | no | — | — | Si la voz está activa; en false la app responde solo por texto. |

## Rutas

### CRUD de las entidades

| Entidad | Colección | Un registro | Acciones | Seguridad |
| --- | --- | --- | --- | --- |
| `voz.app` | `/voz/s/apps` | `/voz/app/{iapp}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | sesión y permiso |

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| GET | `/voz/s/config` | `config` | sesión | Devuelve la voz de la app indicada en `iapp`, o la de por defecto si no tiene la suya. |
| POST | `/voz/s/config` | `guardarConfig` | sesión | Cambia la voz de una app (motor, voz, perfil, idioma, tono y si está activa). |
| POST | `/voz/s/sintetizar` | `sintetizar` | sesión | Sintetiza el texto con la voz de la app y devuelve el audio binario (OGG/Opus). |
| GET | `/voz/s/voces` | `voces` | sesión | Lista las voces que tiene el motor, para el selector del panel de administración. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `porDefecto` | objeto | — |
| `vidaDias` | número | `30` |
| `guardar` | sí/no | `true` |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `voz.app` | sí | sí | todas | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | ninguna | ninguna sesión |
| sesión | 4: `GET /voz/s/config`, `POST /voz/s/config`, `POST /voz/s/sintetizar`, `GET /voz/s/voces` | una sesión válida |
| sesión y permiso | 6: `GET /voz/app/{iapp}`, `POST /voz/app`, `PUT /voz/app/{iapp}`, `DELETE /voz/app/{iapp}`, `GET /voz/s/apps`, `GET /voz/s/apps?q=<QuerySpec>` | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/sis-voz-01.json","alt":"Diagrama er 1 de sis-voz","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":1272}
```

Versión estática: [SVG](../999-Adjuntos/er/sis-voz.svg) · [PNG](../999-Adjuntos/er/sis-voz.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/sis-voz-02.json","alt":"Diagrama component-diagram 2 de sis-voz","atributos":"diagram-style=paradigm","ancho":934,"alto":238}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### post · `POST /voz/app`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-voz-03.json","alt":"Diagrama flowchart 3 de sis-voz","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":594}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-voz-04.json","alt":"Diagrama sequence 4 de sis-voz","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":522}
```

---

### list · `GET /voz/s/apps`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-voz-05.json","alt":"Diagrama flowchart 5 de sis-voz","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":531}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-voz-06.json","alt":"Diagrama sequence 6 de sis-voz","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":470}
```

---

### config · `GET /voz/s/config`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-voz-07.json","alt":"Diagrama flowchart 7 de sis-voz","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":588}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-voz-08.json","alt":"Diagrama sequence 8 de sis-voz","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":731}
```

---

### guardarConfig · `POST /voz/s/config`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-voz-09.json","alt":"Diagrama flowchart 9 de sis-voz","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":699}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-voz-10.json","alt":"Diagrama sequence 10 de sis-voz","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":790}
```

---

### sintetizar · `POST /voz/s/sintetizar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-voz-11.json","alt":"Diagrama flowchart 11 de sis-voz","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":672}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-voz-12.json","alt":"Diagrama sequence 12 de sis-voz","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":790}
```

---

### voces · `GET /voz/s/voces`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-voz-13.json","alt":"Diagrama flowchart 13 de sis-voz","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":592}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-voz-14.json","alt":"Diagrama sequence 14 de sis-voz","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":731}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { vozServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/index.ts";

const voz = createServer(vozServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [voz] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { vozPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/index.ts";

const voz = createClient(vozPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Por que es un transversal

La voz es **parte de la configuracion de la app**, no un parametro de cada mensaje. Por eso:

- se cambia en cualquier momento (panel de administracion) y **todos los bots** (WhatsApp, Telegram…) usan la misma;
- el motor de sintesis lo pone el consumidor: DER no conoce ningun TTS;
- el audio guardado caduca a los 30 dias (`vidaDias`) para poder escucharlo después.

### La tabla

`sis_voz_app` (iapp, motor, voz, perfil, idioma, tono, activa)

| columna | que es |
|---|---|
| `iapp` | que app habla asi (por ejemplo `chat-assistant`) |
| `motor` | el motor de sintesis (lo implementa el consumidor; DER no quema ninguno) |
| `voz` | la clave de la voz (`aiden`, `serena`) |
| `perfil` | `rapido` (en vivo, sin tono) o `video` (con tono) |
| `idioma`, `tono` | pistas para el motor |
| `activa` | con `false` la app responde solo por texto |

### El contrato del motor

```ts
type MotorVoz = {
  sintetizar(p: { texto: string; voz: string; perfil: "rapido" | "video"; idioma: string; tono?: string }): Promise<Uint8Array>;
  voces?(): Promise<{ clave: string; nombre: string; genero?: string }[]>;
};
```

El consumidor tambien puede dar `guardar`: el audio se guarda con su origen (`origin` + `idorigin`) para poder escucharlo.

### Los verbos

```ts
await voz.configDe("chat-assistant");
await voz.configurar("chat-assistant", { voz: "serena", perfil: "rapido" });
const a = await voz.sintetizar({ texto: "Listo", iapp: "chat-assistant" });
```

### Rutas

- `GET /api/voz/s/config?iapp=`
- `POST /api/voz/s/config`
- `GET /api/voz/s/voces`
- `POST /api/voz/s/sintetizar` (devuelve el audio binario)

### Lo que no hace

La transcripción (de voz a texto) no es de este plugin: la hace la app con su propio motor y guarda el texto donde le sirva. Si no hay motor, el texto queda pendiente; nunca se inventa.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/voz.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `160-Voz`.

## Código

La carpeta del plugin es `src/03-plugins/01-sistema/sis-voz/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
