# 10 · Latencia y coste de red

> ¿Por qué la red no es gratis ni instantánea?

---

## Problema

Montas la pantalla de detalle de una visita al parque: los datos del visitante, su reserva, el recinto asignado, el tiempo que hará ese día y las atracciones cercanas. Como buen frontend, divides y vences: una llamada por cada cosa.

```tsx
// Pantalla de detalle de la visita
async function loadVisitScreen(visitId: string) {
  const visit = await api.get(`/visits/${visitId}`);
  const visitor = await api.get(`/visitors/${visit.visitorId}`);
  const enclosure = await api.get(`/enclosures/${visit.enclosureId}`);
  const weather = await api.get(`/weather?date=${visit.slot}`);
  const nearby = await api.get(`/enclosures/${visit.enclosureId}/nearby`);
  return { visit, visitor, enclosure, weather, nearby };
}
```

En tu máquina vuela. Cinco llamadas a `localhost`, cada una tarda 3 ms, la pantalla aparece antes de que sueltes el ratón. Haces el merge convencido de que va fino.

Y entonces un visitante abre esa pantalla desde su móvil, con 4G regular, dentro del parque. Cada llamada ya no tarda 3 ms: tarda **150 ms** solo en ir y volver. Y como cada una **depende de la anterior** (necesitas `visit` para saber el `visitorId`), no corren a la vez: se encadenan. 150 + 150 + 150 + 150 + 150 = **tres cuartos de segundo** de red pura, sin contar el tiempo que tarda cada servidor en responder. La pantalla tarda más de un segundo en mostrar nada. El visitante ve una rueda girando bajo el sol.

El error no es de código. Es un **modelo mental de localhost**: desarrollaste asumiendo que llamar al servidor es gratis e instantáneo. Y no lo es. Cada petición es un viaje físico de tu dispositivo a un servidor y vuelta. La red es lo más lento, lo más caro y lo menos fiable de todo tu sistema. Y tú, frontend, vives justo en el extremo malo de ese cable.

---

## Conceptos clave

### Latencia no es lo mismo que ancho de banda

Es la confusión número uno, y lo cambia todo:

- **Latencia**: cuánto tarda un dato en **ir y volver**. Es el viaje. Se mide en milisegundos. Depende sobre todo de la distancia física y de la calidad de la conexión.
- **Ancho de banda**: cuántos datos **caben en el cable a la vez**. Es el ancho de la tubería. Se mide en megas por segundo.

> Más ancho de banda no arregla la latencia. Una autopista de diez carriles no hace que el coche llegue antes si el viaje son 600 km: solo deja pasar más coches a la vez.

Para ti esto es crucial: si tu pantalla hace muchas peticiones pequeñas y encadenadas, tu problema es **latencia**, y comprar más ancho de banda no te salva. Tu problema es el **número de viajes**, no el tamaño de la carga.

### Los órdenes de magnitud que deberías tener en la cabeza

No hace falta memorizar números exactos, sí las **escalas**:

```text
Leer de memoria RAM ........... ~100 nanosegundos   (0,0001 ms)
Leer de un SSD ................ ~100 microsegundos   (0,1 ms)
Una petición dentro del datacenter ... ~0,5 ms
Una petición a un servidor cercano ... ~30–50 ms
Una petición cruzando el océano ...... ~150 ms o más
```

Mira el salto: ir a la red es **un millón de veces más lento** que leer de memoria. Por eso un bucle que hace una petición por iteración es veneno, y por eso cachear ([capítulo 09](09-cache.md)) tiene tanto sentido. La red es el cuello de botella, casi siempre.

### El waterfall: peticiones que se encadenan

Cuando una petición **necesita el resultado de la anterior** para arrancar, no pueden correr a la vez. Se apilan como una cascada (_waterfall_). Cinco peticiones dependientes a 150 ms son 750 ms, midas como midas.

La pregunta que lo desmonta:

> ¿Estas peticiones de verdad dependen unas de otras, o las encadené por costumbre?

