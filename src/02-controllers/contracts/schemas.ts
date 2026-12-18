/**
 * Tipos y Zod del plugin de CONTRATOS: el contrato homogéneo que el servidor publica (`GET contratos`) y que cualquier
 * front descarga y valida (con el mismo JSON Schema que el servidor sirve).
 *
 * El contrato describe lo que el servidor REALMENTE publica: las entidades montadas (con sus pks, su `iapp`, su esquema
 * y sus rutas) y las rutas irregulares. Nada de lo que el servidor no expone, nada de campos ocultos.
 *
 * La convención REST es la de DER (la que generan sus controllers): con `plural` y `singular` de la entidad,
 * `GET {plural}` (lista), `GET {plural}?q=` (consulta con filtros y página), `GET {singular}/{pk}` (detalle),
 * `POST {singular}` (alta), `PUT {singular}/{pk}` (cambio) y `DELETE {singular}/{pk}` (baja).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/contratos.md
 */
import type { SchemaJson } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { z } from "zod";

/** Un JSON Schema (draft 2020-12) como el que produce `z.toJSONSchema` (zod 4). */
export type JsonSchema = SchemaJson;

/** El JSON Schema que acepta `z.fromJSONSchema` (el tipo de Zod). */
export type JsonSchemaZod = Parameters<typeof z.fromJSONSchema>[0];

/** Las cinco rutas REST que el servidor publica de una entidad (las que genera su controller: ninguna inventada). */
export type RoutesEntity = { list: string; get: string; post: string; put: string; delete: string };
/** @deprecated Renombrado a `RoutesEntity` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type RutasEntidad = RoutesEntity;


/** Qué rutas de la entidad son públicas (no piden sesión). */
export type PublicEntity = { list: boolean; get: boolean };
/** @deprecated Renombrado a `PublicEntity` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PublicaEntidad = PublicEntity;


/** Una entidad del contrato: cómo se llama, sus pks, si es de app (`iapp`), su esquema y sus rutas. */
export type ContractEntity = { nombre: string; singular: string; plural: string; pk: string[]; iapp: boolean; publica: PublicEntity; esquema: JsonSchema; rutas: RoutesEntity };
/** @deprecated Renombrado a `ContractEntity` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContratoEntidad = ContractEntity;


/** Una ruta irregular (la que no es el CRUD de una entidad): su método, su camino y si es pública. */
export type ContractRouteExtra = { metodo: string; path: string; publica: boolean; entrada?: JsonSchema; salida?: JsonSchema};
/** @deprecated Renombrado a `ContractRouteExtra` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContratoRutaExtra = ContractRouteExtra;


/** El contrato completo que sirve `GET contratos`. */
export type Contracts = { version: string; generado: string; entidades: ContractEntity[]; rutasExtra: ContractRouteExtra[] };
/** @deprecated Renombrado a `Contracts` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Contratos = Contracts;


/** Opciones de la lista: `q` (texto), `pagina`, `tamano`, `orden` y `filtros` por campo (viajan en el `q` de DER). */
export type ListOptions = { q?: string; pagina?: number; tamano?: number; orden?: string | string[]; filtros?: Record<string, unknown> | undefined; incluir?: Record<string, unknown> | undefined; campos?: string[]};

/** Opciones de `llamar`: el método (si el contrato no lo dice), los parámetros de la ruta y el cuerpo. */
export type CallOptions = { metodo?: string; params?: Record<string, string> | undefined };

/** Almacén tipo `localStorage` donde el cliente cachea el contrato (con su versión). */
export type StorageContracts = { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };
/** @deprecated Renombrado a `StorageContracts` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AlmacenContratos = StorageContracts;


/** Opciones del cliente de contratos: dónde está el API, de qué app se trata, qué plugins se piden y cómo se pide. */
export type ContractsClientOptions = { servidor: string; iapp?: string; fetch?: typeof fetch; plugins?: string[]; almacen?: StorageContracts};

/** El cliente: descarga el contrato, valida lo que llega y hace el CRUD genérico de cualquier entidad. */
export type ClientContracts = { contratos(): Promise<Contracts>; recargar(): Promise<Contracts>; entidad(nombre: string): Promise<ContractEntity>; listar(nombre: string, opciones?: ListOptions): Promise<unknown[]>; ver(nombre: string, id: string | string[]): Promise<unknown>; crear(nombre: string, cuerpo: unknown): Promise<unknown>; editar(nombre: string, id: string | string[], cuerpo: unknown): Promise<unknown>; borrar(nombre: string, id: string | string[]): Promise<unknown>; llamar(route: string, cuerpo?: unknown, opciones?: CallOptions): Promise<unknown> };
/** @deprecated Renombrado a `ClientContracts` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ClienteContratos = ClientContracts;


/** Zod de un JSON Schema (lo que sirve el servidor: libre, con `type`, `properties` y `required`). */
export const ZJsonSchema = z.looseObject({ type: z.string().optional(), properties: z.record(z.string(), z.any()).optional(), required: z.array(z.string()).optional() });

/** Zod de las cinco rutas de una entidad. */
export const ZRoutesEntity = z.object({ list: z.string(), get: z.string(), post: z.string(), put: z.string(), delete: z.string() })
/** @deprecated Renombrado a `ZRoutesEntity` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZRutasEntidad = ZRoutesEntity;
;

/** Zod de la publicación de una entidad. */
export const ZPublicEntity = z.object({ list: z.boolean(), get: z.boolean() })
/** @deprecated Renombrado a `ZPublicEntity` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZPublicaEntidad = ZPublicEntity;
;

/** Zod de una entidad del contrato. */
export const ZContractEntity = z.object({ nombre: z.string(), singular: z.string(), plural: z.string(), pk: z.array(z.string()), iapp: z.boolean(), publica: ZPublicEntity, esquema: ZJsonSchema, rutas: ZRoutesEntity })
/** @deprecated Renombrado a `ZContractEntity` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZContratoEntidad = ZContractEntity;
;

/** Zod de una ruta irregular. */
export const ZContractRouteExtra = z.looseObject({ metodo: z.string(), path: z.string(), publica: z.boolean(), entrada: ZJsonSchema.optional(), salida: ZJsonSchema.optional() })
/** @deprecated Renombrado a `ZContractRouteExtra` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZContratoRutaExtra = ZContractRouteExtra;
;

/** Zod del contrato completo (lo que el cliente valida al descargarlo). */
export const ZContracts = z.object({ version: z.string(), generado: z.string(), entidades: z.array(ZContractEntity), rutasExtra: z.array(ZContractRouteExtra) })
/** @deprecated Renombrado a `ZContracts` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZContratos = ZContracts;
;
