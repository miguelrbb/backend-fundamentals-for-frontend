# 11 · Procesamiento asíncrono

> ¿Por qué no todo es petición-respuesta?

---

## Problema

Volvemos a la reunión de la [introducción](01-introduccion.md), la de la cuarentena. El requisito era: cuando un recinto entra en cuarentena, hay que **avisar** a los visitantes con reserva en esa zona, **reubicarlos** en otra franja y, si no hay franja, **reembolsarles**. Cuatro mil visitantes.

Tú, frontend, montas la pantalla de gestión del guarda. Y piensas en lo que sabes: una petición, una respuesta.

```ts
// El guarda pulsa "Poner en cuarentena"
async function onQuarantine(enclosureId: string) {
  // Una llamada que lo hace TODO y espera a que termine
  const result = await api.quarantineEnclosure(enclosureId);
  showSuccess(result); // ...cuando vuelva
}
```

Y el backend, detrás de ese único `await`, intenta hacerlo todo de corrido: marcar la cuarentena, buscar 4.000 reservas, mandar 4.000 emails, recalcular 4.000 reubicaciones, lanzar los reembolsos que no encajen...

El guarda pulsa el botón. Y espera. La barra de carga gira. Diez segundos. Treinta. El navegador empieza a sospechar que el servidor murió. A los 60 segundos, el _gateway_ corta la conexión con un `504 Gateway Timeout`. El guarda ve un error rojo. ¿Se aplicó la cuarentena? ¿Se mandaron los emails? ¿A cuántos? **Nadie lo sabe.** Y mientras tanto, hay un recinto que debería estar sellado en un estado indeterminado.

El error no es de código. Es de **modelo mental**: metiste un proceso de negocio largo dentro de un único ciclo petición-respuesta, como si el sistema fuera una calculadora que responde al instante. Pero "poner en cuarentena" no es una pregunta con respuesta inmediata. Es **un proceso que se dispara y ocurre con el tiempo**. Y los procesos no se esperan con la barra girando: se disparan, y luego se observan.

---

## Conceptos clave

### Síncrono vs asíncrono: la pregunta que lo decide

- **Síncrono (petición-respuesta)**: pides algo y **esperas** la respuesta antes de seguir. "¿Cuánto cuesta esta entrada?" → respuesta inmediata. Perfecto cuando la operación es rápida y necesitas el resultado _ya_.
- **Asíncrono (dispara y olvida / dispara y observa)**: lanzas una acción que **tardará** o que dispara otras cosas, y **no te quedas esperando** a que todo termine. "Pon esto en cuarentena" → "vale, recibido, lo estoy procesando".

La pregunta que decide cuál usar:

> ¿Quien dispara esto **necesita** el resultado completo para continuar, o solo necesita saber que **se aceptó** y seguir con su vida?

El guarda no necesita esperar a que salgan los 4.000 emails. Necesita saber que **la cuarentena se aceptó** y que el proceso está en marcha. El email número 3.987 le da igual en ese instante. Eso es asíncrono.

### El patrón: aceptar rápido, procesar después

Así se ve la cuarentena bien planteada. La acción se acepta en milisegundos; el trabajo pesado ocurre por detrás:

```
  Guarda pulsa "Cuarentena"
        │
        ▼
  ┌──────────────────┐   marca el recinto en cuarentena (rápido)
  │  BACKEND         │   y ENCOLA el trabajo pesado
  │                  │   → responde 202 Accepted al instante
  └────────┬─────────┘
           │  publica un evento: "enclosure.quarantined"
           ▼
  ┌──────────────────┐   ┌──────────────────┐   ┌──────────────────┐
  │ WORKER: avisar   │   │ WORKER: reubicar │   │ WORKER: reembolsar│
  │ (manda emails)   │   │ (busca franjas)  │   │ (lanza refunds)  │
  └──────────────────┘   └──────────────────┘   └──────────────────┘
       cada uno a su ritmo, reintentando si algo falla
```

El recinto queda sellado **de inmediato** (eso sí es urgente: hay un depredador). El resto —avisos, reubicaciones, reembolsos— ocurre en segundo plano, en _workers_ (procesos que consumen tareas de una cola), cada uno a su ritmo.

### Colas y eventos: el correo del sistema

Dos piezas hacen posible ese "procesar después":