El tiempo, el recinto y las atracciones cercanas no dependían entre sí: podían pedirse **en paralelo**. Y mejor aún: podían pedirse **todas juntas en una sola llamada** a un endpoint que las componga. Ahí entra el [BFF del capítulo 03](03-bff-vs-servicios.md): un endpoint a medida de la pantalla que hace el trabajo pesado del lado del servidor, donde las llamadas internas cuestan 0,5 ms, y te devuelve todo en **un único viaje** de 150 ms.

### Cada petición es un viaje: minimiza los viajes

La regla práctica: **el número de idas y vueltas (round trips) importa más que el tamaño de cada una**. Diez peticiones de 1 KB son más lentas que una de 10 KB, porque pagas la latencia diez veces. De aquí salen las herramientas que ya conoces de otros capítulos:

- **Un BFF** que compone varias fuentes en una respuesta ([capítulo 03](03-bff-vs-servicios.md)).
- **GraphQL**, donde el cliente pide en una query todo lo que la pantalla necesita ([capítulo 04](04-diseno-api.md)).
- **Paralelizar** lo que es independiente (`Promise.all`) en vez de encadenarlo.

### El tamaño del payload también se paga

En una conexión móvil, mandar 2 MB de JSON "por si acaso" se nota. Aquí se cruza con el [over-fetching del capítulo 04](04-diseno-api.md): cada campo que mandas de más es ancho de banda que el móvil del visitante tiene que tragar. Recorta en el servidor lo que la pantalla no usa.

### La red falla, y no es instantánea: diséñalo

En `localhost` la red nunca falla. En el mundo real, **falla**: se cae, se corta a la mitad, llega tarde. Esto es un anticipo de [los distribuidos del capítulo 14](14-distribuidos.md), pero la consecuencia para tu UI es de hoy: toda petición necesita un **timeout** (no esperes para siempre), un **estado de carga** honesto y un **camino de error**. "Funciona en mi máquina" casi siempre significa "funciona sin latencia y sin fallos", que es justo lo que no vas a tener.

---

## Ejemplo real

La pantalla de detalle, resuelta. Colapsamos el waterfall en un único viaje desde el cliente.

**Mal** — cinco viajes encadenados desde el navegador (lo del problema):

```tsx
// CLIENTE: 5 round trips, cada uno espera al anterior. ~750 ms de red en 4G.
const visit = await api.get(`/visits/${visitId}`);
const visitor = await api.get(`/visitors/${visit.visitorId}`);
const enclosure = await api.get(`/enclosures/${visit.enclosureId}`);
const weather = await api.get(`/weather?date=${visit.slot}`);
const nearby = await api.get(`/enclosures/${visit.enclosureId}/nearby`);
```

**Bien** — un BFF compone la pantalla; las llamadas internas vuelan, el cliente hace UN viaje:

```ts
// BFF — territorio del servidor, donde cada llamada interna cuesta ~0,5 ms.
// GET /screens/visit/:id
async function visitScreen(req: Request, res: Response) {
  const visit = await visits.find(req.params.id);

  // Lo que NO depende entre sí, en paralelo: no encadenamos por costumbre.
  const [visitor, enclosure, weather] = await Promise.all([
    visitors.find(visit.visitorId),
    enclosures.find(visit.enclosureId),
    weatherFor(visit.slot),
  ]);
  const nearby = await enclosures.nearby(enclosure.id);

  // Recortamos: la pantalla no necesita el visitante entero (capítulo 04 y 08).
  res.json({
    visit,
    visitor: pick(visitor, ["id", "name", "ticketType"]),
    enclosure,
    weather,
    nearby,
  });
}
```

```tsx
// CLIENTE: un solo viaje. ~150 ms de red en lugar de ~750.
async function loadVisitScreen(visitId: string) {
  return api.get(`/screens/visit/${visitId}`);
}
```

Mira el diagrama. Arriba, el navegador paga la latencia cinco veces. Abajo, la paga una sola vez y el trabajo pesado ocurre donde la red es casi gratis:

```mermaid
sequenceDiagram
    autonumber
    box rgb(60,30,30) ❌ Waterfall desde el cliente (~750 ms)
        participant C1 as Navegador (4G)
        participant S1 as API
    end
    C1->>S1: GET /visits/:id
    S1-->>C1: visit (150 ms)
    C1->>S1: GET /visitors/:id
    S1-->>C1: visitor (150 ms)
    C1->>S1: GET /enclosures/:id
    S1-->>C1: enclosure (150 ms)
    C1->>S1: GET /weather
    S1-->>C1: weather (150 ms)
    C1->>S1: GET /nearby
    S1-->>C1: nearby (150 ms)

    box rgb(30,50,30) ✅ Un viaje al BFF (~150 ms)
        participant C2 as Navegador (4G)
        participant BFF as BFF
    end
    C2->>BFF: GET /screens/visit/:id
    activate BFF
    Note over BFF: compone visit + visitor + enclosure<br/>+ weather + nearby (internas: ~0,5 ms)
    BFF-->>C2: pantalla completa (150 ms)
    deactivate BFF
```

El visitante pasó de mirar la rueda girar más de un segundo a ver la pantalla casi al instante. No optimizaste el código: redujiste **los viajes**. Eso es pensar en la red.

---

## Anti-patrones

### 🚫 El waterfall de peticiones dependientes desde el cliente

Encadenar `await` tras `await` cuando muchas de esas llamadas no dependían entre sí. Pagas la latencia una vez por petición. Paraleliza lo independiente, o compón en un BFF y haz un solo viaje.

### 🚫 Confundir latencia con ancho de banda

"La app va lenta, pediremos más ancho de banda." Si tu problema es el número de round trips, más tubería no hace nada. Mide primero: ¿muchas peticiones pequeñas (latencia) o pocas pero enormes (ancho de banda)?

### 🚫 Desarrollar como si la red fuera `localhost`

Asumir que llamar al servidor es instantáneo y nunca falla. Prueba con el throttling de las DevTools en "Slow 4G". Lo que en local es imperceptible, ahí se convierte en la experiencia real de tu usuario.

### 🚫 Mandar payloads enormes "por si acaso"

Devolver el objeto entero con cien campos cuando la pantalla usa cinco. En móvil, cada byte de más es tiempo de más. Recorta en el servidor ([capítulo 04](04-diseno-api.md)).

### 🚫 No paralelizar lo independiente

Tener tres llamadas que no dependen entre sí y aun así lanzarlas en serie. `Promise.all` existe para esto. Encadenar solo lo que de verdad necesita el resultado anterior.

---

## Preguntas que deberías hacerte

- **¿Cuántos viajes a la red hace esta pantalla?** Cada uno cuesta latencia. ¿Puedo reducirlos a uno?
- **¿Estas peticiones dependen de verdad unas de otras, o las encadené por costumbre?** Lo independiente va en paralelo.
- **¿Mi problema es latencia (muchas llamadas) o ancho de banda (cargas enormes)?** La solución es distinta para cada uno.
- **¿Probé con la red ralentizada?** En "Slow 4G" verás lo que vive tu usuario, no lo que vives tú en `localhost`.
- **¿Esta respuesta lleva campos que la pantalla no usa?** Es ancho de banda tirado en el móvil ajeno.
- **¿Qué hace mi UI si esta petición tarda 5 segundos o nunca vuelve?** Si no tienes respuesta, te falta timeout y estado de error.

---

## Recursos recomendados

- **"Latency Numbers Every Programmer Should Know"** — la tabla clásica (de Jeff Dean / Peter Norvig) con los órdenes de magnitud. Tenla a mano hasta que los interiorices.
- **"High Performance Browser Networking"** — Ilya Grigorik. Gratis online. Cómo funcionan de verdad TCP, TLS, HTTP y la red móvil. La biblia de por qué tu app va lenta.
- **Chrome DevTools: Network throttling y la pestaña Network** — tu laboratorio para ver waterfalls y simular la red de tu usuario real.
- **Capítulo [03 · Backend de servicios vs BFF](03-bff-vs-servicios.md)** — la herramienta para componer varias fuentes en un solo viaje.
- **Capítulo [09 · Caché](09-cache.md)** — la otra gran arma contra la latencia: no vuelvas a pedir lo que ya sabes.
- **Capítulo [14 · Sistemas distribuidos](14-distribuidos.md)** — por qué la red, además de lenta, es poco fiable, y qué hacer al respecto.
