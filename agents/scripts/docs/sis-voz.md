## Qué resuelve

La voz con la que habla cada app: qué motor, qué voz y con qué tono convierte el texto en audio.

## Cuándo usarlo

- Cada app debe tener su voz: qué motor, qué voz y con qué tono se convierte el texto en audio.

## Configuración

## Permisos y seguridad

## Rutas

## Ejemplos

## Detalle y reglas

### Por que es un transversal

La voz es **parte de la configuracion de la app**, no un parametro de cada mensaje. Por eso:

- se cambia en cualquier momento (panel de administracion) y **todos los bots** (WhatsApp, Telegram…) usan la misma;
- el motor de sintesis lo pone el consumidor: DER no conoce ningun TTS;
- el audio guardado caduca a los 30 dias (`vidaDias`) para poder escucharlo después.

### La tabla

`sis_voz_app` (iapp, motor, voz, perfil, idioma, tono, activa)

| columna | que es |
|---|---|
| `iapp` | que app habla asi (por ejemplo `chat-assistant`) |
| `motor` | el motor de sintesis (lo implementa el consumidor; DER no quema ninguno) |
| `voz` | la clave de la voz (`aiden`, `serena`) |
| `perfil` | `rapido` (en vivo, sin tono) o `video` (con tono) |
| `idioma`, `tono` | pistas para el motor |
| `activa` | con `false` la app responde solo por texto |

### El contrato del motor

```ts
type MotorVoz = {
  sintetizar(p: { texto: string; voz: string; perfil: "rapido" | "video"; idioma: string; tono?: string }): Promise<Uint8Array>;
  voces?(): Promise<{ clave: string; nombre: string; genero?: string }[]>;
};
```

El consumidor tambien puede dar `guardar`: el audio se guarda con su origen (`origin` + `idorigin`) para poder escucharlo.

### Los verbos

```ts
await voz.configDe("chat-assistant");
await voz.configurar("chat-assistant", { voz: "serena", perfil: "rapido" });
const a = await voz.sintetizar({ texto: "Listo", iapp: "chat-assistant" });
```

### Rutas

- `GET /api/voz/s/config?iapp=`
- `POST /api/voz/s/config`
- `GET /api/voz/s/voces`
- `POST /api/voz/s/sintetizar` (devuelve el audio binario)

### Lo que no hace

La transcripción (de voz a texto) no es de este plugin: la hace la app con su propio motor y guarda el texto donde le sirva. Si no hay motor, el texto queda pendiente; nunca se inventa.