- **Cola de mensajes (message queue)**: una lista de tareas pendientes. El backend deja "manda los emails de la cuarentena del T-Rex" en la cola y sigue. Un worker la recoge cuando puede. Si el worker está saturado, las tareas **esperan en la cola** en vez de perderse. Es un amortiguador.
- **Evento**: un hecho que ya ocurrió, anunciado al sistema. "`enclosure.quarantined`". Quien le interese, reacciona. El que publica el evento **no sabe ni le importa** quién escucha: el servicio de email, el de reubicación y el de reembolsos se suscriben por su cuenta. Eso es desacoplamiento.

La diferencia mental con una llamada directa: una llamada síncrona dice _"servicio de email, manda esto AHORA y dime cuándo terminaste"_ (acoplado, esperas). Un evento dice _"esto pasó; el que quiera, que reaccione"_ (desacoplado, no esperas).

### Consistencia eventual: la verdad llega, pero no instantánea

Si el proceso ocurre por detrás, hay un momento en el que el recinto ya está en cuarentena pero **todavía no se han mandado todos los avisos**. El sistema no está "mal": está en camino a un estado consistente. Eso es **consistencia eventual**: el sistema será consistente _en algún momento_, no en el mismo instante.

Para ti, frontend, esto es enorme, porque cambia lo que tu UI debe mostrar. No puedes pintar "✅ 4.000 visitantes avisados" justo después de pulsar, porque es mentira todavía. Pintas "⏳ Cuarentena activa. Avisando a los visitantes..." y vas reflejando el progreso. Tu UI tiene que saber **representar el 'en proceso'**, no solo el "hecho" y el "error".

### Idempotencia: imprescindible aquí (otra vez)

El [capítulo 04](04-diseno-api.md) introdujo la idempotencia; en el mundo asíncrono deja de ser recomendable y pasa a ser **obligatoria**. ¿Por qué? Porque las colas y los workers **reintentan**. Si un worker se cae a mitad de mandar emails y otro reintenta la tarea, no puedes mandarle el aviso dos veces al mismo visitante ni reembolsarle por duplicado. Cada tarea asíncrona debe poder ejecutarse varias veces con el mismo resultado final. Sin idempotencia, los reintentos —que son la gracia de las colas— se vuelven un generador de duplicados.

### Webhooks: cómo te avisa un sistema externo cuando termina

A veces el proceso lento vive en **otro** sistema. El parque lanza un reembolso al proveedor de pagos, que tarda. En vez de que tu backend pregunte "¿ya está? ¿ya está?" cada segundo (eso es _polling_, lo verás en [12 · Tiempo real](12-tiempo-real.md)), el proveedor te avisa cuando termina con un **webhook**: una petición HTTP que _ellos_ te hacen a _ti_, a una URL que les diste, diciendo "el reembolso `r_123` se completó". Es el patrón asíncrono entre sistemas distintos: no preguntes, que te avisen.

---

## Ejemplo real

La cuarentena, bien resuelta de punta a punta.

**Backend** — acepta rápido, encola el trabajo, responde `202`:

```ts
// POST /enclosures/:id/quarantine
async function quarantine(req: Request, res: Response) {
  const enclosure = await enclosures.find(req.params.id);

  // Lo URGENTE y rápido, síncrono: sellar el recinto. Esto SÍ se espera.
  enclosure.quarantine(req.body.reason);
  await enclosures.save(enclosure);

  // Lo PESADO, asíncrono: publicar el evento y devolver el control.
  await events.publish("enclosure.quarantined", {
    enclosureId: enclosure.id,
    jobId: crypto.randomUUID(), // un id para que el front siga el progreso
  });

  // 202 Accepted: "lo acepté, lo estoy procesando". NO 200 "ya está todo hecho".
  res.status(202).json({ enclosure, jobId });
}
```

**Workers** — cada uno reacciona al evento, a su ritmo, de forma idempotente:

```ts
// Tres suscriptores independientes al MISMO evento. Ninguno bloquea a los otros.
events.on("enclosure.quarantined", async ({ enclosureId, jobId }) => {
  const visitors = await visits.affectedBy(enclosureId);
  for (const v of visitors) {
    await withIdempotency(`notify:${jobId}:${v.id}`, () => mail.notifyQuarantine(v));
  }
});

events.on("enclosure.quarantined", reassignVisitors); // reubicar, en otro worker
events.on("enclosure.quarantined", issueRefundsIfNeeded); // reembolsar, en otro
```

**Frontend** — dispara la acción y **refleja el proceso**, no lo espera entero:

```tsx
function QuarantinePanel({ enclosureId }: { enclosureId: string }) {
  const [jobId, setJobId] = useState<string | null>(null);

  async function onQuarantine() {
    const { jobId } = await api.quarantineEnclosure(enclosureId); // vuelve en ms
    setJobId(jobId); // el recinto YA está sellado; el resto va en camino
  }

  return (
    <>
      <button onClick={onQuarantine}>Poner en cuarentena</button>
      {/* La UI representa el "en proceso", no salta directo a "hecho" */}
      {jobId && <QuarantineProgress jobId={jobId} />}
    </>
  );
}
```

`QuarantineProgress` muestra el avance del proceso —cómo obtiene ese progreso (poleando o por una conexión en vivo) es justo el tema del [capítulo 12](12-tiempo-real.md)—. Lo importante aquí: el guarda recuperó el control **en milisegundos**, el recinto se selló al instante, y los 4.000 emails salen por detrás sin que nadie mire una barra girar 60 segundos hasta el timeout. La acción se disparó; el proceso se observa.

---

## Anti-patrones

### 🚫 Meter un proceso largo en una sola petición síncrona

El error del problema. "Una llamada que lo hace todo y espera." Funciona con 3 visitantes y explota con 4.000: timeouts, estado indeterminado, el usuario sin saber qué pasó. Si la operación dispara trabajo pesado, acéptala rápido (`202`) y procésala por detrás.

### 🚫 Devolver `200 OK` cuando en realidad "lo estoy procesando"

`200` significa "hecho". Si solo lo aceptaste y el trabajo sigue en marcha, es `202 Accepted`. Mentir con un `200` hace que el front pinte "✅ completado" cuando aún no es verdad, y el usuario cree que 4.000 personas fueron avisadas cuando van por la 12.

### 🚫 El frontend orquestando el proceso de negocio

Lo vimos en la [introducción](01-introduccion.md) y en el [capítulo 03](03-bff-vs-servicios.md): el cliente hace las N llamadas en orden (avisar, luego reubicar, luego reembolsar) desde un componente. Si el usuario cierra la pestaña a la mitad, el proceso queda partido. La orquestación de un proceso de negocio vive en el backend, disparada por un evento.

### 🚫 Tareas asíncronas no idempotentes

Encolar trabajo que duplica efectos si se reintenta: dos emails, dos reembolsos. Como las colas reintentan por diseño, esto no es un riesgo teórico: es cuestión de tiempo. Toda tarea asíncrona se diseña para poder repetirse sin daño.

### 🚫 Polling agresivo donde debería haber un webhook (o al revés)

Preguntarle a un sistema externo "¿ya terminó?" cada 200 ms satura a todos. Si el sistema ofrece webhooks, deja que te avise. (Y al revés: montar la infraestructura de webhooks para algo que consultas una vez es sobre-ingeniería.) La frontera fina entre poll y push la afina el [capítulo 12](12-tiempo-real.md).

---

## Preguntas que deberías hacerte

- **¿Quien dispara esto necesita el resultado completo, o solo saber que se aceptó?** Si basta con "aceptado", es asíncrono.
- **¿Cuánto tarda esta operación en el peor caso?** Si puede pasarse del timeout del gateway, no cabe en una petición síncrona.
- **¿Mi respuesta es un `200` honesto o un `202` disfrazado?** "Hecho" y "lo estoy haciendo" no son lo mismo.
- **¿Mi UI sabe representar el 'en proceso'?** Si solo contempla "hecho" y "error", le falta el estado más importante de un sistema asíncrono.
- **Si este worker reintenta la tarea, ¿se duplica algún efecto?** Si sí, te falta idempotencia.
- **¿Estoy preguntando en bucle algo que el otro sistema podría avisarme con un webhook?** No preguntes; que te avisen.

---

## Recursos recomendados

- **"Designing Data-Intensive Applications"** — Martin Kleppmann. Los capítulos sobre mensajería y streams son la mejor explicación de colas, eventos y consistencia eventual que vas a encontrar.
- **"Enterprise Integration Patterns"** — Hohpe & Woolf. El catálogo clásico de patrones de mensajería; cuando necesites nombrar lo que estás construyendo, está aquí.
- **Documentación de un broker** (RabbitMQ, AWS SQS, Kafka) — leer cómo uno bueno modela colas, reintentos y _dead-letter queues_ aterriza toda la teoría.
- **Stripe Webhooks docs** — el estándar de oro de cómo un sistema externo te avisa de forma fiable (con firma, reintentos e idempotencia).
- **Capítulo [12 · Tiempo real](12-tiempo-real.md)** — cómo tu pantalla se entera del progreso de un proceso asíncrono sin recargar.
- **Capítulo [04 · Diseño de APIs](04-diseno-api.md)** — la idempotencia, que aquí pasa de recomendable a obligatoria.
