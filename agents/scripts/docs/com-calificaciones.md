## Qué resuelve

Calificar cualquier registro (un tiquete, un producto, una respuesta) con un número de -10 a 10.

## Cuándo usarlo

- Quieres puntuar un registro (un tiquete, un producto, una respuesta) con un número de -10 a 10.
- Necesitas promedios de calidad sin inventar un modelo nuevo.

## Configuración

## Permisos y seguridad

## Rutas

## Ejemplos

## Detalle y reglas

### Cómo funciona

- Cada usuario tiene **una** calificación por registro: si vuelve a calificar, cambia su valor (0 es neutro). No se borra.
- El registro calificado se identifica por su espacio (`tdespacio`, por ejemplo `tks`) y su id (`iref`), así que cualquier tabla, presente o futura, puede recibir calificaciones sin migrar nada.

```ts
await calificaciones.calificar({ tdespacio: "tks", iref: "42", valor: 8 });
```

Comparte el modelo con [[com-reacciones|las reacciones]]; juntos son la base de las métricas de calidad.
