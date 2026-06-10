# 19 · Anti-patrones

> ¿Cuáles son los errores de backend que el frontend repite una y otra vez?

---

## Problema

Has llegado hasta aquí, y a estas alturas ya intuyes algo: casi todos los desastres que hemos visto —el cobro duplicado, el precio manipulado, la pantalla que muestra datos rancios, el waterfall de cinco llamadas— **no eran bugs de código**. Eran bugs de **modelo mental**. Alguien asumió algo falso sobre cómo funciona el backend, y el código, correctísimo, construyó encima de esa mentira.

Ese es el patrón que une todo este libro. Los antipatrones de backend que comete el frontend no son cuarenta errores distintos: son **un puñado de creencias falsas** que se disfrazan de cuarenta formas. "El cliente es de fiar." "La red es gratis e instantánea." "Mi copia es la verdad." "Esto lo resuelvo yo a mano." Cada una parece razonable de día, en `localhost`, con datos de prueba. Y cada una te explota de noche, en producción, en el dispositivo de un usuario real.

Este capítulo es el espejo. No trae conceptos nuevos: recoge los errores que ya hemos ido nombrando y los agrupa por su **creencia raíz**, para que aprendas a olerlos antes de cometerlos. Porque un antipatrón que sabes nombrar es un antipatrón que ya no repites. Y reconocer la creencia falsa que hay debajo vale más que memorizar cien reglas: te deja detectar el error número ciento uno, el que este libro no llegó a contarte.

---

## Conceptos clave

Cuatro creencias falsas. De ellas sale casi todo lo demás.

### Creencia falsa nº1: "el cliente es de fiar"

La madre de todos los agujeros de seguridad. El cliente —tu JavaScript, corriendo en el navegador del usuario— está en **territorio enemigo**: cualquiera puede leerlo, modificarlo y saltárselo ([capítulo 08](08-seguridad-cliente.md)). De esta creencia nacen:

- **Validar solo en el cliente.** La validación del front es UX, no seguridad. Si el servidor no revalida, un `curl` se salta tu formulario entero. La validación de verdad vive en el backend ([capítulo 02](02-responsabilidades.md)).
- **Calcular en el cliente lo que importa.** El precio, el descuento, los permisos. Si el total lo calcula el navegador y el servidor lo acepta, el usuario edita el JSON y paga lo que quiere. Los números que valen los calcula y los firma el backend.
- **Guardar secretos en el front.** Una API key, un secreto de pago, lógica "oculta" en el bundle. No hay nada oculto en el cliente: todo se inspecciona. Los secretos viven en el servidor.
- **Confiar en lo que entra por la frontera.** Toda entrada externa —incluida la respuesta de tu propio backend— se valida en el borde ([capítulo 16](16-contratos.md)). El cliente propone; el servidor dispone.

### Creencia falsa nº2: "la red es gratis, instantánea y fiable"

El **modelo mental de localhost**, donde llamar al servidor cuesta 3 ms y nunca falla. De aquí salen:

- **El waterfall de peticiones** encadenadas que no dependían entre sí. Cada una paga la latencia entera ([capítulo 10](10-latencia.md)). Paraleliza lo independiente o compón en un BFF.
- **Tratar un error de red como "no pasó nada"** y reintentar a ciegas. Un fallo de red es el tercer estado, el "no sé": reintentar sin idempotencia duplica cobros y reservas ([capítulo 14](14-distribuidos.md)).
- **No tener timeout, ni estado de carga honesto, ni camino de error.** En `localhost` la petición siempre vuelve rápido. En 4G, no. Cada llamada necesita un plan para "tarda mucho" y para "nunca vuelve".
- **Mandar payloads enormes "por si acaso"** y archivos como base64 dentro del JSON ([capítulo 17](17-archivos-blobs.md)). En el móvil del usuario, cada byte de más se paga.

### Creencia falsa nº3: "mi copia local es la verdad"

Olvidar que el cliente nunca trabaja con la verdad, sino con una **copia que envejece** ([capítulo 13](13-sincronizacion.md)). De aquí:

- **Tratar el estado del cliente como fuente de verdad**, operando sobre él sin contrastarlo, hasta que muestra algo que ya cambió en el servidor (la reserva "confirmada" que se canceló en otra pantalla).
- **Update optimista sin rollback.** Pintar el cambio al instante y no tener plan para cuando el servidor lo rechaza. Le confirmaste al usuario una mentira con buena cara.
- **Mutar y olvidar invalidar** lo que el cambio deja rancio. Cancelas la reserva, refrescas el detalle, y el contador del header sigue mintiendo. Una acción casi nunca toca una sola copia.
- **Confundir estado de servidor con estado de UI.** La reserva (copia del servidor, necesita sincronización) y "el modal está abierto" (estado local puro) no se gestionan igual ([capítulo 02](02-responsabilidades.md)).

