---
title: "Skill: historial"
tags: [der, skills]
aliases: [historial]
---

# Skill: historial

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/050-Plugins/sis-historial.md` · capacidad: [[transversales/der/agents/skills/capacidades|capacidades.md]]

Quién hizo cada cosa, desde dónde y qué cambió. Una tabla (`sis_historial`) que por API solo se lee. Los eventos de seguridad de la cuenta siguen en `id_eventos` (`id-identity`).

## Guardar

```ts
const historial = createServer(historialServer, {
  db,
  cfg: { nunca: ["nota_interna"], nuncaPorEntidad: { empresas: ["nit"] } },
  services: { alcance: (sesion) => ({ empresas: empresasDe(sesion) }) },   // null = todas; [] = ninguna
});
await historial.registrar({ accion: "usuarios.editar", actor: { id, nombre, apodo }, empresa, entidad: "usuarios", entidadId, antes, despues }, ctx);
```

- Pasa el registro entero en `antes` y `despues`: el plugin deja solo lo distinto.
- Pasa el `ctx` de la escritura: entra en su transacción y toma la IP, la app y la empresa de la petición.
- El `actor` es la persona que actúa, con el nombre que tiene ahora. `null` solo para tareas automáticas.

## Leer

`GET historial` con el permiso `historial.ver`: `persona`, `empresa`, `app`, `entidad`, `entidadId`, `accion`, `desde`, `hasta`, `limite` (50, máximo 200) y `cursor` (el `siguiente` de la página anterior).

## Trampas

- Sin `services.alcance`, el permiso abre todas las empresas.
- Un campo que se llame `codigo`, `clave` o `token` se calla aunque no sea secreto: su nombre queda en `omitidos`.
