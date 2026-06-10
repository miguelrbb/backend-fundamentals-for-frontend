# 14 · Sistemas distribuidos

> ¿Por qué la red, además de lenta, no es fiable?

---

## Problema

En el [capítulo 10](10-latencia.md) aceptaste que la red es lenta. Ahora viene la parte que de verdad asusta: la red **falla**, y falla de la peor manera posible, **a medias**.

Un visitante compra la entrada al parque desde el móvil. Tu cliente hace el `POST /tickets`, el servidor cobra los 80 € a su tarjeta, crea la entrada... y justo en ese instante el ascensor del visitante entra en un túnel y la conexión se corta. La respuesta nunca llega al móvil. Tu cliente, que esperaba el `201 Created`, salta al `catch` y muestra: _"Algo ha ido mal, inténtalo de nuevo"_.

El visitante, claro, lo intenta de nuevo. Pulsa "Comprar". Segundo `POST /tickets`. Segundo cobro de 80 €. Ahora tiene **dos entradas y un cargo doble**, y un correo a atención al cliente esperándote el lunes.

Mira bien qué pasó, porque es el corazón de todo este capítulo: **la operación sí funcionó**. El servidor cobró y creó la entrada. Lo único que falló fue el viaje de vuelta de la confirmación. Pero desde tu cliente, "el servidor cobró y se perdió la respuesta" y "el servidor nunca recibió nada" se ven **exactamente igual**: un `catch`. No tienes forma de distinguirlos.

Eso es un **fallo parcial**, y es la diferencia brutal entre tu `localhost` y el mundo real. En tu máquina, una función o se ejecuta entera o no se ejecuta: no hay medias tintas. En cuanto hay una red por medio, aparece un tercer estado que no existía: **"no sé qué ha pasado"**. Y diseñar para ese tercer estado es lo que significa pensar en distribuido.

---

## Conceptos clave

### Las falacias de la computación distribuida

Hay una lista clásica de mentiras que todos nos creemos cuando empezamos. Las pongo porque seguramente crees varias ahora mismo:

```text
1. La red es fiable.            → no: se cae a la mitad.
2. La latencia es cero.         → no: cada viaje cuesta (capítulo 10).
3. El ancho de banda es infinito.
4. La red es segura.            → no (capítulo 08).
5. La topología no cambia.
6. Hay un solo administrador.
7. El transporte es gratis.
8. La red es homogénea.
```

No hace falta memorizarlas. Quédate con la número uno, que es la madre de todas: **la red NO es fiable**. Todo lo demás de este capítulo sale de asumir eso en serio en vez de cruzar los dedos.

### El fallo parcial: el tercer estado

En una sola máquina, una operación tiene dos finales: éxito o error. En un sistema distribuido tiene **tres**:

```text
   LOCALHOST                    DISTRIBUIDO
   ─────────                    ───────────
   ✅ éxito                     ✅ éxito (y me enteré)
   ❌ error                     ❌ error (y me enteré)
                                ❓ no sé  (la respuesta se perdió)
```

Ese tercer estado, el `❓`, es el que rompe a la gente. Cuando tu `await` lanza un error de red, **no sabes** si la operación ocurrió. La entrada del visitante puede existir o no. Asumir "falló, no pasó nada" y reintentar a ciegas es justo lo que duplicó el cobro.

### Idempotencia: la propiedad que te salva

Una operación es **idempotente** si ejecutarla una vez o diez veces deja el mismo resultado. Apagar una luz es idempotente: por mucho que pulses "apagar", la luz queda apagada. Pulsar "cobra 80 €" **no** lo es: cada pulsación cobra otra vez.

Esta es la idea más importante del capítulo para ti. Si una operación es idempotente, **reintentar es gratis y seguro**. Si no lo es, reintentar es jugar a la ruleta con la tarjeta del visitante.

Por eso los métodos HTTP tienen una promesa de idempotencia ([capítulo 04](04-diseno-api.md)):

```text
GET, PUT, DELETE  → idempotentes por contrato. Reintenta sin miedo.
POST              → NO idempotente. Reintentar puede duplicar.
```

¿Y cómo haces idempotente un `POST` que cobra? Con una **clave de idempotencia**.

### Claves de idempotencia: cómo hacer seguro el reintento

El cliente genera un identificador único **para esa intención de compra** (no para cada intento) y lo manda en cada `POST`, reintentos incluidos:

```text
Intento 1:  POST /tickets   Idempotency-Key: abc-123  → servidor cobra, guarda "abc-123 → entrada #500"
            (se pierde la respuesta) ❓
Intento 2:  POST /tickets   Idempotency-Key: abc-123  → servidor VE que abc-123 ya existe,
                                                          NO cobra otra vez, devuelve la entrada #500
```

El servidor recuerda qué claves ya procesó. Si ve una repetida, no repite el trabajo: devuelve el resultado de la primera vez. Reintentar deja de dar miedo. Así funciona Stripe, así funciona cualquier pasarela de pago seria. Y la pieza que la genera —una clave estable por intención— **la pones tú, en el cliente**.

