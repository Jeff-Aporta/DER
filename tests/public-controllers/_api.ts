/**
 * API de prueba de public-controllers: un plugin con una entidad publicada (con columna oculta, un hook y un path con ops),
 * otra entidad que el servidor no publica, una ruta irregular, las entidades del consumidor y el plugin del endpoint.
 */
import { z } from "zod";
import { administrable, autoincrement, exposed, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ClientPlugin, ColumnDef, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { defineEntity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import type { ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { publicControllersServer } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/server.ts";

/** El Zod del path de saludo: lleva una regla de negocio que NO debe aparecer en lo que se sirve. */
const ZSaludo = z.object({ nombre: z.string().min(2) }).refine(
  (v) => !v.nombre.includes("x"),
  "REGLA-DE-NEGOCIO-NO-SALE",
);

/** La SALIDA del path de saludo (lo que el servidor devuelve): el JSON Schema que sale en el manifiesto. */
const ZSaludoSalida = z.object({ ok: z.boolean(), saludado: z.boolean() });

/** La salida de una subida de archivo. */
export const ZSubida = z.object({ id: z.string(), nombre: z.string() });

/** La salida de un evento en vivo (lo que llega en cada mensaje). */
export const ZEvento = z.object({ texto: z.string() });

/** La entrada y la salida de la ruta extra del consumidor. */
export const ZExtra = z.object({ dato: z.string() });
export const ZExtraSalida = z.object({ eco: z.string() });

/** Auxiliar del módulo del plugin: lo que una op NO puede usar si quiere emitirse como código. */
function auxiliarMayusculas(s: string): string { return s.toUpperCase(); }

/** Las columnas de la entidad de prueba (la que tiene la columna oculta `secreto`). */
export const COLUMNAS: Record<string, ColumnDef> = {
  id: { type: "int", pk, autoincrement },
  nombre: { type: "string", length: 60, nullable: false },
  iapp: { type: "string", length: 40 },
  secreto: { type: "string", length: 60 },
};

/** Las marcas que NUNCA deben aparecer en el manifiesto ni en los módulos (lo que el servidor no publica). */
export const MARCAS_SENSIBLES = [
  "secreto",
  "REGLA-DE-NEGOCIO-NO-SALE",
  "ESTE-HOOK-NO-SALE",
  "NO-SALE-EL-SECRETO",
  "NO-SALE-LA-PUERTA",
  "NO-SALE-EL-SEED",
];

/** El nombre del auxiliar del plugin: no debe aparecer en ningún módulo (en el manifiesto sólo se dice qué le faltó a una op). */
export const MARCA_AUXILIAR = "auxiliarMayusculas";

/** El JSON transversal del plugin de prueba (con el sufijo para no chocar con otras pruebas en el registro global). */
export function pluginDemo(sufijo = "", columnas: Record<string, ColumnDef> = COLUMNAS): PluginDef {
  const nombre = `pc${sufijo}`;
  return {
    name: "prueba",
    entities: {
      cosas: {
        name: `${nombre}.cosa`,
        singular: `${nombre}_cosa`,
        plural: `${nombre}_cosas`,
        exposed,
        administrable,
        security: false,
        schema: { columns: columnas },
        hooks: {
          prePost(u) { return u.nombre === "prohibido" ? "ESTE-HOOK-NO-SALE" : null; },
        },
        paths: {
          saludar: {
            method: "POST",
            path: "saludar",
            prefix: "plural",
            security: "public",
            zod: ZSaludo,
            salida: ZSaludoSalida,
            returns: "json",
            action: {
              fn: function saludar(this: ClientPlugin, nombre: string): Promise<unknown> {
                return this.call("saludar", { nombre });
              },
            },
            variant: {
              saludarGritando(this: ClientPlugin, nombre: string): Promise<unknown> {
                return this.call("saludar", { nombre: auxiliarMayusculas(nombre) });
              },
            },
          },
        },
      },
      ocultas: {
        name: `${nombre}.oculta`,
        singular: `${nombre}_oculta`,
        plural: `${nombre}_ocultas`,
        exposed: false,
        administrable: false,
        security: false,
        schema: { columns: { id: { type: "int", pk } } },
      },
    },
    irregularPaths: {
      salud: { method: "GET", path: `${nombre}/salud`, security: "public", returns: "json" },
    },
  };
}

/** El API de prueba: el plugin `prueba`, una entidad del consumidor y el plugin de public-controllers, sobre SQLite en memoria. */
export async function montar(
  columnas: Record<string, ColumnDef> = COLUMNAS,
  sufijo = "",
  cors = false,
  publicoOpts: { cfg?: Record<string, unknown>; services?: Record<string, unknown> } = {},
): Promise<{ router: Router; cerrar: () => Promise<void> }> {
  registry.secure(null);
  const db = sqliteDatabase();
  const def = Obj.insert(pluginDemo(sufijo, columnas), {
    entities: {
      cosas: {
        hidden: ["secreto"],
        paths: {
          saludar: {
            handler() { return { ok: true, saludado: true }; },
          },
        },
      },
    },
    irregularPaths: {
      salud: {
        handler() { return { ok: true }; },
      },
    },
    security: {
      extract() { return { id: "NO-SALE-LA-PUERTA" }; },
    },
    seed() {
      /* NO-SALE-EL-SEED */
    },
  }) as ServerPluginDef;
  const prueba = createServer(def, {
    db,
    cfg: { token: "env:MI_SECRETO" },
    env: { MI_SECRETO: "NO-SALE-EL-SECRETO" },
  });
  const publico = createServer(publicControllersServer, {
    db,
    cfg: publicoOpts.cfg ?? {},
    ...(publicoOpts.services ? { services: publicoOpts.services } : {}),
  });
  const plural = `pc${sufijo}_propias`;
  const propia = registry.has(plural) ? registry.entity(plural) : defineEntity({
    schema: { columns: { id: { type: "int", pk, autoincrement }, titulo: { type: "string", length: 80 } } },
    singular: `pc${sufijo}_propia`,
    plural,
    name: `dominio${sufijo}.propia`,
    security: false,
  });
  const router = createRouter([new ServerController(propia, { db })], {
    basePath: "/api",
    ...(cors ? { cors: true } : {}),
    plugins: [prueba, publico],
  });
  await router.seed();
  const cerrar = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cerrar };
}

/**
 * El API de prueba de las OPS: el plugin de prueba (con su CRUD y su ruta irregular) y las rutas extra del CONSUMIDOR
 * (una subida, una ruta extra y un evento en vivo). Cada ruta declara su entrada y su salida.
 */
export async function montarOps(sufijo = "ops"): Promise<{ router: Router; cerrar: () => Promise<void> }> {
  registry.secure(null);
  const db = sqliteDatabase();
  const def = Obj.insert(pluginDemo(sufijo), {
    entities: {
      cosas: {
        hidden: ["secreto"],
        paths: {
          saludar: {
            handler() { return { ok: true, saludado: true }; },
          },
        },
      },
    },
    irregularPaths: {
      salud: {
        handler() { return { ok: true }; },
      },
    },
  }) as ServerPluginDef;
  const prueba = createServer(def, { db, cfg: {}, env: {} });
  const publico = createServer(publicControllersServer, { db, cfg: {} });
  const plural = `pc${sufijo}_propias`;
  const propia = registry.has(plural) ? registry.entity(plural) : defineEntity({
    schema: { columns: { id: { type: "int", pk, autoincrement }, titulo: { type: "string", length: 80 } } },
    singular: `pc${sufijo}_propia`,
    plural,
    name: `dominio${sufijo}.propia`,
    security: false,
  });
  const router = createRouter([new ServerController(propia, { db })], {
    basePath: "/api",
    plugins: [prueba, publico],
    routes: [
      {
        method: "POST",
        path: "ops/subir",
        id: "subir",
        security: "public",
        clase: "archivo",
        salida: ZSubida,
        async handler(input) {
          const form = await input.request.formData();
          const archivo = form.get("archivo");
          return { id: "1", nombre: archivo instanceof File ? archivo.name : "archivo" };
        },
      },
      {
        method: "POST",
        path: "ops/extra",
        id: "extra",
        security: "public",
        zod: ZExtra,
        salida: ZExtraSalida,
        handler(input) {
          const cuerpo = input.body as { dato?: string } | undefined;
          return { eco: cuerpo?.dato ?? "" };
        },
      },
      {
        method: "GET",
        path: "ops/vivo",
        id: "vivo",
        security: "public",
        salida: ZEvento,
        sse(_input, send) { send(JSON.stringify({ texto: "hola" })); },
      },
    ],
  });
  await router.seed();
  const cerrar = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cerrar };
}

/** Lo que el endpoint responde en una ruta (el texto y la respuesta). */
export function pedir(
  router: Router,
  ruta: string,
  cabeceras: Record<string, string> = {},
): Promise<Response> {
  return router.fetch(new Request(`http://t/api/${ruta}`, { headers: cabeceras }));
}
