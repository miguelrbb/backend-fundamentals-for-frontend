# 07 · Autenticación y autorización

> ¿Quién eres y qué puedes hacer?

---

## Problema

La consola de los guardas del parque tiene un botón que pocos botones igualan en el mundo: **`lockdown`**, que sella un recinto y corta el acceso. Y al lado, otro que lo reabre. Quien aprieta esos botones decide si hay visitantes encerrados con un depredador o a salvo fuera.

Tú, frontend, montas la consola. Y haces lo que parece razonable:

```tsx
function GuardConsole({ user }: { user: User }) {
  // Solo los guardas ven los controles peligrosos.
  if (user.role === "guard") {
    return <LockdownControls />;
  }
  return <ReadOnlyView />;
}
```

Funciona. El visitante normal no ve el botón. Haces el merge, tranquilo.

**Y dejaste la puerta abierta de par en par.**

Porque "no ver el botón" no es "no poder pulsarlo". Un visitante abre las DevTools, ve que la consola llama a `POST /enclosures/e_trex/reopen`, y lanza esa misma petición con `curl` desde su casa. No hay ningún botón de por medio. Y si tu backend reabre el recinto solo porque _llegó la petición_, acabas de dejar que un visitante reabra la jaula del T-Rex con gente dentro.

Aquí se mezclan dos preguntas que parecen una sola y no lo son: **¿quién es esta persona?** y **¿esta persona puede hacer esto?**. La primera es **autenticación**. La segunda es **autorización**. Confundirlas —o creer que esconder un botón resuelve alguna de las dos— es el origen de la mayoría de los agujeros de seguridad que verás en tu carrera.

---

## Conceptos clave

### AuthN vs AuthZ: dos preguntas, no una

Suenan parecido y la jerga las abrevia casi igual, pero son momentos distintos del sistema:

- **Autenticación (AuthN)** → _"¿Quién eres?"_. Verificar la identidad. El login. El resultado es: "vale, eres el visitante `v_123`" o "eres el guarda `g_07`".
- **Autorización (AuthZ)** → _"¿Qué puedes hacer?"_. Una vez sé quién eres, decidir si tienes permiso para esta acción concreta. "¿`g_07` puede reabrir un recinto?".

```
  Petición entra
       │
       ▼
  ┌─────────────┐   ¿Quién eres?      ✅ eres g_07
  │   AuthN     │   (validar identidad)
  └──────┬──────┘
         │
         ▼
  ┌─────────────┐   ¿Puedes hacer ESTO?   ✅ los guardas pueden reabrir
  │   AuthZ     │   (validar permiso)     ❌ los visitantes no
  └──────┬──────┘
         │
         ▼
  Ejecutar la acción
```

Primero AuthN, luego AuthZ. No puedes decidir qué puede hacer alguien hasta saber quién es. Y las dos viven en el **backend**, por la misma razón que vimos en el [capítulo 02](02-responsabilidades.md): el cliente es territorio enemigo. El front _refleja_ permisos; no los _decide_.

### El frontend oculta por UX; el backend prohíbe por seguridad

Esto es lo que el ejemplo del problema hacía mal. Que el front esconda el botón de `lockdown` al visitante **está bien**: es buena UX no mostrar controles que no puedes usar. Pero es **cortesía, no seguridad**, exactamente igual que la validación de formularios del [capítulo 02](02-responsabilidades.md).

La regla, grábatela:

> **El frontend oculta el botón para no confundir. El backend rechaza la acción para no morir.** Las dos cosas a la vez. Si solo puedes tener una, es la del backend.

Cada endpoint que importa comprueba el permiso **él mismo**, asuma lo que asuma el cliente. Porque el cliente puede mentir, saltarse la UI, o no ser tu UI en absoluto (un `curl`, un script, otra app).

### Cómo viaja la identidad: sesión vs token

Una vez te logueas, el servidor necesita reconocerte en cada petición siguiente (HTTP no recuerda nada por sí solo). Hay dos familias:

- **Sesión con estado (server-side session)**: el servidor guarda tu sesión en su memoria/base y te da un identificador opaco (un `session_id`) en una cookie. En cada petición, el server busca esa sesión. Ventaja: revocar es trivial (borras la sesión). Coste: el servidor guarda estado.
- **Token sin estado (JWT)**: el servidor te da un **JSON Web Token** firmado que lleva _dentro_ quién eres y qué puedes, y tú lo mandas en cada petición. El server **verifica la firma** y confía en el contenido sin consultar nada. Ventaja: escala sin estado compartido. Coste: revocar es difícil (el token vale hasta que caduca).

```
SESIÓN                              TOKEN (JWT)
──────                              ───────────
Cookie: session_id=opaco            Authorization: Bearer eyJhbG...
       │                                   │
       ▼                                   ▼
Server busca la sesión              Server verifica la FIRMA
en su store                         (no consulta nada)
       │                                   │
"ah, eres v_123"                    el propio token dice "soy v_123"
```

