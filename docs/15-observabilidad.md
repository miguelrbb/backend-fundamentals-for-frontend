# 15 · Observabilidad

> ¿Por qué cuando algo falla en producción no tengo ni idea de qué pasó?

---

## Problema

Un visitante escribe a soporte: _"Intenté comprar la entrada esta mañana y me dio error. La app va fatal."_ Eso es todo. Sin captura, sin hora exacta, sin qué pantalla.

Y tú abres el código y... ¿por dónde empiezas? La compra pasa por tu cliente, por el BFF, por el servicio de pagos, por la base de datos. ¿Falló la tarjeta? ¿Se cayó la red a la mitad ([capítulo 14](14-distribuidos.md))? ¿Petó el servidor? ¿Fue un bug de tu front que ni siquiera llegó a hacer la petición? No tienes ni idea. En tu máquina abrirías las DevTools y lo verías al instante. Pero esto pasó hace tres horas, en el móvil de otra persona, en una red que no controlas. Las DevTools de tu portátil no te sirven de nada.

Así que haces lo único que puedes: intentas **reproducirlo**. Compras una entrada de prueba. Funciona. Claro que funciona, en tu máquina todo funciona. Le respondes al visitante _"no consigo reproducirlo, ¿puedes darme más detalles?"_ y el caso muere ahí, con un usuario cabreado y un bug que sigue suelto.

El problema de fondo no es ese bug concreto. Es que tu sistema en producción es una **caja negra**: ocurren cosas dentro y no las ves. Y un sistema que no puedes ver, no puedes arreglarlo, solo adivinarlo. **Observabilidad** es lo contrario de adivinar: es construir tu sistema para que, cuando algo pase, puedas **preguntarle qué pasó** y que te conteste. No se trata de tener más logs. Se trata de poder responder preguntas que no sabías que ibas a hacerte.

---

## Conceptos clave

### Monitorización vs observabilidad: las preguntas conocidas y las que no

Hay una distinción que lo ordena todo:

- **Monitorización**: vigilas cosas que **ya sabes** que pueden ir mal. "¿La CPU pasa del 80%? ¿La API responde? ¿Hay errores 500?" Preguntas que preparaste de antemano. Es tu salpicadero.
- **Observabilidad**: la capacidad de responder preguntas que **no preparaste**. "¿Por qué los usuarios de Android con la versión 2.3, en España, a las 9 de la mañana, fallan al pagar?" Nadie monta esa alerta por adelantado. Pero si tu sistema es observable, puedes **hacer esa pregunta a posteriori** y obtener respuesta.

La monitorización te avisa de que algo va mal. La observabilidad te deja averiguar **por qué**. Necesitas las dos, pero la segunda es la que te saca del "no consigo reproducirlo".

### Los tres pilares: logs, métricas y trazas

La observabilidad se apoya en tres tipos de señales. No compiten, se complementan:

```text
LOGS     → eventos concretos con detalle. "Qué pasó exactamente, aquí, ahora."
           "Falló el cobro del ticket #500: tarjeta rechazada, código 51."

MÉTRICAS → números agregados en el tiempo. "Cuánto, cuántas veces, qué tendencia."
           "El 4% de los pagos falla, y subiendo desde las 9:00."

TRAZAS   → el viaje completo de UNA petición por todo el sistema.
           "Este pago pasó por front → BFF → pagos → BD, y se atascó 3s en pagos."
```

La métrica te dice **que** algo va mal ("los pagos fallan más de lo normal"). El log te dice **qué** falla en un punto ("tarjeta rechazada"). La traza te dice **dónde** en el recorrido se rompió o se ralentizó. Juntas, pasas de "la app va fatal" a "el servicio de pagos tarda 3 segundos desde el despliegue de las 9:00".

### Logs estructurados: deja de escribir para humanos

El log de toda la vida es una frase suelta:

```text
console.log("Usuario hizo login");
```

Eso no sirve para nada en producción. No puedes buscar, filtrar ni agregar sobre texto libre. Un **log estructurado** es un objeto con campos, normalmente JSON:

```json
{ "level": "error", "event": "payment_failed", "ticketId": "500",
  "userId": "u_42", "reason": "card_declined", "requestId": "abc-123" }
```

La diferencia es brutal: ahora puedes preguntar _"dame todos los `payment_failed` del usuario `u_42` de la última hora"_ y obtenerlo en segundos. El log dejó de ser una novela que alguien lee y pasó a ser **datos que puedes consultar**. Lo mismo aplica a los errores que tu front manda a Sentry o similar: con contexto estructurado (qué pantalla, qué versión, qué usuario), o son ruido.

### El request-id: el hilo que cose todo el sistema

Esta es, para ti, la idea más potente del capítulo. Cuando una petición entra al sistema, se le asigna un **identificador único** (request-id o trace-id) que la acompaña por **cada salto**: tu cliente lo manda, el BFF lo propaga al servicio de pagos, pagos lo propaga a la base de datos. Todos los logs de esa petición llevan el mismo id.

