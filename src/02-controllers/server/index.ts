/**
 * Core de servidor (agnóstico de motor): ServerController, Database, Router, plugins JSON (`createServer`), SSE.
 * Dependencias: `kysely` + `zod`. Importa una dimensión (`server/sqlite.ts`, `pg.ts`, `pglite.ts`, `mysql.ts`, `mssql.ts`)
 * para obtener la fábrica de conexión; cada una reexporta todo este módulo.
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/servidor.md
 */
export * from "@Jeff-Aporta/DER/src/02-controllers/index.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/server/engines.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/server/database.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/server/router.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/server/routes.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/server/doc.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/server/migraciones.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/server/capacidades.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/server/vivo.ts";
export * from "@Jeff-Aporta/DER/src/02-controllers/contratos/server.ts";
export { type Kysely, sql } from "kysely";
