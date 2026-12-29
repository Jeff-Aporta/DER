---
title: "Skill: entidad usuarios (plugin de identidad)"
tags: [der, skills]
aliases: [identity]
---

# Skill: entidad `usuarios` (plugin de identidad)

[[transversales/der/agents/skills/README|← temario]] · general: [[transversales/der/agents/skills/plugins|plugins.md]] · referencia: `docs/050-Plugins/id-identity.md`

## Entidades

| Clave | Ruta | Tabla | exposed | administrable |
|---|---|---|---|---|
| `usuarios` | `usuario` / `usuarios` | `id_usuarios` | sí | sí (CRUD con sesión + permisos) |
| `sesiones`, `intentos`, `eventos` | — | `id_*` | no | no (solo por los paths de abajo) |
| `codigos` | — | `id_codigos` | no | no (la copia del código emitido: la usa el OTP) |
| `identidades`, `claves`, `frenos`, `equipos`, `invitaciones`, `locales` | — | `id_*` | no | no (formas de entrar: solo las usa el plugin) |

`usuarios`: `iusuario` (pk texto), `nombre`, `email`, `telefono` (E.164: es lo que permite entrar por WhatsApp), `bactivo`, `jdata`, `creado`, `hash` (oculto), `password` (virtual: llega, nunca se guarda ni devuelve; mínimo 8).

## Paths de la entidad `usuarios`

| Op (cliente y server) | Ruta | Prefijo | Sesión | Qué hace |
|---|---|---|---|---|
| `login({ usuario, password })` | `POST usuarios/login` | plural | no | token Bearer + sesión; deja `registry.session`; 401/429/403 |
| `renovar()` | `POST usuario/renovar` | singular | sí | con token VIGENTE: misma sesión, token nuevo con la vigencia completa (48 h); vencido 401, `renovable: false` 403 |
| `logout()` | `DELETE usuario/logout` | singular, sin pks | sí | revoca la sesión del token (204; con `cookie`, la borra) |
| `logoutAll()` | `DELETE usuario/logout/all` | singular | sí | revoca todas → `{ revocadas }` |
| `sessions()` | `GET usuario/sessions` | singular | sí | vigentes con ip/dispositivo/último acceso, `actual` |
| `changePassword(actual, nueva)` | `PUT usuario/password` | singular | sí | exige la actual, política, revoca las demás |
| `events(query)` | `GET usuarios/events` | plural | sí | auditoría (`iusuario`, `accion`, `desde`, `hasta`, `limit`, `offset`) |
| `otpSolicitar({ telefono })` | `POST usuarios/otp` | plural | no | manda el código de un solo uso por el canal (WhatsApp) y guarda la copia (`id_codigos`, actor `sistema-otp`); 400 si el número no es válido, 404 si no hay usuario con él |
| `otpVerificar({ telefono, codigo })` | `POST usuarios/otp/verificar` | plural | no | con el código correcto abre la MISMA sesión que el login (y guarda el token); si no, cuenta el intento (401 con el motivo) y, agotados, 429 |
| `loginClave({ identificador, clave, equipo? })` | `POST usuarios/login/clave` | plural | no | entra con la clave corta (exige `cfg.clave`); 401/403/429 con `motivo` |
| `loginLocal({ apodo, password, nueva? })` | `POST usuarios/login/local` | plural | no | entra con el apodo de la app (exige `cfg.locales` y el servicio `appDe`) |
| `cambiarClave({ nueva, actual? })` | `PUT usuario/clave-corta` | singular | sí | pone la clave corta; si ya hay una exige la actual |
| — | `GET /.well-known/jwks.json` | irregular | no | llave pública (ES256) |

Las acciones del usuario de la sesión cuelgan del singular SIN pks (`usuario/...`): el usuario es el del token. Server en proceso: `auth.login(input, req?)`, `auth.verify(token)`, `auth.otpSolicitar(input, req?)`, `auth.otpVerificar(input, req?)`, `auth.abrirSesion(iusuario, req?, via?)` (abre una sesión SIN contraseña: la usan el OTP, el login por enlace y el weak login de desarrollo), `auth.renovar(info)`, `auth.logout(info)`, `auth.logoutAll(info)`, `auth.sessions(info)`, `auth.changePassword(info, input)`, `auth.events(query)`.

## Configuración (`createServer(identityServer, { db, cfg })`)

```ts
{ secret: "env:JWT_SECRET",          // ≥ 32, firma HS384
  pepper: "env:PEPPER",              // ≥ 32, hash de contraseñas (default: secret)
  expiresIn: 172800,                 // default 48 h (VIGENCIA_JWT_DEFECTO): durante 48 h no se vuelve a pedir login
  renovable: true,                   // POST usuario/renovar (default true)
  cookie: "der_sesion",              // opcional: login deja la cookie HttpOnly y `extract` la lee sin Authorization (vistas en el navegador)
  issuer: "api", iterations: 100000,
  admin: { usuario: "admin", password: "env:ADMIN_PASSWORD" },
  security: { maxAttempts: 5, windowSeconds: 900, lockSeconds: 900, blockNewDevice: false, travel: { enabled: true, minMinutes: 5, block: false }, password: { minLength: 12 } },
  jwt: { alg: "ES256", kid: "usrs", privateJwk, publicJwk }, trustProxy: 1, trustedIssuers: [{ name: "usrs", jwksUrl, issuer }], 
  otp: { canal: "env:WA_SERVICIO_URL",   // el servicio que emite y valida el código (POST /otp, POST /otp/verificar)
         adminToken: "env:WA_ADMIN_TOKEN", phoneId: "env:WA_PHONE_ID", ttl: 600, maxIntentos: 5,
         proposito: "crm", pais: "57", campo: "telefono", actor: "sistema-otp", canalNombre: "whatsapp" } }
```