No hay un ganador universal (¿te suena del [capítulo 04](04-diseno-api.md)?). La pregunta no es "¿cuál es mejor?" sino "¿necesito revocar al instante (sesión) o escalar sin estado compartido (token)?".

### Dónde guardas el token en el front (y por qué importa muchísimo)

Aquí es donde un frontend mete la pata más caro. Tienes el token, ¿dónde lo metes?

- **`localStorage`**: cómodo, pero **cualquier JavaScript de tu página puede leerlo**. Si te cuelan un XSS (lo verás en [08 · Seguridad del cliente](08-seguridad-cliente.md)), el atacante se lleva el token y _es tú_.
- **Cookie `HttpOnly`**: el JavaScript **no puede leerla** (esa es la gracia del flag `HttpOnly`); la manda el navegador sola. Inmune al robo por XSS. A cambio, te abre la puerta al CSRF, que se mitiga con el flag `SameSite` y tokens anti-CSRF (también en el [08](08-seguridad-cliente.md)).

La recomendación por defecto para tokens de sesión en el navegador: **cookie `HttpOnly` + `Secure` + `SameSite`**. No `localStorage`. La comodidad de `localStorage` no compensa entregarle tu identidad a cualquier script inyectado.

### Roles, permisos y scopes: cómo se modela "qué puedes"

"Es un guarda" es solo el principio. Los sistemas serios no preguntan _"¿qué rol tienes?"_ esparcido por el código, sino _"¿tienes el permiso `enclosure:reopen`?"_. La diferencia importa:

- **RBAC (Role-Based)**: agrupas permisos en roles (`guard`, `visitor`, `admin`). Simple, suficiente para la mayoría.
- **Permisos finos / scopes**: el token o la sesión llevan capacidades concretas (`enclosure:reopen`, `visit:cancel`). El código comprueba el permiso, no el rol. Más flexible: mañana hay un "guarda junior" que puede ver pero no reabrir, y no reescribes media app.

Regla mental: **comprueba permisos, no roles**. `if (can("enclosure:reopen"))` envejece mejor que `if (role === "guard")`.

### OAuth y OIDC: "iniciar sesión con Google", sin misterio

Te vas a cruzar estas siglas y conviene desmitificarlas:

- **OAuth 2.0** resuelve **autorización delegada**: dejar que una app acceda a _algo tuyo_ que vive en otro sitio, sin darle tu contraseña. ("Esta app quiere ver tu calendario de Google.")
- **OIDC (OpenID Connect)** es una capa **encima de OAuth** que añade **autenticación**: te devuelve un token de identidad (`id_token`) que dice _quién eres_. Es lo que hay detrás de "Inicia sesión con Google/GitHub".

Para ti, frontend, lo importante es el modelo: rediriges al proveedor, el usuario se autentica _allí_ (tu app nunca ve la contraseña), y vuelves con un token. No reinventes esto a mano: usa una librería o un proveedor de identidad. La autenticación hecha a mano es donde se sangra.

---

## Ejemplo real

El `reopen` del recinto, bien protegido. Mira el reparto de responsabilidades.

**Backend** — la verdad. AuthN y AuthZ antes de tocar nada:

```ts
// POST /enclosures/:id/reopen
async function reopenEnclosure(req: Request, res: Response) {
  // 1. AuthN: ¿quién eres? La cookie HttpOnly trae la identidad.
  const actor = await authenticate(req); // lanza 401 si no hay sesión válida
  if (!actor) return res.status(401).json(err("UNAUTHENTICATED"));

  // 2. AuthZ: ¿PUEDES hacer esto? Comprobamos el permiso, no el rol.
  if (!actor.can("enclosure:reopen")) {
    return res.status(403).json(err("FORBIDDEN")); // sé quién eres, pero no puedes
  }

  // 3. Solo AHORA corre la regla de negocio (la del capítulo 05).
  const enclosure = await enclosures.find(req.params.id);
  enclosure.reopen(); // lanza si hay un depredador suelto
  await enclosures.save(enclosure);

  res.json({ enclosure });
}
```

Fíjate en la diferencia entre `401` y `403`, que el [capítulo 04](04-diseno-api.md) ya anticipó: **401 es "no sé quién eres"** (no te autenticaste), **403 es "sé quién eres pero no puedes"** (no estás autorizado). Confundirlas hace que el cliente reintente un login cuando el problema es de permisos.

**Frontend** — refleja, no decide. Oculta por UX, pero sabe que la verdad está en el server:

```tsx
function GuardConsole() {
  const { can } = useAuth(); // los permisos vienen del backend, no se inventan aquí

  return (
    <>
      <EnclosureList />
      {/* Ocultar es cortesía: si el visitante fuerza la llamada, el backend la rechaza igual */}
      {can("enclosure:reopen") && <LockdownControls />}
    </>
  );
}

async function onReopen(id: string) {
  const res = await api.reopenEnclosure(id);
  if (res.status === 403) {
    // El backend nos paró los pies. Esto NO debería pasar si la UI está bien,
    // pero que pase y se maneje es justo lo que separa seguro de "parecía seguro".
    toast.error("No tienes permiso para reabrir recintos.");
  }
}
```

Mira lo que ganaste: el visitante con DevTools que lanza `POST .../reopen` a mano choca contra el `403` del backend. La UI oculta el botón para no confundir; el backend lo prohíbe para no morir. **Las dos cosas, cada una en su sitio.** Y los permisos (`can`) bajan del servidor: el front no decide quién es guarda, lo **muestra**.

---

## Anti-patrones

### 🚫 Autorización en el frontend ("si oculto el botón, ya está")

El error del problema. Esconder un control no impide la acción: la petición existe y cualquiera la lanza sin tu UI. **Ocultar es UX; autorizar es del backend.** Si la seguridad de tu sistema depende de que el usuario no abra las DevTools, no tienes seguridad: tienes suerte.

### 🚫 El JWT en `localStorage`

Cómodo hasta el día del XSS. Un solo script inyectado lee `localStorage`, se lleva el token y suplanta al usuario sin que nadie note nada. Usa cookies `HttpOnly`. La comodidad no vale tu identidad.

### 🚫 Confiar en el contenido del token sin verificar la firma

Un JWT no está cifrado: es texto que **cualquiera puede leer y modificar**. Si el backend lee el `role: "admin"` del token sin **verificar la firma**, un atacante edita ese campo y se corona admin. El token solo vale si compruebas que la firma es legítima. Y nunca metas secretos dentro de un JWT: su contenido es público.

### 🚫 401 y 403 usados al revés (o siempre 200)

Devolver `401` cuando el problema es de permisos hace que el cliente mande al usuario a re-loguearse para nada. Devolver `200` con `{ ok: false }` cuando falló rompe el manejo de errores entero (lo viste en el [capítulo 04](04-diseno-api.md)). Di la verdad con el status correcto: `401` no autenticado, `403` autenticado pero sin permiso.

### 🚫 Roles hardcodeados por toda la app

`if (role === "guard")` repetido en 40 sitios. El día que aparece el "guarda junior" que puede ver pero no reabrir, tienes que cazar los 40. Comprueba **permisos** (`can("enclosure:reopen")`), no roles, y centraliza esa lógica.

### 🚫 Construir la autenticación a mano

Hashear contraseñas tú, inventar tu propio flujo de tokens, montar "login con Google" parseando redirects a mano. La auth tiene mil aristas (timing attacks, rotación de tokens, refresh, revocación) y cada una es una herida. Usa un proveedor o una librería probada. Aquí, reinventar la rueda es reinventar el pinchazo.

---

## Preguntas que deberías hacerte

- **¿Esto es "quién eres" o "qué puedes"?** No mezcles AuthN con AuthZ; son momentos distintos.
- **Si el usuario lanza esta petición sin mi UI (con `curl`), ¿el backend la rechaza?** Si no, tu autorización vive en el sitio equivocado.
- **¿Dónde guardo el token?** Si la respuesta es `localStorage`, pregúntate qué pasa el día del XSS.
- **¿Compruebo roles o permisos?** Los permisos envejecen mejor y se mantienen en un solo sitio.
- **¿Verifico la firma del token, o me fío de lo que dice?** Un JWT sin verificar es un formulario que rellena el atacante.
- **¿Mi 401 y mi 403 significan lo que deben?** No autenticado vs no autorizado: el cliente reacciona distinto a cada uno.

---

## Recursos recomendados

- **OWASP "Authentication Cheat Sheet"** y **"Authorization Cheat Sheet"** — la referencia práctica, gratis. Empieza aquí.
- **"OAuth 2.0 Simplified"** — Aaron Parecki. El libro/web que hace digerible OAuth y OIDC sin ahogarte en el RFC.
- **"API Security in Action"** — Neil Madden. El "cómo" serio de auth en APIs, con tokens, scopes y sesiones bien explicados.
- **Documentación de un proveedor de identidad** (Auth0, Clerk, Supabase Auth, Keycloak) — leer cómo lo resuelve uno bueno te enseña el modelo aunque luego uses otro.
- **Capítulo [02 · Responsabilidades y límites](02-responsabilidades.md)** — por qué la autorización, como toda regla de negocio, jamás puede vivir solo en el cliente.
- **Capítulo [08 · Seguridad del cliente](08-seguridad-cliente.md)** — el otro frente: XSS, CSRF, CORS y por qué el navegador es territorio enemigo.
