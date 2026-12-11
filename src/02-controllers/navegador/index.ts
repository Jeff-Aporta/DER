/**
 * MOTOR DE NAVEGADOR: el motor de datos del navegador (IndexedDB, con `localStorage` como respaldo) que usa las
 * MISMAS entidades y schemas que el servidor.
 *
 * - CRUD por entidad (`insertar`, `obtener`, `actualizar`, `eliminar`, `limpiar`, `listar`) y consultas (filtros, selección,
 *   orden y paginación: lo de `query.ts`).
 * - Secuencias con el MISMO formato que el servidor (base 2..36, `pattern`, `mayus`, `start`, `increment` y `scope`),
 *   con el contador persistente por secuencia y por ámbito.
 * - Caducidad opcional por tabla o por fila, con purga.
 * - Aislamiento por nombre de base (el namespace de cada app) y migración cuando cambia el schema (por versión).
 *
 * ```ts
 * import { crearMotorNavegador } from "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<sha>/src/02-controllers/navegador/navegador.js";
 *
 * const motor = crearMotorNavegador({ base: "admin-eats", entidades: [PedidosEntity] });
 * await motor.abrir();
 * const pedido = await motor.insertar("pedidos", { cliente: "Ana" });   // numero: "P-0001"
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/navegador.md
 */
export * from "@Jeff-Aporta/DER/src/02-controllers/navegador/schemas.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/navegador/almacen.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/navegador/almacen-indexeddb.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/navegador/consulta.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/navegador/secuencias.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/navegador/motor.ts";
