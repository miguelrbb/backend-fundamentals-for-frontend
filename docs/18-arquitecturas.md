# 18 · Arquitecturas

> ¿Por qué debería importarme cómo está organizado el backend?

---

## Problema

Estás en una reunión de arranque. El equipo de backend, con energía, anuncia el plan: _"Vamos a microservicios. Un servicio para visitantes, otro para reservas, otro para entradas, otro para recintos, otro para pagos, otro para notificaciones."_ Suena moderno, suena a Netflix, todo el mundo asiente. Tú, como frontend, asientes también: la arquitectura del backend es cosa suya, ¿no?

Tres meses después estás montando la pantalla de inicio de la app, la más importante, la que ve el visitante al abrir. Necesita: sus datos, su próxima reserva, el recinto de esa reserva, el estado de su entrada y sus notificaciones. Y descubres, con horror, que eso son **cinco servicios distintos**, cada uno con su endpoint, su forma, su latencia. Tu pantalla de inicio hace cinco llamadas, encadenadas porque unas dependen de otras, sobre la 4G del visitante. El waterfall del [capítulo 10](10-latencia.md) en estado puro. La pantalla tarda dos segundos en aparecer.

Vas a quejarte y la respuesta es: _"eso es problema del front, nosotros exponemos servicios limpios"_. Y ahí está el malentendido que te va a perseguir toda tu carrera: **la arquitectura del backend NO es invisible para ti**. Cómo esté cortado el sistema por dentro determina cuántas llamadas haces, cuánta latencia comes, qué falla y cómo, y cuánto duele construir cada pantalla. No necesitas diseñar la arquitectura del backend. Pero necesitas **entenderla**, porque vives en su frontera y pagas sus decisiones. Este capítulo va de eso: las grandes formas de organizar un backend, qué te dan y qué te cobran a ti.

---

## Conceptos clave

### El monolito: todo en una sola pieza

El punto de partida, y el que casi todo el mundo desprecia injustamente. Un **monolito** es una sola aplicación desplegable: todo el código —visitantes, reservas, pagos— vive junto, se despliega junto, comparte una base de datos.

```text
        ┌─────────────────────────────┐
        │         MONOLITO            │
        │  visitantes · reservas ·    │
        │  entradas · pagos · …       │
        │      (un solo deploy)       │
        └──────────────┬──────────────┘
                       │
                  Base de datos
```

Y aquí va lo que nadie te dice en la reunión molona: para ti, frontend, **el monolito suele ser un sueño**. Tu pantalla de inicio es **una sola llamada** a **un solo sitio**, que por dentro junta todo lo que necesitas sin pagar red entre piezas (sus "llamadas internas" cuestan 0,5 ms, no 150). Sin waterfall, sin cinco latencias, sin cinco posibles fallos. El monolito tiene problemas reales —escala como un bloque, un equipo grande se pisa, un fallo puede tumbarlo entero— pero "anticuado" no es uno de ellos. La mayoría de los proyectos del mundo viven felices en un monolito, y deberían.

### Microservicios: muchas piezas pequeñas e independientes

Los **microservicios** parten ese bloque en servicios pequeños, cada uno dueño de un dominio, desplegable por separado, con su propia base de datos, comunicándose por red.

```text
   ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐
   │visitantes│  │ reservas │  │  pagos   │  │notificac.│   ← cada uno: su deploy, su BD
   └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘
        └─────── red entre ellos (lenta, falible) ──────┘
```

¿Qué ganan? Equipos que despliegan sin pisarse, escalar solo la pieza que lo necesita (pagos en hora punta), un fallo aislado que no tumba el resto. ¿Qué cuestan? **Todo lo de los capítulos 10 y 14 se multiplica**: lo que en el monolito era una llamada a memoria ahora es una llamada de red, con su latencia, su fallo parcial, su consistencia eventual. La complejidad no desaparece: **se muda del código a la red**, que es el peor sitio para tenerla. Para ti, microservicios mal cortados significan exactamente tu pantalla de inicio con cinco llamadas.

### El coste oculto: la complejidad se muda a la red

Esta es la idea que tienes que llevarte aunque olvides todo lo demás. En un monolito, que el módulo de reservas hable con el de recintos es una llamada a función: instantánea, fiable, transaccional. En microservicios, esa misma conversación es una petición HTTP: lenta ([cap. 10](10-latencia.md)), que puede fallar a la mitad ([cap. 14](14-distribuidos.md)), sin transacción que la proteja. No has eliminado la complejidad de coordinar piezas: la has puesto en el cable. Por eso los microservicios **no son "el siguiente nivel" ni una mejora automática**: son un intercambio que tiene sentido a cierta escala de equipo y de carga, y que por debajo de esa escala solo te trae dolor sin las ventajas.

### El BFF: tu defensa contra un backend troceado

¿Recuerdas tu pantalla de inicio con cinco llamadas? La solución ya la conoces del [capítulo 03](03-bff-vs-servicios.md), y aquí se ve **por qué existe**. Un **BFF** (Backend For Frontend) es una capa que se pone delante de los microservicios y compone, del lado del servidor —donde las llamadas internas son baratas—, todo lo que tu pantalla necesita en **un solo viaje**.