### Creencia falsa nº4: "esto lo resuelvo yo a mano"

La soberbia del "ya lo hago yo", reinventando problemas que llevan décadas resueltos. De aquí:

- **Reconstruir un caché de servidor con `useState` + `useEffect`**: fetching, caché, revalidación, reintentos, deduplicación... a mano, con bugs que React Query o SWR ya pagaron por ti ([capítulo 13](13-sincronizacion.md)).
- **Inventar tu propia autenticación o tu propio cifrado.** La criptografía y la auth mal hechas son peor que no tenerlas ([capítulo 07](07-auth.md)). Usa lo estándar y probado.
- **Escribir a mano los tipos de las respuestas** en lugar de generarlos desde el contrato, hasta que el backend cambia y tus tipos mienten ([capítulo 16](16-contratos.md)).
- **Adoptar complejidad que no necesitas:** microservicios, micro-frontends, arquitectura distribuida "por si crecemos", comprando todos los costes sin ninguno de los beneficios ([capítulo 18](18-arquitecturas.md)).

---

## Ejemplo real

Un solo flujo —comprar la entrada al parque— concentrando las cuatro creencias falsas, y luego corregido. Mira cuántos antipatrones caben en veinte líneas inocentes.

**Mal** — las cuatro mentiras, juntas:

```tsx
function Checkout({ ticket }: { ticket: Ticket }) {
  // Creencia nº1: el precio lo calcula y "decide" el cliente. Manipulable.
  const total = ticket.basePrice * (1 - discountFromUI);

  async function pay() {
    // Creencia nº3: asumimos éxito y damos por hecho que el estado local es la verdad.
    setStatus("paid");
    try {
      // Creencia nº2: sin timeout, y si la red falla a la mitad, reintentamos a ciegas.
      await fetch("/api/pay", {
        method: "POST",
        body: JSON.stringify({ ticketId: ticket.id, total }), // el cliente manda el total 🚩
      });
    } catch {
      await fetch("/api/pay", { method: "POST", body: JSON.stringify({ ticketId: ticket.id, total }) });
      // ↑ reintento sin idempotencia: acabamos de arriesgarnos a un cobro doble
    }
    // Creencia nº4: ni librería de datos, ni invalidación; el contador de entradas quedará rancio.
  }
}
```

**Bien** — las cuatro creencias, desmontadas:

```tsx
function Checkout({ ticketId }: { ticketId: string }) {
  const buy = useBuyTicket(); // librería de datos: caché, reintento e invalidación resueltos (nº4)

  async function pay() {
    // nº1: NO mandamos el precio. El servidor lo calcula y lo firma; el cliente no decide dinero.
    // nº2 + nº3: update optimista CON rollback, idempotencia y timeout viven dentro del hook.
    buy.mutate(ticketId, {
      onError: () => toast.error("No se pudo completar la compra."), // el camino de error existe
    });
  }

  return <button onClick={pay} disabled={buy.isPending}>Comprar entrada</button>;
}
```

```ts
// SERVIDOR: aquí vive la verdad. Calcula el precio, protege el cobro con idempotencia.
async function pay(req, res) {
  const ticket = await tickets.find(req.body.ticketId);
  const total = pricing.compute(ticket, req.user); // nº1: el total lo decide el backend, no el body

  const key = req.header("Idempotency-Key");        // nº2: reintento seguro
  if (await idempotency.seen(key)) return res.json(await idempotency.result(key));

  const charge = await payments.charge(total, { user: req.user });
  await idempotency.save(key, charge);
  res.status(201).json(charge);
}
```

```mermaid
flowchart TD
    A["Flujo de compra"] --> B{¿Qué creencia gobierna?}
    B -->|"❌ las 4 mentiras"| C["precio del cliente · sin idempotencia<br/>copia = verdad · todo a mano"]
    C --> D["💥 precio manipulado, cobro doble,<br/>UI rancia, bugs de sincronía"]
    B -->|"✅ las 4 desmontadas"| E["precio del servidor · idempotencia<br/>optimista+rollback · librería de datos"]
    E --> F["una compra, un cobro,<br/>UI honesta, código que duerme tranquilo"]
```

El código "malo" no tiene un solo error de sintaxis. Compila, pasa en tu máquina, demo perfecta. Lo que tiene mal es el **modelo mental**: confió en el cliente, en la red, en su copia y en sí mismo. Corregirlo no fue escribir más código —de hecho, el bueno es más corto—: fue dejar de creer cuatro cosas falsas. **Ese** es el trabajo.