### Reintentos con sentido: backoff y jitter

Reintentar está bien, pero **reintentar mal tira el sistema abajo**. Si el servidor va lento porque está saturado y mil clientes reintentan a la vez, cada 100 ms, lo rematas. Es una **tormenta de reintentos** (_retry storm_): el remedio que mata al paciente.

La forma correcta tiene dos ingredientes:

- **Backoff exponencial**: espera cada vez más entre intentos. 1 s, 2 s, 4 s, 8 s... Le das al servidor tiempo de respirar.
- **Jitter** (azar): añade un margen aleatorio a cada espera. Si no, los mil clientes que fallaron a la vez reintentan a la vez, y la estampida se repite sincronizada. El azar los desparrama.

```text
SIN backoff:   ↯↯↯↯↯↯↯↯  (todos a la vez, cada 100ms → rematas al servidor)
CON backoff+jitter:  ↯ ... ↯  ...  ↯  (espaciados y desincronizados → el servidor se recupera)
```

Y una regla de oro: **solo reintenta lo idempotente**. Reintentar un `GET`, sí. Reintentar a ciegas el cobro, no, salvo que lleve clave de idempotencia.

### Circuit breaker: deja de empujar lo que está caído

Si el servicio de pagos lleva veinte peticiones seguidas fallando, la veintiuna también va a fallar. Insistir solo gasta recursos y hace esperar al usuario para nada. Un **circuit breaker** (cortacircuitos) es un patrón que, tras X fallos seguidos, **deja de intentarlo durante un rato** y falla rápido: "el pago no está disponible ahora mismo", al instante, sin colgar treinta segundos. Pasado ese rato, prueba con cuidado a ver si ya se recuperó. Es el mismo fusible de tu casa: salta para proteger el resto de la instalación.

### Consistencia eventual: el dato tarda en cuadrar

En un sistema distribuido, el mismo dato vive **copiado** en varios sitios (réplicas, cachés, regiones). Cuando algo cambia, esas copias no se actualizan todas en el mismo instante: tardan un poco en **converger**. Durante esa ventana, dos lugares pueden darte respuestas distintas. Eso es **consistencia eventual**: "al final todas las copias coincidirán, pero ahora mismo puede que no".

Para ti esto explica fantasmas muy concretos: el visitante compra la entrada y, un segundo después, su lista de entradas todavía no la muestra; o sube una foto de perfil y durante unos segundos sigue viendo la vieja. No es un bug tuyo. Es una copia que aún no convergió. Enlaza directo con el [capítulo 13](13-sincronizacion.md): tu cliente no trabaja con la verdad, trabaja con una copia, y a veces con una copia que **el propio backend** todavía está terminando de cuadrar.

---

## Ejemplo real

El pago del inicio, hecho a prueba de fallos parciales. La clave de idempotencia se genera **una vez por intención de compra**, no por intento, y sobrevive a los reintentos.

```tsx
// CLIENTE: la clave nace con la intención de comprar, no con cada click.
// Si se genera dentro del retry, cada intento tendría una clave distinta → no sirve de nada.
function useBuyTicket() {
  // una clave estable por "esta compra concreta"
  const idempotencyKey = useMemo(() => crypto.randomUUID(), []);

  return async function buy(visitId: string) {
    return retryWithBackoff(() =>
      api.post("/tickets", { visitId }, {
        headers: { "Idempotency-Key": idempotencyKey }, // la MISMA clave en cada reintento
      })
    );
  };
}
```

```ts
// Reintento honesto: backoff exponencial + jitter, y SOLO para lo que es seguro reintentar.
async function retryWithBackoff<T>(fn: () => Promise<T>, max = 4): Promise<T> {
  for (let intento = 0; ; intento++) {
    try {
      return await fn();
    } catch (err) {
      // No reintentes errores de negocio (4xx): "tarjeta rechazada" no mejora reintentando.
      // Reintenta solo fallos de red o 5xx, que sí pueden ser transitorios.
      if (intento >= max || !esTransitorio(err)) throw err;

      const espera = 2 ** intento * 1000; // 1s, 2s, 4s, 8s
      const jitter = Math.random() * 500;  // desincroniza la estampida
      await sleep(espera + jitter);
    }
  }
}
```

```ts
// SERVIDOR: la clave hace el POST idempotente. Aquí muere el cobro doble.
async function createTicket(req: Request, res: Response) {
  const key = req.header("Idempotency-Key");

  const yaProcesada = await idempotencyStore.get(key);
  if (yaProcesada) {
    return res.status(200).json(yaProcesada.result); // ya cobramos: devolvemos lo de la 1ª vez
  }

  const ticket = await payments.charge(req.body); // cobro real, una sola vez
  await idempotencyStore.save(key, { result: ticket });
  res.status(201).json(ticket);
}
```

