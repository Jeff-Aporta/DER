---
title: "Skill: motor de navegador (los datos en el frente)"
tags: [der, skills]
aliases: [navegador]
---

# Skill: motor de navegador (los datos en el frente)

[[transversales/der/agents/skills/README|← temario]] · referencia: `agents/specs/foundation/25-navegador.md`

El motor de datos del **navegador**: las mismas entidades y schemas que el servidor, pero guardados en el frente
(IndexedDB, con `localStorage` como respaldo). Un frente puede trabajar con datos sin API.

## El bundle (ESM) y su URL por CDN

El bundle se versiona en git (como el `core.js` de `public-controllers`) y lo construye `deno task navegador:bundle`:

- **URL base**: `https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<sha>/src/02-controllers/navegador/navegador.js`
  (con `<sha>` = el commit de DER; nunca `@main` en producción).
- **SHA del bundle**: el sha256 del fichero (lo dice la cabecera `/* der=<sha> motor=navegador */` y la salida del build).
- El bundle NO tiene dependencias (el IndexedDB es el nativo): son ~15 kB.
- Los **tipos** para Deno salen del fuente: `@Jeff-Aporta/DER/src/02-controllers/navegador/index.ts`.

```html
<script type="module">
  import { crearMotorNavegador } from "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<sha>/src/02-controllers/navegador/navegador.js";
</script>
```

## Uso mínimo

```ts
import { crearMotorNavegador } from "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<sha>/src/02-controllers/navegador/navegador.js";

// la entidad: el MISMO schema que usa el servidor (aquí, en JSON plano)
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
  base: "admin-eats",                       // el namespace de la app (dos apps no se pisan)
  entidades: [pedidos],
  caducidad: { tablas: { pedidos: 15 * 60 * 1000 } },   // 15 minutos
});
await motor.abrir();

const pedido = await motor.insertar("pedidos", { cliente: "Ana", total: 10 });
pedido.numero;                       // "P-0001" (base 36 con el patrón)

const lista = await motor.consultar("pedidos", {
  where: { cliente: { contains: "An" } },
  orderBy: ["-total"],
  page: 1,
  pageSize: 20,
});

await motor.purgar();                 // quita lo caducado
```

## Qué hace

| Método | Qué |
|---|---|
| `abrir()` | abre el almacén, migra el schema si cambió y purga lo caducado |
| `insertar(plural, fila)` | alta (completa las secuencias que no vienen y los valores por defecto) |
| `insertarVarios(plural, filas)` | altas (cada una atómica) |
| `obtener(plural, pk)` | la fila por sus pks (o `null` si no está o caducó) |
| `actualizar(plural, pk, cambios)` | el cambio (la pk no cambia) |
| `eliminar(plural, pk)` | la baja (dice si estaba) |
| `limpiar(plural)` | vacía la tabla (sus filas y su caducidad) y dice cuántas quitó |
| `listar(plural)` | la lista con las columnas que marcan `listar` (como el `list()` del server) |
| `consultar(plural, spec)` | la consulta de DER: `where`, `select`, `orderBy`, `page`, `pageSize` |
| `purgar()` | borra lo caducado y dice cuántos quitó |
| `contadores()` | los contadores de las secuencias (para inspección) |

## Secuencias (el MISMO formato que el servidor)

- La secuencia de una columna se rellena al insertar si el valor no viene (un valor explícito manda).
- Una pk marcada `b36` recibe el MISMO id que el servidor: el número de la secuencia en base 36, en texto y en minúsculas
  (`"1"`, `"2"`, … `"9"`, `"a"`).
- Misma base (2..36, 10 por defecto), mismo `pattern` (`"FAC-{n:5}"` → `FAC-00001`), mismo `mayus`, mismo `start`
  e `increment`, y el mismo `scope` (consecutivo por grupo).
- El **contador es persistente**: vive en el almacén, así que sobrevive a una recarga y no se repite un consecutivo
  aunque su fila se purgue (esto es lo que el servidor no puede hacer: su contador es el máximo de la tabla).

## Caducidad, base y migración

- **Caducidad**: por tabla (`caducidad: { tablas: { pedidos: 900000 } }`) o por fila (`porFila: (tabla, fila) => ...`,
  que manda sobre la de la tabla). Una fila caducada no sale en las lecturas; `purgar()` la borra.
- **Base**: el `base` es el namespace: `der-<base>` en IndexedDB y `der:<base>:estado` en `localStorage`.
- **Migración**: si cambia el schema (una columna, su tipo o sus banderas) o la `version`, al abrir las filas viejas
  ganan las columnas nuevas (a `null`) y conservan las suyas.

## Lo que NO hace

- No resuelve relaciones (`include`): no hay `EXISTS` ni POJOs relacionados.
- No aplica los `pre*` de la entidad ni las puertas de seguridad: es el dato del frente, no el del servidor.
- No habla con la API: si el frente necesita el servidor, usa el client (`src/02-controllers/client/index.ts`).

Ver [[transversales/der/agents/skills/objetos|objetos.md]] (schemas y secuencias) y
[[transversales/der/agents/skills/servidor|servidor.md]] (el motor del servidor, con el que comparte el formato).
