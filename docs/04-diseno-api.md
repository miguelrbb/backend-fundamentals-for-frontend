# 04 · Diseño de APIs

> ¿Cómo se exponen las capacidades del sistema?

---

## Problema

Te toca diseñar la API del sistema de reservas del parque de dinosaurios (los visitantes reservan su franja de visita). Empiezas como casi todos: piensas en las tablas que tienes y expones un endpoint por cada una.

```
GET    /visits
POST   /visits
PUT    /visits/:id
DELETE /visits/:id
```

Limpio, RESTful, todos contentos. Hasta que llega la realidad.

Producto pide: _"cuando un visitante cancela su reserva, hay que devolverle el dinero, liberar el aforo de esa franja, mandarle un email y, si canceló con menos de 24 h, cobrarle una penalización."_

¿Cómo modelas eso con tu CRUD? Fácil, piensas: `PUT /visits/:id` con `{ status: "cancelled" }`. Y ahí, sin darte cuenta, le pasaste **toda la lógica de cancelación al cliente**. Porque ahora el frontend tiene que: cambiar el estado, llamar al endpoint de refunds, llamar al de aforo, disparar el email... ¿y la penalización quién la calcula?

El problema no es REST. El problema es que diseñaste tu API **mirando tus tablas en vez de las capacidades de tu negocio**. Tu base de datos tiene una tabla `visits`. Tu negocio tiene una **acción**: cancelar. No son lo mismo.

Una buena API no expone tu base de datos. **Expone lo que tu sistema sabe hacer.**

---

## Conceptos clave

### Una API es un contrato, no una ventana a tu DB

Tu API es la **promesa** que le haces a quien la consume: "si me mandas esto, te garantizo aquello". Ese contrato sobrevive a tu implementación. Puedes cambiar la base de datos entera por debajo, y mientras el contrato se mantenga, nadie se entera.

Si tu API es un reflejo 1:1 de tus tablas, acabas de **acoplar a todos tus clientes a tu esquema de base de datos.** El día que normalizas una tabla, rompes tres apps.

### Recursos vs acciones (RPC)

REST modela **recursos** (sustantivos): `/visits`, `/visitors`. Encaja perfecto para CRUD genuino.

Pero el negocio tiene **acciones** (verbos): _cancelar_, _publicar_, _aprobar_, _reembolsar_. Forzar un verbo dentro de un sustantivo es donde REST empieza a doler.

```
# Forzado y ambiguo (¿qué hace este PUT exactamente?)
PUT /visits/:id   { "status": "cancelled" }

# Explícito: una capacidad del negocio con nombre propio
POST /visits/:id/cancel   { "reason": "..." }
```

Ese `POST .../cancel` es un endpoint **RPC-style** (Remote Procedure Call: llamas a una _acción_ remota). Y está perfectamente bien. La regla mental:

- ¿Es CRUD genuino sobre un recurso? → **REST** (recurso + método HTTP).
- ¿Es una acción de negocio con efectos secundarios? → **endpoint de acción** (`POST /recurso/:id/accion`). No te pelees con la pureza REST.

Lo importante: ahora la lógica de cancelar (refund + cupo + email + penalización) vive **detrás de un solo endpoint, en el backend.** El cliente solo dice "cancela". Vuelve a leer [02 · Responsabilidades](02-responsabilidades.md) si te resuena.

Míralo de un vistazo. En el primer diagrama el frontend hace de director de orquesta y la lógica se le escapa. En el siguiente, una sola llamada y todo queda encapsulado:

```mermaid
sequenceDiagram
    autonumber
    box rgb(60,30,30) ❌ El cliente orquesta
        participant C1 as Frontend
        participant API1 as API
    end
    C1->>API1: PUT /visits/:id {status: cancelled}
    C1->>API1: POST /refunds
    C1->>API1: PUT /slots/:id (liberar aforo)
    C1->>API1: POST /emails
    Note over C1: ¿y la penalización<br/>quién la calcula? 😱

    box rgb(30,50,30) ✅ La API expone una acción
        participant C2 as Frontend
        participant API2 as Backend
    end
    C2->>API2: POST /visits/:id/cancel
    activate API2
    Note over API2: refund + liberar aforo +<br/>email + penalización
    API2-->>C2: 200 OK
    deactivate API2
```

### Los tres estilos, sin religión