```text
Móvil        →  BFF          →  Pagos        →  BD
requestId: abc-123  (el MISMO en todos los logs de todo el viaje)

Buscas "abc-123" en tu sistema de logs y ves la historia COMPLETA de esa única compra,
de punta a punta, aunque haya cruzado cuatro servicios distintos.
```

¿Recuerdas al visitante que reportó el error sin datos? Si tu app le hubiera mostrado el request-id en el mensaje de error ("Error · ref: abc-123"), él te lo copia, tú lo buscas, y ves **exactamente** qué pasó en cada salto. De "no consigo reproducirlo" a "ya lo veo" en diez segundos. Y ese hilo, el frontend es quien tiene que empezar a tejerlo: generar o propagar el id y mostrárselo al usuario cuando algo falla.

### Observabilidad del lado del cliente: el trozo que es tuyo

Casi toda la teoría de observabilidad habla del backend, pero hay una mitad que **vive en el navegador y es tu responsabilidad**, porque el servidor no la ve:

- **Errores de cliente** (Sentry, etc.): el `TypeError` que reventó la pantalla del visitante nunca tocó tu servidor. Si no lo capturas en el cliente, no existe para ti.
- **RUM (Real User Monitoring)**: medir el rendimiento real en los dispositivos de tus usuarios, no en tu MacBook. Las **Core Web Vitals** (LCP, INP, CLS) viven aquí.
- **Source maps**: tu código en producción va minificado (`a.b.c is not a function`). Los source maps traducen ese galimatías de vuelta a tu código real. Sin ellos, el error de cliente es ilegible.
- **Propagar el trace-id**: que tu `fetch` mande la cabecera de trazado para que el viaje del usuario se conecte con el del backend. Así la traza empieza de verdad en el botón que pulsó, no en el BFF.

### Cardinalidad y coste: observar no es gratis

Un aviso práctico. Logs, métricas y trazas **cuestan** dinero y rendimiento. Loguear cada movimiento del ratón o meter en una métrica un campo de altísima **cardinalidad** (el `userId`, que tiene millones de valores distintos) puede dispararte la factura y ralentizar la app. La regla: registra lo que te ayudará a **responder una pregunta real** el día que algo falle, no todo "por si acaso". El detalle de alta cardinalidad va en logs y trazas (que consultas puntualmente), no en métricas (que agregas siempre).

---

## Ejemplo real

Cerramos el caso del visitante. Tejemos el request-id desde el cliente, lo enseñamos cuando algo falla, y capturamos el error con contexto estructurado.

```ts
// CLIENTE: cada petición lleva un trace-id. Si no viene de fuera, lo generamos aquí.
// Este id es el hilo que conectará el error del navegador con los logs del backend.
const traceId = crypto.randomUUID();

async function buyTicket(visitId: string) {
  try {
    return await api.post("/tickets", { visitId }, {
      headers: { "X-Trace-Id": traceId }, // el backend lo propagará a todos sus servicios
    });
  } catch (err) {
    // Capturamos con CONTEXTO estructurado, no un console.log que nadie verá.
    observability.captureError(err, {
      event: "buy_ticket_failed",
      traceId,                 // <- la llave maestra para encontrarlo en el backend
      visitId,
      screen: "checkout",
      appVersion: APP_VERSION,
    });
    // Y, clave: le DAMOS el id al usuario para que pueda dárnoslo.
    throw new UserFacingError("No se pudo completar la compra.", { ref: traceId });
  }
}
```

```tsx
// El mensaje de error muestra la referencia. Esto es lo que convierte
// "la app va fatal" en un ticket de soporte que puedes resolver.
function ErrorBanner({ error }: { error: UserFacingError }) {
  return (
    <div role="alert">
      <p>{error.message}</p>
      <small>Si el problema persiste, indícanos esta referencia: <code>{error.ref}</code></small>
    </div>
  );
}
```

```ts
// SERVIDOR (BFF): toma el trace-id del cliente y lo PROPAGA a cada servicio.
// Y loguea estructurado, con el id en cada línea.
async function createTicket(req: Request, res: Response) {
  const traceId = req.header("X-Trace-Id") ?? crypto.randomUUID();
  const log = baseLogger.child({ traceId }); // todas las líneas llevarán el id

  log.info({ event: "ticket_requested", visitId: req.body.visitId });
  try {
    // propagamos el MISMO id aguas abajo: pagos lo recibirá también
    const ticket = await payments.charge(req.body, { headers: { "X-Trace-Id": traceId } });
    log.info({ event: "ticket_created", ticketId: ticket.id });
    res.status(201).json(ticket);
  } catch (err) {
    log.error({ event: "payment_failed", reason: err.code }); // mismo traceId, búsqueda directa
    res.status(502).json({ error: "payment_unavailable", ref: traceId });
  }
}
```

