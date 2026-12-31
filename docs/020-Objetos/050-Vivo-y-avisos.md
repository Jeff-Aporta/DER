---
title: Vivo: los avisos en vivo de una entidad
Estado: vigente
Autor: 
tags: [objetos, vivo, avisos, socket, tiempo-real]
aliases: [Vivo-y-avisos, vivo, vivo-y-avisos]
---

# `vivo`: los avisos en vivo de una entidad

Una entidad avisa de sus cambios **declarándolo en su JSON**: no hay código que suscriba, no hay polling y no hay sondeos.
El servidor publica el aviso cuando la escritura ya quedó guardada, y el canal (el socket) lo reparte **solo a quien puede ver lo que avisa**.

Una entidad **sin `vivo` no cambia en nada**: ni avisa, ni lee, ni publica. Es el comportamiento por defecto.

## La declaración

```ts
export const ProductoEntity = defineEntity({
  pojo: Producto,
  singular: "producto",
  plural: "productos",
  vivo: {
    lee: ["get", "list"],                                  // acciones de lectura que el socket puede pedir
    avisa: {
      post: { lleva: ["precio", "stock"] },                 // al crear: el aviso lleva estos campos
      put: { lleva: ["precio"], si: ["precio"] },           // al cambiar: solo avisa si cambió `precio`
      delete: {},
    },
    ve: "get",                                             // para RECIBIR el aviso hay que poder hacer esta acción
    sala: ["empresa"],                                     // a quién le interesa (su empresa, el registro...)
    notifica: [{ cuando: "post", tipo: "producto_nuevo", ve: "get" }],  // además se guarda una notificación
  },
});
```

- `lee`: las acciones de lectura que el socket puede pedir por la entidad (`get`, `list`, `query` o un endpoint propio).
- `avisa`: qué acción avisa (`post`, `put`, `delete` o un endpoint propio) y, para cada una, los campos que viajan (`lleva`) y los que, **si cambian**, disparan el aviso (`si`).
- `ve`: la acción que hay que poder hacer para **recibir** el aviso (por defecto, `get`).
- `sala`: a quién le interesa el aviso (su empresa, quien mira ese registro, un campo).
- `notifica`: además de avisar, se guarda una notificación (el tipo, la acción que lo protege y la empresa).

## Los errores salen al arrancar, no en producción

La forma se comprueba con el molde Zod (`ZVivo`) y **el sentido** al montar el controller y el router:

- una acción que no existe (`vivo.lee: ["borrar"]`, `vivo.avisa: {"borrar": {}}`),
- un `lleva` o un `si` con un campo que no existe en la entidad,
- un aviso **sin permiso**: si la acción que lo protege (`ve`) es pública, el aviso llegaría a todos → **error al arrancar**.

El mensaje dice la entidad, el dato y lo que sobra.

## Qué sale en el aviso

```ts
type AvisoVivo = {
  entidad: string;                    // el plural de la entidad
  accion: string;                     // la que avisa ("post", "put", "delete"...)
  id?: string;                        // una escritura: el registro que cambió
  ids?: string[];                     // un lote: los registros, en UN solo aviso
  lleva?: Record<string, unknown> | Record<string, unknown>[];  // lo que declara `lleva`
  ve: string;                         // la acción que hay que poder hacer para recibirlo
  sala?: string[];                    // a quién le interesa
};
```

- El aviso sale **después** de que la escritura quedó guardada.
- En un lote hay **un aviso**, con los ids de todos los registros.
- Con `si`, solo avisan las filas en las que **cambió** alguno de esos campos (comparando la fila de antes con la de después).
- El `si` **no cuesta una lectura de más**: la fila de antes es la que la escritura ya había leído.
- El filtro de filas de la entidad (el mismo `preGet` que corre por HTTP) **también filtra el aviso**: lo que no se ve, no se avisa.
- **Dentro de una transacción**: si se deshace, no avisa. El aviso espera a que la transacción se confirme.

## Si avisar falla, la escritura queda

Quien reparte los avisos es el canal (el socket). Si a un suscriptor le falla al avisar, se registra el error y se sigue: **la escritura no se deshace por avisar mal**.

## La documentación de la entidad enseña qué avisa y a quién

El contrato que sirve el server (`/doc`) incluye la sección **«Vivo (el canal en vivo)»** de cada entidad que declara `vivo`: qué lee, qué avisa, qué lleva, quién puede recibirlo y a quién le interesa.

## Dónde está

- El molde y los tipos: `src/00-common/schemas.ts` (`ZVivo`, `ZVivoAccion`, `ZVivoNotifica`, `AvisoVivo`, `PublicadorAviso`).
- La lógica del canal: `src/02-controllers/server/vivo.ts` (`validarVivo`, `validarVivoPermiso`, `buildNotice`, `subscribeNotices`, `publishNotices`).
- El aviso en el controller: `src/02-controllers/server/controller.ts` (`#notify`).
- La transacción y el volcado: `src/02-controllers/server/database.ts` (`KyselyConAvisos`).