```text
   App  →  BFF  →  { visitantes, reservas, recintos, entradas, notificaciones }
        (1 viaje)      (el BFF hace las 5 llamadas internas, rápidas y cercanas)
```

El BFF es, en buena parte, **la cura que el frontend pone a la fragmentación del backend**. Si el sistema es de microservicios, casi seguro quieres un BFF entre ellos y tú. Sin él, cada pantalla carga con la geografía interna del backend, que no es tu problema y no debería serlo.

### Serverless: ni servidor que gestionar ni servidor que pagar parado

Una tercera forma que te vas a cruzar. **Serverless** (funciones como servicio, tipo AWS Lambda) lleva el trocear al extremo: no despliegas un servicio que está siempre encendido, sino **funciones** que se ejecutan solo cuando llega una petición y desaparecen. Pagas por ejecución, escala solo, no gestionas máquinas. El precio que te toca conocer como frontend es el **cold start**: si una función llevaba rato sin usarse, la primera petición espera a que "arranque" (cientos de milisegundos), que tu UI nota como un pico de latencia raro y ocasional. Muchos BFFs hoy viven en serverless.

### La ley de Conway: el sistema imita a la organización

Un principio que explica más de lo que parece: _"las organizaciones diseñan sistemas que copian su estructura de comunicación"_. Si hay cinco equipos de backend, tiende a haber cinco servicios. Si hay uno, un monolito. Para ti esto no es trivia: **la forma de la API que consumes refleja el organigrama del backend**, no necesariamente las necesidades de tu pantalla. Por eso a veces los endpoints están cortados de una forma que a ti te resulta incómoda: están cortados según quién los mantiene, no según cómo se usan. El BFF, de nuevo, es donde reconcilias esa diferencia.

### Micro-frontends: la moda, y cuándo NO

Lo mismo que los microservicios hicieron al backend, los **micro-frontends** lo proponen para el front: trocear la UI en piezas que distintos equipos despliegan por separado. Y aquí, como senior, te freno: traen **los mismos costes** (complejidad de integración, versiones, peso duplicado, coherencia visual difícil) y **solo se justifican a la misma escala** —varios equipos grandes pisándose en un mismo front—. Para la enorme mayoría de las apps, un micro-frontend es resolver con un transplante de órganos un dolor de cabeza. La misma regla que el backend: no adoptes la arquitectura distribuida hasta que el dolor de **no** tenerla supere al dolor de tenerla.

### La regla que lo gobierna todo: empieza simple

El hilo que une todo el capítulo, y la lección que más juniors ignoran: **la complejidad se gana, no se elige de entrada**. Casi ningún proyecto empieza necesitando microservicios. Empieza necesitando salir, validar la idea, tener usuarios. El monolito (idealmente un **monolito modular**: bien organizado por dentro, fácil de partir el día que de verdad haga falta) es el punto de partida correcto el 90% de las veces. Los microservicios son la respuesta a un problema de **escala de equipo y carga** que la mayoría no tiene todavía, y adoptarlos antes de tenerlo es comprarte todos los costes sin ninguno de los beneficios.

---

## Ejemplo real

La pantalla de inicio del visitante, sobre un backend de microservicios, resuelta como debe: el BFF absorbe la fragmentación y tu cliente hace un solo viaje.

**Mal** — el cliente carga con la geografía interna del backend:

```tsx
// CLIENTE contra microservicios crudos: 5 viajes, varios encadenados, sobre 4G. ~1-2s.
async function loadHome(userId: string) {
  const visitor = await api.get(`/visitor-service/visitors/${userId}`);
  const reservation = await api.get(`/booking-service/reservations?user=${userId}`);
  const enclosure = await api.get(`/enclosure-service/enclosures/${reservation.enclosureId}`);
  const ticket = await api.get(`/ticket-service/tickets?reservation=${reservation.id}`);
  const notes = await api.get(`/notif-service/notifications?user=${userId}`);
  // 5 latencias, 5 posibles fallos parciales, y tu pantalla conoce la topología del backend.
}
```

**Bien** — un BFF compone; el cliente ni se entera de cuántos servicios hay detrás:

```ts
// BFF — vive cerca de los servicios, sus llamadas internas cuestan ~0,5 ms, no 150.
// GET /home/:userId
async function home(req, res) {
  const visitor = await visitorService.get(req.params.userId);
  const reservation = await bookingService.nextFor(req.params.userId);

  // lo independiente, en paralelo (capítulo 10): no encadenamos por costumbre
  const [enclosure, ticket, notes] = await Promise.all([
    enclosureService.get(reservation.enclosureId),
    ticketService.forReservation(reservation.id),
    notifService.forUser(req.params.userId),
  ]);

  res.json({ visitor, reservation, enclosure, ticket, notes }); // la pantalla, en una respuesta
}
```