Mira cómo el id cose el viaje completo:

```mermaid
sequenceDiagram
    autonumber
    participant U as Visitante
    participant C as App (navegador)
    participant B as BFF
    participant P as Pagos
    U->>C: pulsa "Comprar"
    Note over C: traceId = abc-123
    C->>B: POST /tickets · X-Trace-Id: abc-123
    B->>P: charge · X-Trace-Id: abc-123
    P--xB: error: card_declined
    Note over B: log.error · traceId abc-123
    B-->>C: 502 · ref: abc-123
    C-->>U: "No se pudo. Referencia: abc-123"
    Note over U,P: El visitante te pasa "abc-123".<br/>Buscas el id y ves los 4 saltos. Caso cerrado.
```

El visitante ya no te escribe "va fatal": te escribe "error, referencia abc-123". Buscas ese id y ves la historia entera —cliente, BFF, pagos— con la causa exacta. No reprodujiste nada. **Le preguntaste al sistema qué pasó y te contestó.** Eso es observabilidad.

---

## Anti-patrones

### 🚫 `console.log` como estrategia de observabilidad

Esparcir `console.log("aquí 1")`, `console.log(data)` por el código y creer que con eso depuras producción. En el navegador del usuario nadie ve esa consola, y en el servidor es texto que no puedes consultar. Logs estructurados, enviados a un sistema donde puedas buscarlos.

### 🚫 No tener un hilo que conecte cliente y servidor

Capturar errores del front por un lado y logs del backend por otro, sin nada que los una. Cuando un usuario reporta un fallo, te toca cruzar timestamps a mano y rezar. Un trace-id propagado convierte ese trabajo de detective en una búsqueda de diez segundos.

### 🚫 Tragar errores en silencio

El `catch (e) {}` vacío, o el `catch` que solo hace `console.error`. El error ocurrió, el usuario lo sufrió, y tú nunca te enteras. Todo error capturado en el cliente que importe debe **viajar** a tu sistema de observabilidad.

### 🚫 No mostrar al usuario una referencia del error

Enseñar un "Algo ha ido mal" pelado, sin id. Le quitas al usuario la única pieza que convertiría su queja en algo accionable para ti. Un `ref:` en el mensaje de error vale más que mil reproducciones fallidas.

### 🚫 Subir a producción sin source maps

El error de cliente llega como `t is not a function` en `app.min.js:1:48823` y es absolutamente ilegible. Sin source maps, tu captura de errores es ruido caro. Súbelos a tu herramienta de errores en cada despliegue.

### 🚫 Loguearlo todo "por si acaso"

Registrar cada render, cada evento, cada campo de alta cardinalidad en métricas. Disparas la factura, ralentizas la app y entierras la señal útil bajo toneladas de ruido. Observa lo que te ayudará a responder una pregunta real, no todo.

---

## Preguntas que deberías hacerte

- **Si un usuario reporta un fallo ahora mismo, ¿cómo averiguo qué le pasó exactamente?** Si la respuesta es "intento reproducirlo", tu sistema es una caja negra.
- **¿Puedo seguir una sola petición de punta a punta por todo el sistema?** Si no hay un trace-id propagado, no puedes, y cada bug es una investigación a ciegas.
- **¿Mis errores de cliente llegan a algún sitio donde yo los vea?** El `TypeError` del navegador del usuario no toca tu servidor: si no lo capturas en el front, no existe.
- **¿Le doy al usuario una referencia cuando algo falla?** Es la diferencia entre "va fatal" y un ticket que puedes resolver.
- **¿Mis logs son datos que puedo consultar o frases que alguien tiene que leer?** Si no puedes filtrar y agregar sobre ellos, no son observabilidad.
- **¿Estoy midiendo el rendimiento en el dispositivo del usuario o solo en mi máquina?** Sin RUM, optimizas para tu MacBook, no para su móvil.

---

## Recursos recomendados

- **"Observability Engineering"** — Charity Majors, Liz Fong-Jones, George Miranda (O'Reilly). El libro que popularizó la distinción entre monitorización y observabilidad. La referencia.
- **OpenTelemetry (documentación)** — el estándar abierto para trazas, métricas y logs, con instrumentación para el navegador. Aprender esto te vale para cualquier herramienta.
- **Documentación de Sentry** — la guía práctica de captura de errores de cliente, source maps y _performance monitoring_ desde el front. Muy aplicable a lo que es tuyo.
- **web.dev — Core Web Vitals** — qué son LCP, INP y CLS, cómo medirlas en usuarios reales (RUM) y por qué importan.
- **Capítulo [14 · Sistemas distribuidos](14-distribuidos.md)** — la observabilidad es la que te deja ver los fallos parciales y las consistencias eventuales que allí solo intuías.
- **Capítulo [04 · Diseño de API](04-diseno-api.md)** — los códigos de estado y errores bien diseñados son la materia prima de unos logs que sirven para algo.
