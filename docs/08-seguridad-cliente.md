# 08 · Seguridad del cliente

> ¿Por qué el navegador es territorio enemigo?

---

## Problema

El parque integra el mapa de atracciones con un proveedor externo de geolocalización que cobra por petición y exige una API key. Tú, frontend, lees su tutorial, que dice "manda tu key en la cabecera", y haces lo natural:

```tsx
// src/lib/maps.ts
const MAPS_API_KEY = "sk_live_a1b2c3d4e5f6g7h8"; // la key que nos dieron

export async function getNearbyAttractions(lat: number, lng: number) {
  return fetch(`https://geo.proveedor.com/nearby?lat=${lat}&lng=${lng}`, {
    headers: { Authorization: `Bearer ${MAPS_API_KEY}` },
  });
}
```

Funciona perfecto en local. Funciona en producción. El mapa carga. Haces el merge.

**Y acabas de publicar tu API key al mundo entero.**

Porque eso que escribiste **viaja al navegador del usuario**. Cualquiera abre las DevTools, pestaña Network o Sources, y ahí está tu `sk_live_...` en texto plano. Un script automático que rastrea bundles de JavaScript la encuentra en horas. A fin de mes, alguien ha hecho 4 millones de peticiones con tu key y el parque recibe una factura de cinco cifras por un servicio que nunca usó.

Este no es un bug de lógica. Es un malentendido sobre **dónde vive tu código**. El frontend tiene una propiedad que lo cambia todo y que casi nadie interioriza: **lo embarcas al territorio del usuario**. Todo lo que mandas al navegador —tu JavaScript, tus claves, tus comentarios, tus endpoints— deja de ser tuyo. Es público, es legible y es modificable. El navegador no es tu casa: es territorio enemigo.

---

## Conceptos clave

### Todo lo que llega al cliente es público

Repítelo hasta que duela: **el bundle que sirves se puede leer entero.** Minificarlo no lo oculta (existen los _source maps_ y, sin ellos, el código sigue ahí). El usuario ve tu JavaScript, tus llamadas, los nombres de tus endpoints y cualquier secreto que hayas metido dentro.

De aquí salen dos reglas que no admiten excepción:

1. **Ningún secreto vive en el frontend.** API keys privadas, credenciales de base de datos, tokens de servicios de pago: nada de eso puede estar en el bundle. Si un servicio externo necesita una key secreta, la llamada se hace **desde tu backend o tu BFF** (¿te suena el [capítulo 03](03-bff-vs-servicios.md)?), que sí es territorio tuyo, y el front habla con tu backend.
2. **Ningún dato sensible que el usuario no deba ver debe viajar al cliente** —aunque tu UI no lo pinte—. Si mandas el objeto `visitor` entero con su `dni`, su historial médico y el sueldo del guarda "porque solo uso el nombre", todo eso está en la respuesta que cualquiera inspecciona. Lo prometimos en la [introducción](01-introduccion.md): recorta en el backend lo que el cliente no debe ver.

### `NEXT_PUBLIC_` (y similares) NO esconden nada

Trampa clásica y carísima. Meter la key en una variable de entorno te da una falsa sensación de seguridad: _"está en un `.env`, no en el código"_. Pero las variables que tu framework expone al cliente —`NEXT_PUBLIC_*` en Next, `VITE_*` en Vite, `REACT_APP_*` en CRA— se **incrustan en el bundle en tiempo de build**. Terminan en el navegador igual que si las hubieras escrito a mano.

> Una env var "pública" del front es exactamente igual de secreta que un cartel en la entrada del parque. Si es secreto, **no lleva el prefijo público y no se usa en el front**: se queda en el servidor.

### CORS no es seguridad para tu servidor (y casi nadie lo sabe)

CORS (_Cross-Origin Resource Sharing_) es la fuente número uno de confusión en seguridad frontend. Vas a chocar con él, vas a maldecirlo, y vas a malinterpretar para qué sirve. Aclarémoslo:

- CORS es una protección que **aplica el navegador** para impedir que la web `malo.com` haga peticiones a `tu-api.com` usando las cookies del usuario y lea la respuesta.
- CORS **protege al usuario**, no a tu servidor. Y solo actúa en navegadores.
- Un `curl`, un script de Python o Postman **ignoran CORS por completo**. Por eso no es una barrera de seguridad para tu API: es una política del navegador para proteger al usuario de webs cruzadas.

```
Navegador (respeta CORS)          curl / script (ignora CORS)
────────────────────────         ────────────────────────────
malo.com → tu-api.com             cualquiera → tu-api.com
   navegador BLOQUEA                  pasa sin problema
   leer la respuesta