---

## Anti-patrones

Un catálogo de bolsillo. Cada uno enlaza a la creencia raíz de la que nace.

### 🚫 Poner la lógica de negocio y la seguridad en el cliente

Validar, calcular precios, decidir permisos solo en el front. Territorio enemigo (nº1). El cliente propone; el servidor valida, calcula y dispone.

### 🚫 Guardar secretos en el bundle

API keys, tokens, lógica "oculta" en el JavaScript del navegador. No hay nada oculto en el cliente (nº1). Al servidor.

### 🚫 Desarrollar como si la red fuera localhost

Sin latencia, sin fallos, sin timeouts, encadenando peticiones independientes (nº2). Prueba en "Slow 4G" y diseña para el tercer estado.

### 🚫 Reintentar a ciegas lo no idempotente

Tratar un error de red como "no pasó nada" y repetir un cobro sin clave de idempotencia (nº2). Duplicas dinero y reservas.

### 🚫 Tratar tu estado local como la fuente de verdad

Operar sobre la copia sin contrastarla, hasta mostrar lo que ya cambió (nº3). Tu copia envejece; la verdad vive en el backend.

### 🚫 Update optimista sin rollback, y mutar sin invalidar

Pintar el cambio y no tener plan si el servidor dice que no; refrescar una copia y dejar rancias las otras (nº3). Pregúntate siempre qué más quedó stale.

### 🚫 Reinventar lo ya resuelto

Caché de servidor a mano con `useEffect`, tu propia auth, tu propio cifrado, tus tipos escritos a ojo (nº4). Usa lo estándar y probado; tus bugs ya los pagó otro.

### 🚫 Adoptar complejidad que no necesitas

Microservicios o micro-frontends "por modernidad", arquitectura distribuida sin la escala que la pide (nº4). La complejidad se gana con el dolor, no se elige de entrada.

### 🚫 Mandar archivos como datos

Base64 en el JSON, el blob a través de tu servidor, guardado en la base de datos (nº2 + error de categoría). Los archivos tienen su propia tubería ([capítulo 17](17-archivos-blobs.md)).

### 🚫 Volar a ciegas en producción

Sin logs estructurados, sin trace-id, sin captura de errores de cliente (nº2 + nº4). Cuando algo falla, "no consigo reproducirlo" es la confesión de un sistema que no puedes observar ([capítulo 15](15-observabilidad.md)).

---

## Preguntas que deberías hacerte

- **¿Qué creencia hay debajo de esta línea de código?** Si descansa en "el cliente es de fiar", "la red es gratis", "mi copia es la verdad" o "ya lo hago yo a mano", tienes un antipatrón disfrazado.
- **Si un atacante edita este JavaScript y este JSON, ¿qué consigue?** Si la respuesta te incomoda, la seguridad está del lado equivocado.
- **¿Esto funciona porque está bien, o porque estoy en localhost con datos de prueba?** Casi todos estos errores son invisibles en tu máquina y obvios en producción.
- **¿Estoy reinventando algo que una librería madura ya resuelve?** La caché, la auth, el cifrado y los tipos del contrato casi nunca son tu trabajo.
- **¿Sabría nombrar el error que estoy a punto de cometer?** Un antipatrón con nombre es uno que ya no repites.

---

## Recursos recomendados

- **"The Twelve-Factor App"** — el checklist clásico de cómo NO construir aplicaciones modernas. Muchos de estos antipatrones aparecen ahí, nombrados desde el otro lado.
- **OWASP Top Ten** — el catálogo de referencia de los fallos de seguridad más comunes. La creencia nº1 ("el cliente es de fiar") los explica casi todos.
- **"A List of Postmortems" (danluu.com)** — casos reales de empresas grandes donde una de estas creencias falsas tumbó el sistema. Aprender de los muertos ajenos sale barato.
- **Releer este libro con ojo crítico** — vuelve a tus propios proyectos con los capítulos 02, 08, 10, 13, 14 y 16 en la cabeza. Vas a encontrar antipatrones que escribiste tú. Eso es señal de que estás aprendiendo.
- **Capítulo [02 · Responsabilidades y límites](02-responsabilidades.md)** — la creencia nº1 y nº3 nacen de difuminar la frontera que este capítulo traza.
- **Capítulo [20 · Pensamiento](20-pensamiento.md)** — el cierre: cómo convertir todo esto en una forma de pensar, no en una lista de reglas que memorizar.
