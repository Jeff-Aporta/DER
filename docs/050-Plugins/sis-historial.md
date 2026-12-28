---
title: Historial de acciones
tags: [plugin, sis-historial, der]
aliases: [sis-historial, historial]
---

# Historial de acciones

## Qué resuelve

Saber quién hizo cada cosa, desde dónde y qué cambió, en cualquier API y sin guardar secretos.

Los eventos de seguridad de una cuenta (entradas, bloqueos, cambios de contraseña) siguen en [[id-identity]]
(`id_eventos`). Aquí van las acciones de la app: editar un usuario, mover un número, cambiar un precio.

## Cuándo usarlo

- Tienes que responder «quién cambió esto y cómo estaba antes».
- Un plugin usa la capacidad `auditoria` y quieres que lo que registra quede guardado.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/01-sistema/sis-historial/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { historialPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-historial/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `historial.historial` | `sis_historial` | `historial` · `historiales` | no se publica por CRUD | Una acción hecha por una persona o por una tarea automática, con lo que cambió. |

## Columnas por entidad

### `sis_historial` (historial.historial)

Tabla `sis_historial`: una fila por acción. Los datos de la persona se copian al guardar: cambiarle el nombre no cambia su historial.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `ihistorial` | varchar(64) | PK | no | — | — | Identificador de la acción; se ordena por su llegada y sirve de cursor. |
| `fecha` | datetime |  | no | — | — | Fecha y hora de la acción. |
| `accion` | varchar(120) |  | no | — | — | Qué se hizo, con la clave de la app (por ejemplo `usuarios.editar`). |
| `iusuario` | varchar(120) |  | sí | — | — | Persona que lo hizo; vacío si fue una tarea automática. |
| `actor_nombre` | varchar(200) |  | sí | — | — | Cómo se llamaba esa persona en ese momento. |
| `actor_apodo` | varchar(120) |  | sí | — | — | Su apodo en ese momento, si entraba con uno. |
| `actor_telefono` | varchar(80) |  | sí | — | — | Su teléfono o referencia de WhatsApp en ese momento. |
| `iapp` | varchar(120) |  | sí | — | — | App en la que ocurrió. |
| `iempresa` | varchar(120) |  | sí | — | — | Empresa en la que ocurrió. |
| `entidad` | varchar(120) |  | sí | — | — | Qué clase de registro se tocó. |
| `entidad_id` | varchar(200) |  | sí | — | — | Cuál registro se tocó. |
| `ip` | varchar(64) |  | sí | — | — | Dirección de red desde la que se hizo. |
| `antes` | json |  | sí | — | — | Los campos que cambiaron, como estaban. |
| `despues` | json |  | sí | — | — | Los campos que cambiaron, como quedaron. |
| `omitidos` | json |  | sí | — | — | Nombres de los campos que se tocaron y no se guardan por ser secretos. |
| `detalle` | json |  | sí | — | — | Datos de más que la app quiera dejar, también sin secretos. |

## Rutas

### CRUD de las entidades

Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| GET | `/historial` | `historial` | pública | Una página del historial, de lo más nuevo a lo más viejo. Filtros: `persona`, `empresa`, `app`, `entidad`, `entidadId`, `accion`, `desde`, `hasta`; se avanza con `cursor` y `limite`. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `nunca` | lista | `[]` |
| `nuncaPorEntidad` | mapa | `{}` |

`services.alcance` recibe la sesión y el ámbito, y devuelve `{ empresas }`: `null` es todas y una lista es solo esas.
**Sin él, quien tiene el permiso `historial.ver` lee el de todas las empresas**: una app con varias empresas lo declara.

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `historial.historial` | no | no | ninguna | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 1: `GET /historial` | ninguna sesión |
| sesión | ninguna | una sesión válida |
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

- Leer pide el permiso `historial.ver`. No hay ruta para escribir, editar ni borrar.
- El alcance se suma al filtro: pedir otra empresa no lo ensancha.
- Un campo secreto no se guarda ni tapado: queda su nombre en `omitidos`. Son los que delata su nombre (`password`,
  `accessToken`, `clave`…), los de `cfg.nunca` y los de `cfg.nuncaPorEntidad`, a cualquier profundidad y también dentro
  de un texto JSON.

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/sis-historial-01.json","alt":"Diagrama er 1 de sis-historial","atributos":"diagram-style=paradigm color=viewer"}
```

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/sis-historial-02.json","alt":"Diagrama component-diagram 2 de sis-historial","atributos":"diagram-style=paradigm"}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### historial · `GET /historial`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-historial-03.json","alt":"Diagrama flowchart 3 de sis-historial","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer"}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-historial-04.json","alt":"Diagrama sequence 4 de sis-historial","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer"}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { historialServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-historial/index.ts";

const historial = createServer(historialServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [historial] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { historialPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-historial/index.ts";

const historial = createClient(historialPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

- Los datos de la persona se copian al guardar: cambiarle el nombre no cambia su historial.
- `antes` y `despues` llevan solo los campos distintos. Un alta va entera en `despues`; una baja, en `antes`.
- Con el `ctx` de la escritura, `registrar` entra en su transacción: si se deshace, tampoco queda historial.
- `actor: null` es una tarea automática. Una persona siempre va con su id, también la que entra con apodo.
- La lectura va por cursor (`siguiente`), así que una acción nueva no repite ni salta filas entre páginas.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/historial.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.

## Código

La carpeta del plugin es `src/03-plugins/01-sistema/sis-historial/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