Ahora repasa el viaje del visitante en el túnel:

```mermaid
sequenceDiagram
    autonumber
    participant C as Móvil (4G inestable)
    participant S as API
    C->>S: POST /tickets · Key: abc-123
    activate S
    Note over S: cobra 80€, crea entrada #500, guarda abc-123
    S--xC: 201 (se pierde en el túnel) ❓
    deactivate S
    Note over C: error de red → reintento con backoff
    C->>S: POST /tickets · Key: abc-123 (misma clave)
    activate S
    Note over S: ¡abc-123 ya existe!<br/>NO cobra de nuevo
    S-->>C: 200 · entrada #500
    deactivate S
    Note over C: una entrada, un cobro. ✅
```

El visitante reintentó, como hace todo el mundo, y aun así pagó una vez y tiene una entrada. No evitaste el fallo de red —no puedes—. Diseñaste para el tercer estado: asumiste que la respuesta podía perderse y dejaste que **reintentar fuera seguro**. Eso es pensar en distribuido.

---

## Anti-patrones

### 🚫 Asumir que un error de red significa "no pasó nada"

El error más caro del capítulo. Un `catch` en una petición de red no te dice que la operación falló: te dice que **no sabes** si ocurrió. Tratar el `❓` como un `❌` y reintentar a ciegas algo no idempotente es exactamente lo que duplica cobros, reservas y correos.

### 🚫 Reintentar operaciones no idempotentes sin clave de idempotencia

Reintentar un `POST` que cobra, reserva o crea, sin una `Idempotency-Key` que lo proteja. Cada reintento es una operación nueva para el servidor. O lo haces idempotente, o no lo reintentas.

### 🚫 Reintentar sin backoff (la tormenta de reintentos)

El bucle que reintenta cada 100 ms para siempre. Cuando el servidor va lento porque está saturado, mil clientes haciendo eso lo rematan. Backoff exponencial **con jitter**, y un número máximo de intentos. Siempre.

### 🚫 Reintentar errores que no son transitorios

Reintentar un `400` (petición mal formada) o un `402` (tarjeta rechazada). Eso no es un fallo pasajero de la red: es un "no" del negocio, y va a decir "no" las cuatro veces. Reintenta fallos de red y `5xx`; los `4xx` (menos `429`) se respetan a la primera.

### 🚫 Esperar consistencia inmediata de un sistema distribuido

Crear una entrada y exigir que aparezca en la lista en el mismo milisegundo, y tratarlo como bug cuando tarda un segundo. Las copias convergen, no se teletransportan. Diséñalo con un update optimista ([capítulo 13](13-sincronizacion.md)) en vez de pelearte con la física.

### 🚫 No poner timeout y esperar para siempre

Una petición sin `timeout` que se queda colgada treinta segundos contra un servidor caído deja al usuario mirando un spinner eterno. Cada llamada necesita un límite de paciencia, y un camino de error cuando se supera ([capítulo 10](10-latencia.md)).

---

## Preguntas que deberías hacerte

- **Si esta petición falla a la mitad, ¿cómo sé si la operación ocurrió o no?** Si la respuesta es "no puedo saberlo", estás ante el tercer estado: diséñalo.
- **¿Esta operación es idempotente?** Si no lo es y voy a permitir reintentos, necesita una clave de idempotencia.
- **¿De dónde sale mi clave de idempotencia?** Tiene que nacer con la intención y sobrevivir a los reintentos, no generarse dentro del retry.
- **Cuando reintento, ¿espero cada vez más y meto azar?** Sin backoff y jitter, tu reintento es un ataque a tu propio servidor.
- **¿Este error es transitorio o definitivo?** Un `5xx` o un fallo de red, reintenta. Un `4xx` de negocio, respétalo.
- **¿Qué ve el usuario mientras el sistema converge?** Si exiges consistencia inmediata, vas a pintar bugs que no existen.

---

## Recursos recomendados

- **"Designing Data-Intensive Applications"** — Martin Kleppmann. El capítulo sobre _Trouble with Distributed Systems_ es exactamente este, en profundidad. Si lees un solo libro de backend en tu vida, que sea este.
- **"Fallacies of Distributed Computing Explained"** — el ensayo clásico que desarma una a una las ocho mentiras. Corto y demoledor.
- **Documentación de idempotencia de Stripe** — la referencia práctica de cómo se implementa una `Idempotency-Key` de verdad, en una pasarela que mueve dinero real.
- **"Exponential Backoff and Jitter"** (AWS Architecture Blog) — por qué el jitter no es un detalle, con gráficas de cómo se desincronizan las estampidas.
- **Capítulo [10 · Latencia y coste de red](10-latencia.md)** — la otra cara de la misma moneda: la red no solo falla, además es lenta.
- **Capítulo [13 · Sincronización cliente-servidor](13-sincronizacion.md)** — qué hace tu UI cuando la copia y la verdad no coinciden, incluida la ventana de consistencia eventual.
