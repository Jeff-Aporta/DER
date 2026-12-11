---
title: Motor de navegador (los datos en el frente)
Estado: vigente
Autor: 
tags: [controllers, navegador, indexeddb]
aliases: [Motor-navegador, motor-navegador]
---

# Motor de navegador (los datos en el frente)

El motor de datos del **navegador**: las mismas entidades y schemas que el servidor, pero guardados en el frente
(IndexedDB, con `localStorage` como respaldo). Un frente puede trabajar con datos sin API.

 Vive en `src/02-controllers/navegador/` y su bundle ESM se sirve por CDN (como el `core.js` de `public-controllers`).

## El bundle y su URL

- **URL**: `https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<sha>/src/02-controllers/navegador/navegador.js`
- **Construcción**: `deno task navegador:bundle` (el sha256 del bundle lo dice la cabecera del fichero).
- Sin dependencias: el IndexedDB es el nativo (~15 kB).

```html
<script type="module">
  import { crearMotorNavegador } from "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<sha>/src/02-controllers/navegador/navegador.js";
</script>
```

## Uso mínimo

```ts
const pedidos = {
  plural: "pedidos",
  singular: "pedido",
  schema: {
    columns: {
      numero: { type: "string", pk: true, sequence: { base: 36, pattern: "P-{n:4}" } },
      cliente: { type: "string", nonNullable: true },
      total: { type: "decimal" },
    },
  },
};

const motor = crearMotorNavegador({
  base: "admin-eats",
  entidades: [pedidos],
  caducidad: { tablas: { pedidos: 15 * 60 * 1000 } },
});
await motor.abrir();

const pedido = await motor.insertar("pedidos", { cliente: "Ana", total: 10 });
pedido.numero;                                   // "P-0001" (base 36 con el patrón)

await motor.consultar("pedidos", { where: { total: { gte: 10 } }, orderBy: ["-total"], page: 1, pageSize: 20 });
await motor.purgar();                             // quita lo caducado
```

## Qué resuelve

| Pieza | Qué |
|---|---|
| **CRUD** | `insertar`, `insertarVarios`, `obtener`, `actualizar`, `eliminar`, `limpiar`, `listar` (por plural, con los pks) |
| **Consultas** | `consultar` con `where` (los operadores de `query.ts`), `select`, `orderBy`, `page` y `pageSize` |
| **Secuencias** | el MISMO formato que el servidor (base 2..36, `pattern`, `mayus`, `start`, `increment`, `scope`), con el contador persistente por secuencia y por ámbito (una pk `b36` recibe el mismo id que el servidor) |
| **Caducidad** | por tabla o por fila, con purga (`purgar`) |
| **Aislamiento** | el `base` es el namespace de cada app (`der-<base>`) |
| **Migración** | si cambia el schema o la versión, las filas ganan las columnas nuevas y conservan las suyas |
| **Respaldo** | sin IndexedDB, el motor funciona con `localStorage` (una escritura atómica por operación) |

## Lo que NO hace

- No resuelve relaciones (`include`): no hay `EXISTS` ni POJOs relacionados.
- No aplica los `pre*` de la entidad ni las puertas de seguridad: es el dato del frente, no el del servidor.
- No habla con la API: para eso está el client (`src/02-controllers/client/index.ts`).

## Detalle

- Spec: [[transversales/der/agents/specs/foundation/25-navegador|25-navegador.md]].
- Skill: [[transversales/der/agents/skills/navegador|navegador.md]].
- El formato de la secuencia tiene UNA sola implementación: `src/00-common/secuencias.ts` (la usan el servidor y el
  navegador).
