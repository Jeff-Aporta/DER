## Qué resuelve

Reacciones con emoji sobre cualquier registro (un mensaje, un producto, una publicación).

Dos plugins hermanos, con el mismo DER: toda entidad puede ser calificada o reaccionar. Son la base de las métricas
de calidad (promedios, reacciones más y menos usadas) y de los "likes" sin inventar un modelo nuevo.

## Cuándo usarlo

- Quieres reacciones con emoji (los «likes») sobre cualquier registro.
- Necesitas medir qué reacciones se usan más y menos.

## Configuración

## Permisos y seguridad

## Rutas

## Ejemplos

## Detalle y reglas

### Entidad `calificaciones` (tabla `com_calificaciones`)

| Columna | Tipo | Qué es |
|---|---|---|
| `tdespacio` | string 60 (pk) | el tipo de contexto |
| `iref` | string 120 (pk) | la entidad calificada |
| `iusuario` | string 120 (pk) | quién calibre |
| `valor` | int | de -10 (lo peor) a 10 (lo mejor); 0 es neutro |

- Con -10 y 10 se cubren el dislike y el like; 0 es "no calificado".
- Quien califica es la sesión: el `iusuario` de la fila es el de la sesión.
- **No hay borrado**: una calificación se cambia (hasta 0, que es neutro) pero nunca se elimina (`DELETE` responde 400).
- Fuera de rango: 400 con el detalle.

### Entidad `reacciones` (tabla `com_reacciones`)

| Columna | Tipo | Qué es |
|---|---|---|
| `tdespacio` | string 60 (pk) | el tipo de contexto |
| `iref` | string 120 (pk) | la entidad |
| `iusuario` | string 120 (pk) | quién reaccionó |
| `reaccion` | string 64 (pk) | el TIPO de reacción (el código del catálogo) |

- El modelo es el de una red social (Facebook/Teams): la reacción es un **tipo del catálogo** de la app (su código y su
  emoji), y la PK incluye el tipo: una persona puede dejar **una o varias** según lo que diga la configuración.
- Quien reacciona es la sesión: el `iusuario` de la fila es el de la sesión.
- **Conmutar**: `POST reacciones/reaccionar` con el mismo tipo lo quita; con otro, lo pone (y si la app admite una sola,
  cambia la que hubiera). `POST reacciones/cambiar` deja exactamente el tipo que se pide.
- A diferencia de la calificación, la reacción se puede retirar (`POST reacciones/quitar`: la de un tipo o todas).
- Sin catálogo (o con `permitirCodigoLibre`), el código es el propio emoji: lo que había antes sigue valiendo.

#### Configuración (por app)

```ts
const reacciones = createServer(reaccionesServer, {
  db,
  cfg: {
    maxPorUsuario: 1, // el defecto: una reacción por persona (Facebook)
    permitirCodigoLibre: true, // si la app no tiene catálogo, vale cualquier código
    catalogo: {
      app1: {
        maxPorUsuario: 3, // esta app admite tres (Teams)
        tipos: [
          { codigo: "like", emoji: "👍", nombre: "Me gusta", orden: 0 },
          { codigo: "celebrar", emoji: "🎉", nombre: "Celebrar", orden: 1 },
        ],
      },
    },
  },
});
```

- `GET reacciones/catalogo?iapp=` → los tipos de la app y cuántas reacciones admite cada persona (el picker del front).
- La app activa sale de `services.contexto`, de la cabecera `X-App` o de la sesión.

#### Conteos y votantes

- `GET reacciones/resumen?tdespacio=&irefs=a,b` → `{ [iref]: { total, porTipo: { like: 3 }, mias: [...] } }`: el total, los
  conteos por tipo y las reacciones de la sesión. Las entidades sin reacciones también vienen.
- `GET reacciones/votantes?tdespacio=&iref=&reaccion=&page=&pageSize=` → quién reaccionó y con qué (no es anónimo).

#### Evento hacia las notificaciones

La reacción avisa al consumidor con `services.alReaccionar(evento)`: `{ tipo, tdespacio, iref, iusuario, reaccion, emoji,
anterior, iapp }`. El consumidor lo cablea a su campana (`com-notificaciones`):

```ts
const reacciones = createServer(reaccionesServer, {
  db,
  cfg: { catalogo: CATALOGO },
  services: { alReaccionar: (e) => notif.notificar({ destinatarios: [dueñoDe(e.tdespacio, e.iref)], titulo: "Reacción", tipo: "reaccion" }) },
});
```

### Rutas

| Ruta | Seguridad | Qué hace |
|---|---|---|
| `POST calificaciones/calificar` | sesión | califica o recalifica la entidad de la sesión |
| CRUD `calificaciones` | sesión | completo (el `iusuario` lo pone la sesión) |
| `POST reacciones/reaccionar` | sesión | conmuta la reacción de la sesión (la misma la quita) |
| `POST reacciones/cambiar` | sesión | la reacción de la sesión es exactamente la que se pide |
| `POST reacciones/quitar` | sesión | retira la reacción de la sesión (la de un tipo o todas) |
| `GET reacciones/resumen` | sesión | el total, los conteos por tipo y las reacciones de la sesión |
| `GET reacciones/votantes` | sesión | quién reaccionó (paginado) |
| `GET reacciones/catalogo` | — | los tipos de la app y cuántas reacciones admite cada persona |
| CRUD `reacciones` | sesión | completo |

### Montar

```ts
const calificaciones = createServer(calificacionesServer, { db, cfg: {} });
const reacciones = createServer(reaccionesServer, { db, cfg: { catalogo: { app1: { tipos: [{ codigo: "like", emoji: "👍" }] } } } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [calificaciones, reacciones] });
await router.seed();
```

La reacción migra sola la tabla que venía del modelo viejo (una reacción por persona): la recrea con la PK nueva (tipo
incluido) y copia las filas.
