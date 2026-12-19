## Qué resuelve

Vigila una tabla y, cada cierto tiempo, agrupa lo nuevo y lanza una acción con ello (por ejemplo, pasarle a un agente los errores de la última tanda).

## Cuándo usarlo

- Quieres vigilar una tabla y, cada cierto tiempo, agrupar lo nuevo y lanzar una acción con ello.
- Un agente debe recibir por tandas lo que pasó (por ejemplo, los errores nuevos).

## Configuración

## Permisos y seguridad

## Rutas

## Ejemplos

### Ejemplo de consumo: errores → tanda de 15 min → lanzar-agente → al resolver borra el error

```ts
const disparadores = createServer(disparadoresServer, {
  db,
  cfg: {
    disparadores: [
      {
        nombre: "errores-al-agente",
        entidad: "errores",
        filtro: { estado: "abierto" },
        ventanaMin: 15,
        accion: {
          tipo: "lanzar-agente",
          instrucciones: "Atiende los errores de la tanda y borra los que resuelvas.",
          modelo: "el-modelo-del-consumidor",
          comando: "el-comando-del-consumidor",
          cwd: "D:/trabajo/api",
          tiempoMaximoMs: 600000,
        },
        alResolver: async (lote) => { await borrarErroresResueltos(lote.registros); },
      },
    ],
  },
  services: { agente: miAdaptador },
});
```

| Pieza | Qué decide el consumidor |
|---|---|
| La entidad y el filtro | qué se mira (`errores`, sólo los `abiertos`) |
| La ventana | cada cuánto se agrupa (15 min) |
| La acción | la tool «lanzar-agente» (o una función sua) con sus instrucciones, su modelo, su comando y su tiempo máximo |
| El gancho `alResolver` | qué se hace al terminar (aquí: borrar el error atendido) |
| El adaptador (`services.agente`) | quién lanza el agente: DER no lanza nada |

El plugin `errores` no depende de este: lo mira como cualquier otra entidad.

## Detalle y reglas

### La atención de reportes del admin de la API (la receta)

Ésta es **la** forma de atender los reportes de una API: no hay umbrales, ni lotes propios, ni pila de medianoche, ni
temporizadores del consumidor. La ventana y el cursor son de aquí, y el chequeo preventivo (el sistema de salud de ISWC)
entra por la misma puerta (`POST errores/reportar`).

| Pieza | Quién la pone | Para qué |
|---|---|---|
| La entidad y el filtro | la app | qué se mira (los `errores` `abiertos`) |
| La ventana (`ventanaMin`) | la app | cada cuánto se agrupa (15 min por defecto) |
| El cursor | el plugin | qué es «lo nuevo» (sólo lo que llega después) |
| La acción `lanzar-agente` | la app | las instrucciones, el modelo, el comando y el tiempo máximo |
| El adaptador (`services.agente`) | la app | quién lanza el agente (DER no lanza nada) |
| El gancho `alResolver` | la app | qué se hace al terminar (borrar lo atendido) |

**Los ids en base 36** (la pk de los errores) se comparan por su **número**, no por su texto: el texto base 36 no ordena
(«10» va después de «9»). Quien consume la tanda usa el id tal cual (texto).

**Quien atiende toma los errores uno a uno** (`POST error/{id}/tomar`, atómico): el lote lo agrupa la ventana, no el
consumidor.
