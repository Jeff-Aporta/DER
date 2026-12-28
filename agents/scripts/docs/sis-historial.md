## Qué resuelve

Saber quién hizo cada cosa, desde dónde y qué cambió, en cualquier API y sin guardar secretos.

Los eventos de seguridad de una cuenta (entradas, bloqueos, cambios de contraseña) siguen en [[id-identity]]
(`id_eventos`). Aquí van las acciones de la app: editar un usuario, mover un número, cambiar un precio.

## Cuándo usarlo

- Tienes que responder «quién cambió esto y cómo estaba antes».
- Un plugin usa la capacidad `auditoria` y quieres que lo que registra quede guardado.

## Configuración

`services.alcance` recibe la sesión y el ámbito, y devuelve `{ empresas }`: `null` es todas y una lista es solo esas.
**Sin él, quien tiene el permiso `historial.ver` lee el de todas las empresas**: una app con varias empresas lo declara.

## Permisos y seguridad

- Leer pide el permiso `historial.ver`. No hay ruta para escribir, editar ni borrar.
- El alcance se suma al filtro: pedir otra empresa no lo ensancha.
- Un campo secreto no se guarda ni tapado: queda su nombre en `omitidos`. Son los que delata su nombre (`password`,
  `accessToken`, `clave`…), los de `cfg.nunca` y los de `cfg.nuncaPorEntidad`, a cualquier profundidad y también dentro
  de un texto JSON.

## Rutas

## Ejemplos

## Detalle y reglas

- Los datos de la persona se copian al guardar: cambiarle el nombre no cambia su historial.
- `antes` y `despues` llevan solo los campos distintos. Un alta va entera en `despues`; una baja, en `antes`.
- Con el `ctx` de la escritura, `registrar` entra en su transacción: si se deshace, tampoco queda historial.
- `actor: null` es una tarea automática. Una persona siempre va con su id, también la que entra con apodo.
- La lectura va por cursor (`siguiente`), así que una acción nueva no repite ni salta filas entre páginas.