## Formas de entrar (`cfg.clave`, `cfg.locales`)

```ts
createServer(identityServer, { db, cfg: { secret, clave: {}, locales: true },   // `clave: {}` = todo por defecto
  services: { appDe: (req) => "hotel", avisar: (a) => avisarARoot(a) } });
```

- **Clave corta** (`clave: { esperas, topeRed, topeApp, ventana, canales, pais, comunes }`): 4 letras o cifras, sin distinguir mayúsculas; no valen iguales, seguidas, el final del teléfono ni las comunes. Fallos 1 y 2 sin espera, 3.º 30 s, 4.º 2 min, 5.º se cierra. Un intento durante la espera también cuenta. Cada intento se apunta en la base antes de mirar la clave: diez a la vez cuentan diez.
- La respuesta es la misma exista o no la cuenta. `motivo`: `clave`, `espera` (con `espera` en segundos), `cerrada`, `equipo_nuevo`, `inactivo`, `debe_cambiar`.
- **WhatsApp la reabre**: `otpVerificar` lo hace solo y devuelve `equipo`, el secreto que guarda el navegador. Con otra entrada por WhatsApp: `abrirSesion`, `reabrirClave` y `recordarEquipo`. Sin equipo conocido la clave no basta.
- Topes de fallos por dirección de red y por app en `ventana` segundos; el de la app llama una vez a `services.avisar({ tipo: "tope_app", app, fallos })`.
- **Identidades** (en proceso): `enlazarIdentidad({ iusuario, canal, valor, cuenta?, verificada? })`, `buscarIdentidad(canal, valor)`, `identidadesDe(iusuario)`, `soltarIdentidad(…)`. Un canal y un valor son de una sola persona; sin verificar cede ante quien la demuestre. La referencia de WhatsApp vale solo dentro del portafolio de negocio que la vio (guárdalo en `cuenta`) y cambia si la persona cambia de número ([documentación de Meta](https://developers.facebook.com/docs/whatsapp/business-scoped-user-ids)).
- **Invitaciones**: `crearInvitacion({ iusuario, canal, creadaPor, horas? })` devuelve el código una vez (48 h, un uso); `canjearInvitacion({ codigo, canal, valor, cuenta? })` enlaza a quien lo mandó o da `null`; `anularInvitacion(id, por)`.
- **Usuarios de una app**: `crearLocal({ app, apodo, password?, nombre?, telefono? })`, `listarLocales(app)`, `reponerLocal(iusuario, password?)`. El apodo es único por app; la contraseña inicial se ve una vez y se cambia en la primera entrada (`nueva`). El teléfono queda en `jdata.contacto`: es un dato, no una forma de entrar. Su sesión solo sirve en su app, y desactivarlo (`bactivo: false`) la corta en la petición siguiente.
- Quién puede crear, invitar o reponer lo decide la app con sus permisos: estas operaciones no tienen ruta HTTP.

## Cliente

```ts
const auth = createClient(identity, { baseUrl: "/api", onToken: guardar });
await auth.login({ usuario: "ana", password: "..." });
const productos = new ClientController(ProductoEntity, { baseUrl: "/api", headers: auth.headers });
await auth.controllers.usuarios.post(auth.controllers.usuarios.pojo({ iusuario: "beto", password: "..." }));
await auth.logout();
```

## Puerta que aporta

`extract`: `Authorization: Bearer <token>` → `{ id, claims }`; sin cabecera → anónimo; inválido/vencido/revocado/inactivo → 401 con mensaje distinto. El rol no viaja en el token.

## Estructura y MCP

`index.ts` (el JSON transversal y su `mcp`) · `schemas.ts` (los tipos, el Zod y las constantes) · `fns/` (el catálogo de
funciones: `index.ts` es la entrada y trae la lógica pura —las reglas del login, los claims, la cookie y las vistas—;
`clave.ts` las reglas de la clave corta; `servidor.ts` es el puente con el server (el estado, el hash, las llaves ES256, la firma y la auditoría), `entradas.ts` las formas de entrar, `frenos.ts` los contadores atómicos, `identidades.ts` las identidades e invitaciones y `cliente.ts`
el cierre de sesión; nunca hay un fichero suelto junto a la carpeta) · `server.ts` (sólo cableado). El plugin **expone MCP**: sus entidades y sus procedimientos salen como
herramientas (la seguridad es la de su ruta). El consumidor lo apaga con `cfg.plugins: { "id-identity": false }`.
