## Qué resuelve

El hilo de conversación que cualquier registro puede tener: comentarios, mensajes privados o reseñas, con respuestas anidadas.

El sistema de conversación transversal: comentarios, mensajes privados, reseñas o el detalle de un tiquete usan el mismo
DER. Solo cambian el componente y las reglas del controlador; el modelo es uno.

## Cuándo usarlo

- Un registro necesita su hilo de conversación: comentarios, mensajes privados, reseñas o el detalle de un tiquete.
- Necesitas respuestas anidadas con un solo modelo para todos esos casos.

## Configuración

## Permisos y seguridad

## Rutas

## Ejemplos

## Detalle y reglas

### Entidad `mensajes` (tabla `com_mensajes`)

| Columna | Tipo | Qué es |
|---|---|---|
| `tdespacio` | string 60 (pk) | el tipo de contexto (`tks`, `privado`, `video`…) |
| `iref` | string 120 (pk) | el id de la entidad comentada |
| `imensaje` | string 300 (pk) | el índice en el hilo: `0`, `1`, `10.0`, `10.0.1`… |
| `jcontenido` | json | el historial de versiones: `[{ contenido, fhcre, adjuntos }]` (la última es la vigente) |
| `indexcita` | string 300 | el índice del mensaje citado |
| `bactivo` | bool | baja lógica |
| `iusuario` | string 120 | quién lo escribió |
| `qtotalrespuestas` | virtual | cuántas respuestas anidadas tiene |

### Entidad `adjuntos` (tabla `com_adjuntos`)

`iadjunto` (uuid, pk), `nombre`, `mime`, `bytes`, `clave` (la clave en el almacén del consumidor, R2), `url`, `fhcre`,
`iusuario` y `jmeta`. Los bytes los mueve el almacén que vincula la API: el plugin solo guarda la ficha.

### El índice del hilo

- El primer nivel se numera `0`, `1`, `2`… en el orden de publicación.
- La respuesta a `10` es `10.0`, `10.1`…; la respuesta a `10.0` es `10.0.0`.
- No hay límite de niveles: el controlador decide hasta dónde se anida.
- `indexcita` guarda el índice del mensaje citado, así se sabe a qué responde sin recorrer el árbol.
- Editar agrega una versión al historial: lo anterior nunca se pierde y siempre se puede recuperar.

### Rutas

| Ruta | Seguridad | Qué hace |
|---|---|---|
| `POST mensajes/publicar` | sesión | publica y calcula el índice siguiente del hilo |
| `PUT mensaje/{tdespacio}/{iref}/{imensaje}/editar` | sesión | agrega una versión (lo anterior no se pierde) |
| `GET mensajes/hilo?tdespacio=&iref=` | sesión | el hilo en árbol: primer nivel y respuestas anidadas |
| CRUD `mensajes` | sesión | completo (quien llama pone el `imensaje`) |
| CRUD `adjuntos` | sesión | fichas de los adjuntos |
| `POST adjuntos/registrar` | sesión | registra un adjunto ya subido al almacén |

### El autor y la fecha (opcionales)

Quien publica puede fijar dos cosas más, para que un mensaje que viene de otro sistema conserve su autoría y su hora:

| Campo | Dónde | Qué es |
|---|---|---|
| `iusuario` | `publicar` | quién escribe (si no, el de la sesión) |
| `fhcre` | `publicar` y `editar` | la fecha de esa versión, ISO (`2026-11-13T10:00:00.000Z`); si no, la de ahora |

El `fhcre` de la **primera** versión es la hora del mensaje; el de las siguientes, la de cada edición. Sirve para
ordenar el hilo por su tiempo real (el índice es el orden de publicación, no necesariamente el cronológico).

### Montar

```ts
const mensajes = createServer(mensajesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [mensajes] });
await router.seed();
```