```

La consecuencia práctica: **abrir el CORS (`Access-Control-Allow-Origin: *`) no es un agujero de seguridad por sí mismo, y restringirlo no protege tu API**. Tu API se protege con auth ([capítulo 07](07-auth.md)), no con CORS. CORS solo decide qué webs pueden llamarte _desde un navegador_.

### XSS: cuando el atacante ejecuta SU código en tu página

**XSS (Cross-Site Scripting)** es que un atacante consiga ejecutar JavaScript suyo dentro de tu página, en la sesión de otro usuario. Y entonces puede leer todo lo que tu JS puede leer: el `localStorage` (ahí está el token que el [capítulo 07](07-auth.md) te dijo que no metieras ahí), las cookies no-`HttpOnly`, lo que el usuario teclea.

El vector clásico: pintar input del usuario como HTML sin sanear.

```tsx
// 🚫 Bomba: si el comentario del visitante contiene <script>, se ejecuta
<div dangerouslySetInnerHTML={{ __html: visitorComment }} />

// ✅ React por defecto escapa el texto: lo pinta como texto, no como HTML
<div>{visitorComment}</div>
```

React, Vue y Angular escapan el texto por defecto, lo que te protege _mientras no fuerces el HTML crudo_. La defensa: **nunca inyectes HTML que venga (ni de lejos) de un usuario sin sanearlo** (con una librería como DOMPurify), y activa una **Content Security Policy (CSP)**, una cabecera que le dice al navegador "solo ejecuta scripts de estos orígenes", de modo que aunque inyecten algo, no corra.

### CSRF: cuando el navegador del usuario actúa sin que él quiera

**CSRF (Cross-Site Request Forgery)** es el truco inverso al XSS. El atacante no roba tu token: aprovecha que el navegador **manda las cookies solas** en cada petición. Si estás logueado en el parque y visitas `malo.com`, esa web puede disparar un `POST tu-api.com/visits/123/cancel`, y el navegador adjuntará tu cookie de sesión sin preguntarte. La acción se ejecuta _como tú_.

Por eso el [capítulo 07](07-auth.md) decía que las cookies abren la puerta al CSRF. Las defensas:

- **`SameSite=Lax` o `Strict`** en la cookie: el navegador no la manda en peticiones que vienen de otro sitio. Es la defensa moderna por defecto.
- **Tokens anti-CSRF**: un valor que tu front conoce y `malo.com` no, que viaja en cada mutación y el backend exige.

Nota la simetría: las cookies `HttpOnly` te salvan del **XSS** (el JS no las lee) pero te exponen al **CSRF** (el navegador las manda solo). `localStorage` es lo contrario. No hay bala de plata; hay defensas combinadas.

### Validar y sanear toda entrada (otra vez: el cliente miente)

Es el [capítulo 02](02-responsabilidades.md) visto desde la seguridad. Todo lo que llega del cliente —campos de formulario, parámetros de URL, cabeceras, el cuerpo del request— es **input no confiable**. El backend valida tipos, rangos y forma, y sanea antes de usarlo en una query (para evitar inyección SQL) o de pintarlo en otra página. "Ya lo valida el front" no es una frase de seguridad: es la última palabra de muchos sistemas hackeados.

---

## Ejemplo real

La integración del mapa, resuelta. El secreto se queda en territorio tuyo y el front habla con tu backend.

**Mal** — la key viaja al navegador (lo que vimos en el problema):

```tsx
// CLIENTE: cualquiera lee esta key en las DevTools
fetch("https://geo.proveedor.com/nearby?...", {
  headers: { Authorization: `Bearer ${MAPS_API_KEY}` },
});
```

**Bien** — el front llama a TU backend; el secreto nunca sale del servidor:

```ts
// BACKEND / BFF — territorio tuyo. La key vive aquí, en una env var de SERVIDOR.
// GET /nearby-attractions?lat=..&lng=..
async function nearbyAttractions(req: Request, res: Response) {
  const actor = await authenticate(req); // tu API se protege con auth, no con CORS
  if (!actor) return res.status(401).json(err("UNAUTHENTICATED"));

  const { lat, lng } = validateGeo(req.query); // el cliente miente: validamos

  // El proveedor externo ve la key; el usuario NO. La llamada sale del server.
  const data = await fetch(`https://geo.proveedor.com/nearby?lat=${lat}&lng=${lng}`, {
    headers: { Authorization: `Bearer ${process.env.MAPS_API_KEY}` }, // secreto de servidor
  }).then((r) => r.json());

  res.json(pickPublicFields(data)); // recortamos lo que el cliente no debe ver
}
```

```tsx
// CLIENTE — habla con TU backend. No conoce ninguna key. No tiene nada que robar.
async function getNearbyAttractions(lat: number, lng: number) {
  return api.get(`/nearby-attractions?lat=${lat}&lng=${lng}`);
}
```

Mira lo que aplicaste de una vez: **el secreto se quedó en el servidor**, tu API **se protege con auth** (no con CORS), **validaste el input** porque el cliente miente, y **recortaste la respuesta** para no filtrar campos sensibles. El front quedó sin nada que un atacante pueda aprovechar, porque no tiene nada que esconder. Eso es asumir que el navegador es territorio enemigo y diseñar en consecuencia.

---

## Anti-patrones

### 🚫 Secretos en el bundle

API keys, credenciales, tokens privados escritos en el código del front o en una env var "pública" (`NEXT_PUBLIC_`, `VITE_`). Todo eso viaja al navegador y se lee en segundos. Si es secreto, vive en el servidor y el front habla con tu backend.

### 🚫 Creer que CORS protege tu API

Restringir el `Access-Control-Allow-Origin` y dormir tranquilo. CORS solo limita qué webs te llaman _desde un navegador_; un `curl` te ignora. Tu API se protege con autenticación y autorización ([capítulo 07](07-auth.md)), no con una cabecera que el atacante ni mira.

### 🚫 Abrir el CORS a lo bestia para "que deje de dar problemas"

El espejo del anterior. Hartos del error de CORS en consola, ponéis `Access-Control-Allow-Origin: *` **junto con** `Access-Control-Allow-Credentials: true` y a correr. Esa combinación concreta sí es peligrosa: dejas que cualquier web use las cookies del usuario contra tu API. Entiende qué origen necesitas permitir y permite **ese**, no el universo.

### 🚫 `dangerouslySetInnerHTML` con datos del usuario

Pintar como HTML un comentario, un nombre o cualquier texto que venga de un usuario abre la puerta al XSS. El framework te protege escapando texto **hasta que tú fuerzas el HTML crudo**. Si tienes que renderizar HTML de terceros, sanéalo (DOMPurify) y pon una CSP.

### 🚫 "Ocultar" datos sensibles con CSS o con un `display: none`

Mandar el dato al cliente y taparlo visualmente. El dato sigue en la respuesta, en el estado de React, en el HTML. Cualquiera lo ve en las DevTools. Si el usuario no debe verlo, **no se lo mandes**: recórtalo en el backend.

### 🚫 Confiar en la validación del cliente como barrera de seguridad

Es el [capítulo 02](02-responsabilidades.md) otra vez, y aparece aquí porque es la raíz de tantísimo agujero que merece repetirse. El front valida por UX; la barrera real es el backend. Todo input del cliente es hostil hasta que el servidor lo valida y lo sanea.

---

## Preguntas que deberías hacerte

- **¿Este secreto viaja al navegador?** Si lo escribiste en el front o en una env var pública, sí, y ya no es secreto.
- **¿Estoy usando CORS como si fuera seguridad?** CORS protege al usuario de webs cruzadas; tu API la protege la auth.
- **¿Pinto en algún sitio HTML que venga de un usuario?** Si sí, ¿lo saneo, o le estoy dando un escenario al atacante?
- **¿Mis mutaciones están protegidas contra CSRF?** `SameSite` en la cookie, o token anti-CSRF.
- **¿Esta respuesta lleva campos que el usuario no debería ver?** Aunque la UI no los pinte, viajan. Recórtalos en el servidor.
- **¿Asumo que mi front es la única forma de llamar a mi API?** No lo es. Existen `curl`, Postman y el atacante con tiempo libre.

---

## Recursos recomendados

- **OWASP Top 10** — la lista de las diez heridas más comunes de la web. _Injection_, _XSS_, _Broken Access Control_: léela entera al menos una vez. Es gratis y es la base.
- **OWASP "XSS" y "CSRF" Cheat Sheets** — defensas concretas, accionables, sin paja.
- **MDN: CORS, Content Security Policy y cookies `SameSite`** — la documentación de referencia para entender qué hace el navegador de verdad.
- **"The Tangled Web"** — Michał Zalewski. Cómo funciona (y falla) la seguridad del navegador por dentro. Denso pero revelador.
- **Capítulo [07 · Autenticación y autorización](07-auth.md)** — el otro pilar de la seguridad: quién eres y qué puedes, y por qué el token no va en `localStorage`.
- **Capítulo [03 · Backend de servicios vs BFF](03-bff-vs-servicios.md)** — dónde poner la llamada que necesita un secreto: en territorio tuyo, no en el navegador.