| Estilo               | Modela                 | Brilla cuando                                                | Cuidado con                                               |
| -------------------- | ---------------------- | ------------------------------------------------------------ | --------------------------------------------------------- |
| **REST**             | Recursos (sustantivos) | CRUD, recursos claros, caché HTTP                            | Acciones complejas, over/under-fetching                   |
| **RPC** (incl. gRPC) | Acciones (verbos)      | Operaciones de negocio, servicio-a-servicio                  | Menos descubrible, no usa caché HTTP natural              |
| **GraphQL**          | Grafo de datos         | El cliente decide qué campos quiere; muchas vistas distintas | Caché compleja, riesgo de queries pesadas, curva de setup |

No hay un ganador universal. La pregunta no es _"¿cuál es mejor?"_ sino _"¿qué problema tengo?"_. Si tu app tiene mil pantallas que piden combinaciones distintas de datos, GraphQL te salva del over-fetching. Si tienes operaciones de negocio claras, REST + endpoints de acción te sobra. Elegir tecnología sin entender el problema es exactamente lo que esta guía quiere que **dejes de hacer**.

### Idempotencia: la propiedad que te salva de los duplicados

Una operación es **idempotente** si ejecutarla una o diez veces produce el mismo resultado final. `GET`, `PUT` y `DELETE` suelen ser idempotentes; `POST`, normalmente no.

¿Por qué te importa a ti, frontend? Porque las redes fallan.

El usuario pulsa "Pagar", no recibe respuesta y vuelve a intentarlo. Un sistema distribuido puede reenviar mensajes. Un servicio puede ejecutar reintentos automáticos.

La pregunta clave es:

> ¿Qué ocurre si esta operación se ejecuta dos veces?

Si la respuesta es "tenemos un problema", necesitas pensar en idempotencia.

Misma operación —cobrar la entrada de una visita—, dos diseños. El visitante pulsa "Pagar", la red falla y reintenta tres veces:

```text
❌ Mal diseñado (no idempotente)

POST /visits/v_123/charge        → +80 €
POST /visits/v_123/charge        → +80 €   (reintento)
POST /visits/v_123/charge        → +80 €   (reintento)

Cada request crea un cobro nuevo. Total: 240 € por una sola visita.
```

```text
✅ Bien diseñado (idempotente)

POST /visits/v_123/charge
Idempotency-Key: a1b2-del-intento    → +80 €
POST /visits/v_123/charge
Idempotency-Key: a1b2-del-intento    → mismo resultado, NO cobra de nuevo
POST /visits/v_123/charge
Idempotency-Key: a1b2-del-intento    → mismo resultado, NO cobra de nuevo

El backend reconoce la clave repetida. Total: 80 €. Reintentar es seguro.
```

Es el **mismo endpoint**. Lo que cambia no es el verbo HTTP, es el diseño: la versión idempotente lleva una `Idempotency-Key` que permite al backend reconocer el reintento y no volver a cobrar. Ejecútalo una o cien veces con la misma clave y el resultado final es idéntico.

La utilidad real de la idempotencia es permitir reintentos seguros cuando no puedes garantizar que una operación se ejecutará exactamente una vez.

La **Idempotency-Key** que viste arriba es solo una de las formas de conseguirlo, eso sí, la más habitual en APIs. Otras operaciones son idempotentes por diseño: marcar una reserva como `cancelled` deja el mismo estado final la ejecutes una o cien veces, sin necesidad de clave.

Cada vez que alguien proponga reintentar automáticamente una operación, acostúmbrate a hacerte esta pregunta:

> ¿Es idempotente?

### Paginación: nunca devuelvas un set **no acotado**

`GET /visits` que devuelve los 2 millones de reservas es una bomba de tiempo. El matiz importa: el problema no es "devolver todo", es devolver un set que **crece sin límite**. Un listado acotado y estable —los 200 países de un selector, el menú del restaurante— puedes mandarlo entero y filtrarlo en el cliente sin culpa (lo discutimos en la [introducción](01-introduccion.md)). Pero en cuanto el set crece con el uso, necesitas paginar. Dos enfoques:

