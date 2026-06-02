# 12 · Tiempo real

> ¿Cómo llega el dato sin que yo lo pida?

---

## Problema

La consola de los guardas tiene un panel de alertas. Cuando un recinto entra en `lockdown` —emergencia, depredador suelto— **todos los guardas del parque** tienen que verlo en su pantalla al instante. No cuando refresquen. No en treinta segundos. **Ya.** De eso depende que evacúen a tiempo.

Tú, frontend, vienes del mundo petición-respuesta, donde el dato llega porque _tú lo pides_. Así que haces lo que sabes: preguntas. Y para que sea "tiempo real", preguntas mucho.

```tsx
function AlertsPanel() {
  const [alerts, setAlerts] = useState<Alert[]>([]);

  useEffect(() => {
    // Pregunto cada medio segundo "¿hay alertas nuevas?"
    const id = setInterval(async () => {
      setAlerts(await api.getActiveAlerts());
    }, 500);
    return () => clearInterval(id);
  }, []);

  return <AlertList alerts={alerts} />;
}
```

Funciona. Las alertas aparecen casi al instante. Pruebas con tres guardas, perfecto. Lo despliegas.

**Y a las 200 consolas abiertas, tu backend recibe 400 peticiones por segundo** preguntando "¿hay algo nuevo?", y la respuesta casi siempre es "no". Has montado una manguera de tráfico inútil que castiga tu servidor el 99% del tiempo para resolver el 1% en el que de verdad hay una alerta. Y aun así, entre pregunta y pregunta hay medio segundo de ceguera.

El problema de fondo: estás usando **el modelo de "pedir"** para un problema de **"que me avisen"**. Petición-respuesta es genial cuando _tú_ decides cuándo necesitas el dato. Pero aquí el dato lo decide el sistema, en cualquier momento, y tú solo quieres enterarte cuando ocurra. Para eso existen otras herramientas, y elegir la correcta es una decisión de criterio, no de moda.

---

## Conceptos clave

### Pull vs push: quién inicia la conversación

Toda la cuestión se reduce a quién habla primero:

- **Pull (tú preguntas)**: el cliente pide, el servidor responde. Es el HTTP de toda la vida. El servidor es pasivo: no dice nada hasta que le preguntan.
- **Push (te avisan)**: el servidor manda el dato cuando ocurre, sin que preguntes. El cliente es pasivo: espera y reacciona.

El `lockdown` es un caso de **push**: el dato nace en el servidor, en un momento que tú no controlas, y quieres enterarte sin estar preguntando en bucle. Forzar pull sobre un problema de push es lo que te llevó a las 400 peticiones por segundo.

### Las cuatro herramientas, de menos a más potente

```
POLLING          → preguntas cada X tiempo.        Simple. Derrochador.
LONG POLLING     → preguntas y el server NO        Menos derroche.
                   responde hasta que hay algo.     Más complejo.
SSE              → un canal abierto, server→cliente. Push de verdad,
                   (Server-Sent Events)             unidireccional.
WEBSOCKETS       → canal abierto bidireccional.      Potente. Más caro
                   cliente↔servidor                  de operar.
```

- **Polling (sondeo)**: lo del problema. Preguntas cada X segundos. Simple de implementar, funciona en cualquier sitio, pero derrocha tráfico y siempre tiene un hueco de latencia. Aceptable cuando el dato cambia despacio y un poco de retraso da igual.
- **Long polling**: preguntas, pero el servidor **deja la petición esperando** y solo responde cuando hay novedad (o caduca). Reduce el tráfico inútil. Es el "truco" con el que se hacía tiempo real antes de SSE y WebSockets.
- **SSE (Server-Sent Events)**: el cliente abre **una** conexión y el servidor **empuja** mensajes por ella cuando quiere. Es push real, pero **unidireccional**: solo servidor → cliente. Va sobre HTTP normal, se reconecta solo, y es ideal para "el servidor me notifica cosas" (alertas, progreso, feeds). Para el panel de alertas, encaja como un guante.
- **WebSockets**: una conexión **bidireccional** y persistente. Cliente y servidor se hablan en ambos sentidos en tiempo real. Es lo que necesitas cuando el cliente _también_ manda datos constantemente: un chat, un editor colaborativo, un juego. Más potente, pero también más caro de mantener (conexiones persistentes, escalado, reconexión, estado).