```tsx
// CLIENTE: un viaje. No sabe ni le importa que detrás haya 5 microservicios.
async function loadHome(userId: string) {
  return api.get(`/home/${userId}`);
}
```

```mermaid
flowchart LR
    subgraph cliente["❌ Cliente contra microservicios"]
        A["App"] -->|5 viajes en 4G| B["5 servicios"]
    end
    subgraph bff["✅ Cliente contra un BFF"]
        C["App"] -->|1 viaje| D["BFF"]
        D -->|llamadas internas<br/>rápidas y cercanas| E["5 servicios"]
    end
```

La arquitectura del backend no cambió: siguen siendo cinco microservicios, con sus razones organizativas (la ley de Conway en acción). Lo que cambió es que **dejaste de cargar tú con esa fragmentación**. El BFF la absorbió, y tu pantalla de inicio volvió a ser un solo viaje rápido. Entender la arquitectura del backend no te convirtió en arquitecto de backend: te convirtió en un frontend que sabe dónde poner la defensa.

---

## Anti-patrones

### 🚫 Creer que la arquitectura del backend no te afecta

"Eso es cosa de backend." Cómo esté cortado el sistema determina cuántas llamadas haces, cuánta latencia comes y qué falla. Vives en su frontera; ignorarla es construir pantallas lentas sin entender por qué.

### 🚫 Cargo-cult de microservicios

Adoptar microservicios "porque es lo moderno" o "porque lo hace Netflix", sin la escala de equipo y carga que los justifica. Te compras toda la complejidad de la red —latencia, fallo parcial, consistencia eventual— sin ninguno de los beneficios. La mayoría de los proyectos quieren un monolito modular.

### 🚫 Consumir microservicios crudos desde el cliente

Dejar que cada pantalla haga cinco llamadas a cinco servicios y encadene sus latencias y sus fallos. Pones un BFF delante. Si el backend está fragmentado, componer es trabajo del servidor, no del navegador del visitante.

### 🚫 Despreciar el monolito por "anticuado"

Asumir que un monolito es deuda técnica y los microservicios son la meta. Para el frontend, el monolito suele ser mejor: una llamada, un sitio, sin red entre piezas. "Simple" no es "atrasado".

### 🚫 Adoptar micro-frontends sin la escala que los pide

Trocear el front en micro-frontends por modernidad. Traen los mismos costes que los microservicios y solo valen con varios equipos grandes pisándose. Para casi todas las apps, son un transplante para curar un dolor de cabeza.

### 🚫 Empezar complejo "por si crecemos"

Montar arquitectura distribuida desde el día uno para un producto que aún no tiene usuarios. La complejidad se gana cuando el dolor de no tenerla aparece. Empieza simple; parte el monolito el día que de verdad duela, no antes.

---

## Preguntas que deberías hacerte

- **¿Cuántos servicios distintos toca esta pantalla?** Si son varios y encadenados, tienes un waterfall, y probablemente te falta un BFF.
- **¿Mi cliente conoce la topología interna del backend?** Si tus URLs llevan `visitor-service`, `booking-service`..., la fragmentación se ha colado hasta el navegador. Escóndela tras un BFF.
- **Esta arquitectura, ¿resuelve un problema real de escala o es moda?** Microservicios y micro-frontends se ganan con el dolor; no se eligen por modernidad.
- **¿Qué pasa cuando uno de los servicios que toca mi pantalla falla?** En distribuido, el fallo parcial es la norma: tu UI necesita un plan por cada pieza.
- **¿La forma de esta API responde a mi pantalla o al organigrama del backend?** La ley de Conway dice que casi siempre a lo segundo; el BFF es donde lo reconcilias.
- **¿De verdad necesito trocear, o estoy comprando complejidad antes de tiempo?** Empieza simple. La complejidad distribuida es un coste, no un logro.

---

## Recursos recomendados

- **"Building Microservices"** — Sam Newman (O'Reilly). La referencia honesta: no solo cómo, sino **cuándo** y, sobre todo, cuándo **no**. Lee también su "Monolith to Microservices".
- **"MonolithFirst"** — Martin Fowler. El ensayo que defiende empezar por el monolito y partirlo solo cuando duele. Corto y muy aplicable.
- **"Micro Frontends"** — martinfowler.com. La explicación equilibrada de qué son, qué cuestan y la escala a la que se justifican.
- **La ley de Conway (Conway's Law)** — el artículo original y sus relecturas modernas ("Inverse Conway Maneuver"). Explica por qué tus endpoints tienen la forma que tienen.
- **Capítulo [03 · Backend de servicios vs BFF](03-bff-vs-servicios.md)** — el BFF en profundidad: tu principal herramienta contra un backend fragmentado.
- **Capítulo [14 · Sistemas distribuidos](14-distribuidos.md)** — todo lo que se multiplica cuando partes un monolito en servicios que hablan por red.
- **Capítulo [10 · Latencia y coste de red](10-latencia.md)** — por qué cada servicio extra que tu pantalla toca es otra latencia que paga el usuario.