- **Offset/limit** (`?page=2&size=20`): simple, permite saltar a una página, pero se rompe si los datos cambian mientras paginas (ves duplicados o te saltas filas) y se vuelve lento en páginas profundas.
- **Cursor-based** (`?after=<cursor>`): te da un puntero opaco a "dónde te quedaste". Estable aunque entren datos nuevos, eficiente a cualquier profundidad. Es el estándar de feeds infinitos (Twitter, GitHub). El coste: no puedes saltar a "la página 47".

Regla: **feed/scroll infinito → cursor. Tabla con números de página → offset** (si el dataset es pequeño y estable).

### Versionado: tu contrato va a cambiar, planifícalo

El día que tengas que cambiar la forma de una respuesta, vas a romper a todos los clientes que dependen de la forma vieja. El versionado es cómo evolucionas sin romper:

```
/v1/visits              # versión en la URL: explícita, fácil de cachear
Accept: application/vnd.api.v2+json   # versión en el header: URL limpia
```

La URL gana en simplicidad y caché; el header gana en pureza. Para la mayoría de los equipos, **versión en la URL** es la opción pragmática. Pero lo importante no es el cómo, sino el **cuándo**: versionas cuando haces un cambio _que rompe_ (breaking change). Añadir un campo opcional **no** rompe nada y no necesita versión nueva. Esto lo profundizamos en [16 · Contratos](16-contratos.md).

### Errores: tu API también habla cuando algo sale mal

El diseño de errores es donde se nota un frontend que pensó en quien consume (que muchas veces **eres tú mismo**). Un buen error:

- Usa el **status HTTP correcto**: `400` (mandaste algo mal), `401` (no sé quién eres), `403` (sé quién eres pero no puedes), `404` (no existe), `409` (conflicto de estado), `422` (válido sintácticamente pero no semánticamente), `500` (es culpa del server). Confundir `400` con `500` hace que el cliente reintente cosas que nunca van a funcionar.
- Tiene un **cuerpo estructurado y parseable**, no un string suelto:

```json
{
  "error": {
    "code": "INSUFFICIENT_FUNDS",
    "message": "El saldo no cubre el importe de la reserva.",
    "field": "amount",
    "traceId": "abc-123"
  }
}
```

Ese `code` estable es oro: el frontend puede reaccionar a `INSUFFICIENT_FUNDS` sin parsear el `message` (que es para humanos y puede cambiar de idioma). El `traceId` te conecta con [15 · Observabilidad](15-observabilidad.md): cuando un usuario reporta un error, ese ID te lleva directo al log.

---

## Ejemplo real

Diseñemos la cancelación bien. Comparemos los dos contratos.

**Diseño orientado a tablas (el problema):**

```
PUT /visits/:id
Body: { "status": "cancelled" }

# El cliente queda obligado a orquestar todo:
# 1. PUT para cambiar estado
# 2. POST /refunds  ← ¿el front calcula el importe?
# 3. POST /capacity/release
# 4. POST /notifications
# Lógica de negocio repartida entre cliente y 4 endpoints. Frágil.
```

**Diseño orientado a capacidades (la solución):**

```
POST /visits/:id/cancel
Idempotency-Key: <uuid-del-intento>
Body: { "reason": "change_of_plans" }

# Respuesta:
200 OK
{
  "visit": { "id": "v_123", "status": "cancelled" },
  "refund": { "amount": 80.00, "currency": "EUR" },
  "penalty": { "amount": 20.00, "reason": "late_cancellation" }
}
```

Detrás de ese único endpoint, el backend:

```ts
// POST /visits/:id/cancel
async function cancelVisit(id: string, reason: string, idempotencyKey: string) {
  return withIdempotency(idempotencyKey, async () => {
    const visit = await visits.find(id);

    // La regla de negocio vive aquí, no en el cliente.
    assertCanBeCancelled(visit); // ¿transición válida?
    const penalty = calcPenalty(visit); // ¿canceló tarde?
    const refundAmount = visit.paid - penalty.amount;

    // Orquestación en una transacción: o pasa todo, o no pasa nada.
    await tx(async () => {
      await visit.cancel();
      await capacity.release(visit.slot); // libera el aforo de la franja
      await refunds.issue(visit.visitor, refundAmount);
    });

    await events.emit("visit.cancelled", { id }); // email asíncrono, ver cap. 11
    return { visit, refund: { amount: refundAmount }, penalty };
  });
}
```

El frontend ahora hace **una sola cosa**:

```tsx
async function onCancel(visitId: string) {
  const idempotencyKey = crypto.randomUUID(); // una key por intento
  const result = await api.cancelVisit(
    visitId,
    "change_of_plans",
    idempotencyKey,
  );
  showRefundSummary(result.refund, result.penalty); // presentación pura
}
```

Mira todo lo que has aplicado de una vez: **capacidad en vez de tabla**, **idempotencia** contra el doble click, **orquestación + transacción** en el backend, **email asíncrono** desacoplado por evento, y un **frontend tonto** que solo muestra. Eso es una API diseñada con criterio.

---

## Anti-patrones

### 🚫 La API espejo de la base de datos

Un endpoint por tabla, `PUT` para todo, el cliente orquestando operaciones de negocio. Acoplas a todos tus clientes a tu esquema y empujas la lógica al frontend. **Diseña capacidades, no tablas.**

### 🚫 `POST` para todo (o `GET` con efectos secundarios)

`GET /enclosures/5/open` es un clásico de terror: un `GET` que **modifica estado** (¡abre la puerta del recinto!). Los `GET` los cachea el navegador, los precargan los crawlers, los reintentan los proxies. Un día el crawler de Google "visita" esa URL para indexarla y... bueno, ya sabes cómo acaba esa película. Los métodos HTTP tienen semántica: respétala.

### 🚫 Errores como string suelto y siempre `200 OK`

```json
HTTP 200 OK
{ "success": false, "message": "algo salió mal" }
```

Devolver `200` cuando algo falló rompe TODO: los reintentos automáticos, el monitoreo, el manejo de errores del cliente. Si falló, dilo con el **status correcto** y un **cuerpo estructurado**.

### 🚫 Versionar de más (o de menos)

De más: sacas `/v2` porque añadiste un campo opcional (que no rompe nada). Llenas todo de versiones muertas. De menos: cambias la forma de una respuesta en `/v1` sin avisar y rompes producción un martes por la mañana. Versiona **solo en breaking changes**, y comunica las deprecaciones.

### 🚫 Endpoints "chatty" que obligan al N+1 desde el cliente

`GET /visits` te da IDs, y para cada uno tienes que hacer `GET /visits/:id`. El frontend termina disparando 50 requests para pintar una lista. O diseñas el endpoint para que devuelva lo necesario, o evalúas GraphQL/BFF (ver [03](03-bff-vs-servicios.md)). Lo veremos también desde la base de datos en [06](06-bases-de-datos.md).

---

## Preguntas que deberías hacerte

- **¿Esta API expone capacidades de mi negocio o un reflejo de mis tablas?** Si es lo segundo, estás acoplando a tus clientes a tu DB y empujando lógica al front.
- **¿Esta operación es un sustantivo (recurso) o un verbo (acción)?** Si es un verbo con efectos secundarios, dale un endpoint propio.
- **¿Qué pasa si el cliente manda este request dos veces?** Si la respuesta involucra dinero o estado, necesitas idempotencia.
- **¿Qué pasa cuando esta lista tenga un millón de filas?** Si no pensaste la paginación, ya tienes un bug latente.
- **Cuando cambie esta respuesta, ¿cuántos clientes rompo?** Esa es tu deuda de versionado.
- **Cuando esto falle, ¿el cliente sabe POR QUÉ y si tiene sentido reintentar?** Si no, tu diseño de errores está incompleto.
- **¿El que consume esta API (quizá tú mismo en 6 meses) la entiende sin leer mi código?** Una buena API es autoexplicativa.

---

## Recursos recomendados

- **"REST API Design Rulebook"** — Mark Masse. Corto y al grano para la base.
- **Stripe API docs** — el estándar de oro del diseño de APIs. Mira cómo manejan idempotencia, errores, paginación y versionado. Aprendes más leyéndolas que muchos libros.
- **Google API Design Guide** (`aip.dev`) — criterio de diseño de una empresa que opera APIs a escala brutal.
- **"Web API Design: The Missing Link"** — Apigee. Gratuito, muy práctico.
- **Capítulo [03 · BFF vs servicios](03-bff-vs-servicios.md)** — qué haces cuando una sola API genérica no le sirve bien a ninguna pantalla.
- **Capítulo [16 · Contratos](16-contratos.md)** — cómo versionas y evolucionas esto sin romper a nadie, con OpenAPI y contract testing.
