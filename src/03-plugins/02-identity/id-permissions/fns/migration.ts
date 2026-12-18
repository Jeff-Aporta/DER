/**
 * fns/migration.ts (plugin `permisos`) — las MIGRACIONES del plugin de permisos viejo (`permissions`, `permisos_*`):
 * sus roles, sus acciones y sus asignaciones se copian al esquema nuevo (roles, matriz de acciones y asignaciones) y
 * sus tablas se borran. El mapa lo declara el plugin (sus entidades): el núcleo no conoce las tablas de nadie, sólo
 * ejecuta lo que el plugin le dice.
 *
 * La copia es idempotente: si la tabla vieja no existe, no hace nada; si existe, copia sus filas al esquema nuevo
 * y la borra. La tabla nueva NUNCA se pisa.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
 */
import type { DataMigration } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Las migraciones de datos de la entidad `roles` (los roles de antes). */
export const MIGRACION_ROLES: readonly DataMigration[] = [
  {
    de: "permisos_roles",
    a: "id_roles",
    copiar: (f) => ({
      irol: f["irol"],
      iempresa: null,
      grupo: f["igrupo"] ?? null,
      clave: f["irol"],
      nombre: f["nombre"],
      descripcion: null,
      etiqueta: null,
      nivel: 0,
      sistema: false,
      bactivo: f["bactivo"] !== false,
      fhcre: null,
    }),
  },
];

/** Las migraciones de datos de la entidad `matriz` (las acciones por rol de antes). */
export const MIGRACION_MATRIZ: readonly DataMigration[] = [
  {
    de: "permisos_acciones",
    a: "id_matriz",
    copiar: (f) => ({
      irol: f["irol"],
      clave: f["iaccion"],
      permitido: f["valor"] !== false,
    }),
  },
];

/** Las migraciones de datos de la entidad `asignaciones` (los roles por usuario de antes). */
export const MIGRACION_ASSIGNMENTS: readonly DataMigration[] = [
  {
    de: "permisos_rolesusuario",
    a: "id_asignaciones",
    copiar: (f) => ({
      iusuario: f["iusuario"],
      iempresa: "*",
      irol: f["irol"],
      fhcre: null,
      fhasigno: null,
      finicial: f["finicial"] ?? null,
      ffinal: f["ffinal"] ?? null,
      bprincipal: f["bprincipal"] === true,
    }),
  },
]
/** @deprecated Renombrado a `MIGRACION_ASSIGNMENTS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MIGRACION_ASIGNACIONES = MIGRACION_ASSIGNMENTS;
;