### La pregunta no es "¿cuál es el mejor?", es "¿qué necesito?"

¿Te suena? Es el mismo criterio del [capítulo 04](04-diseno-api.md) con los estilos de API. No hay ganador universal. Hay una decisión:

| Tu necesidad | Herramienta sensata |
| --- | --- |
| El dato cambia despacio, un retraso no mata (tiempos de cola) | **Polling** (cada N segundos) |
| El servidor me notifica eventos, yo no le mando nada en vivo (alertas, progreso) | **SSE** |
| Cliente y servidor se hablan en ambos sentidos en vivo (chat, colaboración) | **WebSockets** |
| Necesito tiempo real pero la infra no me deja conexiones persistentes | **Long polling** |

La trampa del frontend con ganas es **empezar por WebSockets** porque suena a "tiempo real de verdad". Pero un WebSocket para recibir una alerta cada media hora es montar una autopista para que pase un coche al día: pagas el coste de operar conexiones persistentes a cambio de nada.

### Las conexiones persistentes cuestan (y tú las multiplicas)

Polling castiga tu servidor con tráfico; SSE y WebSockets lo castigan con **conexiones abiertas**. Cada cliente conectado consume recursos del servidor _mientras está conectado_, no solo cuando habla. 200 consolas con WebSocket son 200 conexiones vivas que alguien mantiene, escala y reparte entre servidores. No es gratis, y a escala obliga a pensar en infraestructura (balanceo, _sticky sessions_, límites). No es razón para no usarlas: es razón para usarlas **cuando hacen falta**, no por defecto.

### Reconexión y estado: la red se cae, y tu UI tiene que sobrevivirlo

Una conexión persistente **se va a cortar**: el guarda entra en una zona sin cobertura, el móvil cambia de WiFi a datos, el servidor se reinicia. Tu UI tiene que asumirlo:

- **Reconectar** automáticamente (SSE lo hace solo; con WebSockets normalmente lo gestionas tú o una librería).
- **Recuperar lo que te perdiste** mientras estabas desconectado. Si durante el corte hubo tres alertas, al reconectar necesitas ponerte al día, no quedarte con un hueco. (Aquí entra el [capítulo 13](13-sincronizacion.md): la conexión en vivo te trae cambios, pero la fuente de verdad sigue siendo el servidor, y al reconectar resincronizas.)
- **Mostrar el estado de la conexión** cuando importe. En una consola de seguridad, un discreto "🔴 sin conexión" puede salvar una vida: el guarda tiene que saber que su panel _podría_ estar ciego.

---

## Ejemplo real

El panel de alertas, resuelto con la herramienta correcta: **SSE**, porque es push unidireccional (el servidor avisa, el guarda no manda nada en vivo).

**Backend** — abre un canal y empuja cuando hay un evento (se engancha al `lockdown` del [capítulo 11](11-asincrono.md)):

```ts
// GET /alerts/stream  → Server-Sent Events
async function alertStream(req: Request, res: Response) {
  const actor = await authenticate(req); // sí, esto también se autentica (cap. 07)
  if (!actor?.can("alerts:read")) return res.status(403).end();

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");

  // Cuando el sistema publica un lockdown, lo EMPUJAMOS por el canal abierto.
  const unsubscribe = events.on("enclosure.lockdown", (alert) => {
    res.write(`data: ${JSON.stringify(alert)}\n\n`); // push, no respuesta a un pull
  });

  req.on("close", unsubscribe); // el guarda cerró: liberamos la conexión
}
```

**Frontend** — escucha el canal y reacciona; sin bucles, sin preguntar:

```tsx
function AlertsPanel() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [connected, setConnected] = useState(true);

  useEffect(() => {
    const source = new EventSource("/alerts/stream"); // SSE: se reconecta solo

    source.onmessage = (e) => setAlerts((prev) => [JSON.parse(e.data), ...prev]);
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false); // el panel podría estar ciego: dilo

    return () => source.close();
  }, []);

  return (
    <>
      {!connected && <ConnectionWarning />} {/* 🔴 sin conexión: crítico aquí */}
      <AlertList alerts={alerts} />
    </>
  );
}
```

Compara con el problema: pasaste de **400 peticiones por segundo** que casi siempre devuelven "nada" a **una conexión por guarda** que solo transmite cuando de verdad hay una alerta, y sin el hueco de medio segundo. El servidor habla cuando tiene algo que decir; el guarda escucha. Push donde el problema pedía push. Y como añadido, el panel avisa si pierde la conexión, porque en seguridad un panel ciego que _parece_ funcionar es peor que uno que admite que no ve.

Para los **tiempos de cola** de las atracciones, en cambio, ni te molestes con SSE: cambian despacio y un retraso de unos segundos no le importa a nadie. Ahí, un **polling** cada 15–30 segundos es la respuesta correcta, simple y suficiente. Distinta necesidad, distinta herramienta.

---

## Anti-patrones

### 🚫 Polling agresivo para simular tiempo real

El error del problema: `setInterval` cada 500 ms preguntando "¿algo nuevo?". Multiplícalo por tus usuarios y tienes una manguera de tráfico inútil que castiga el servidor el 99% del tiempo. Si necesitas inmediatez de verdad, usa push (SSE/WebSockets); si no, polea despacio.

### 🚫 WebSockets para todo (porque suena a "tiempo real de verdad")

Abrir un canal bidireccional persistente para recibir una notificación de vez en cuando. Pagas el coste de operar conexiones vivas a cambio de nada. Si el cliente no manda datos en vivo, SSE te sobra y es más simple.

### 🚫 No manejar la reconexión ni el hueco

Asumir que la conexión vive para siempre. Se corta, y tu UI se queda congelada con datos viejos sin avisar, o pierde los eventos que ocurrieron durante el corte. Reconecta y **resincroniza** al volver (cap. 13). En paneles críticos, muestra el estado de la conexión.

### 🚫 Tiempo real donde nadie lo pidió

Montar SSE o WebSockets para datos que cambian cada hora "por si acaso". Añades infraestructura persistente, complejidad de reconexión y coste de operación para resolver un problema que un `refetch` o un polling lento ya resolvía. La inmediatez es una necesidad concreta, no un adorno por defecto.

### 🚫 Olvidar que el canal también se autentica y autoriza

Un endpoint de stream es un endpoint como cualquier otro: si no compruebas quién se conecta y qué puede ver, estás empujando datos a quien no debe. SSE y WebSockets no se libran de los capítulos [07](07-auth.md) y [08](08-seguridad-cliente.md).

---

## Preguntas que deberías hacerte

- **¿Este dato lo pido yo, o me lo tiene que empujar el servidor?** Pull vs push: empezar por aquí evita el 90% de los errores.
- **¿Cuánto retraso tolera de verdad este dato?** Si tolera segundos, polling. Si tiene que ser instantáneo, push.
- **¿El cliente necesita mandar datos en vivo, o solo recibir?** Solo recibir → SSE. Ambos sentidos → WebSockets.
- **¿Cuántas conexiones persistentes voy a mantener a la vez?** Si son muchas, ¿mi infraestructura las aguanta?
- **¿Qué hace mi UI cuando la conexión se cae?** Si la respuesta es "se queda congelada y no avisa", te falta reconexión y estado.
- **¿Estoy eligiendo la herramienta por la necesidad, o porque WebSockets suena mejor?** El criterio es la necesidad.

---

## Recursos recomendados

- **MDN: "Server-Sent Events" y "WebSockets API"** — la referencia para entender qué hace cada uno en el navegador, con ejemplos mínimos.
- **"High Performance Browser Networking"** — Ilya Grigorik (gratis online). El capítulo de WebSockets y SSE explica el coste real de cada modelo a nivel de red. Imprescindible.
- **Documentación de Socket.IO / Pusher / Ably** — cómo librerías y servicios resuelven reconexión, escalado y _fallback_ cuando montas tiempo real en serio.
- **Capítulo [11 · Procesamiento asíncrono](11-asincrono.md)** — de dónde nacen los eventos que este canal empuja a tu pantalla.
- **Capítulo [13 · Sincronización cliente-servidor](13-sincronizacion.md)** — qué hacer cuando el push te trae un cambio y tu copia local del estado tiene que ponerse al día.
