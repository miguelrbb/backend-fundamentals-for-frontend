# 20 · Pensamiento en sistemas

> ¿Cómo se piensa un sistema entero, y no una pantalla?

---

## Problema

Llega una petición de producto, una de verdad: _"los visitantes quieren hacerse una foto con el dinosaurio, subirla y compartirla con un enlace público."_

Y aquí se separan dos personas. La que empezó este libro abre el editor y teclea:

```tsx
// El reflejo: empiezo por la pantalla
function SharePhoto() {
  const [file, setFile] = useState<File>();
  const upload = async () => {
    const url = await api.post("/photos", file); // ya veremos el backend
    navigator.clipboard.writeText(url);
  };
  return <input type="file" onChange={(e) => setFile(e.target.files[0])} />;
}
```

Cinco minutos y "funciona" en local. Pero esa persona acaba de saltarse **todas las preguntas que importan**. ¿Dónde se guarda un archivo de 8 MB —en la base de datos, en disco, en un blob store? ¿Quién puede subir, y quién puede ver el enlace "público"? ¿Qué pasa si la subida tarda 30 segundos en 4G y el usuario cierra la pestaña? ¿El enlace caduca? ¿Cuánto cuesta servir 100.000 fotos? ¿Qué impide que alguien suba un ejecutable en vez de una foto?

La otra persona —la que terminó este libro— **todavía no ha tocado el editor**. Está dibujando el flujo: de dónde sale el dato, por dónde viaja, dónde descansa, quién lo toca, qué falla. Y cuando por fin escribe código, escribe el correcto a la primera, porque entendió el sistema antes de programarlo.

Ese es el salto que persigue todo este libro: dejar de pensar en **pantallas** y empezar a pensar en **sistemas**. Este capítulo no añade un concepto nuevo. Te da el marco para usar todos los anteriores **juntos**.

---

## Conceptos clave

### Piensa en flujos, no en pantallas

Una pantalla es el final de un viaje, no el principio. Antes de pintar nada, traza el camino del dato: nace en algún sitio (una acción del usuario, otro sistema), viaja por la red ([capítulo 10](10-latencia.md)), se transforma y valida en el backend ([capítulo 02](02-responsabilidades.md)), descansa en algún almacén ([capítulo 06](06-bases-de-datos.md)), quizá se cachea ([capítulo 09](09-cache.md)) y vuelve a la pantalla. La pantalla es la **punta** de ese flujo. Quien solo ve la punta, programa la punta y se sorprende cuando el resto del iceberg le explota.

### Toda decisión es un trade-off

No existe "la mejor base de datos", "el mejor estilo de API" ni "la mejor arquitectura". Existe **la mejor para esta restricción concreta**. Lo viste en cada capítulo: REST vs RPC vs GraphQL ([04](04-diseno-api.md)), normalizar vs denormalizar ([06](06-bases-de-datos.md)), cachear vs frescura ([09](09-cache.md)), cookie vs token ([07](07-auth.md)). El pensador de sistemas no busca la respuesta correcta: busca **qué está optimizando y qué está sacrificando a cambio**, y decide a sabiendas.

> La pregunta nunca es "¿cuál es mejor?". Es "¿qué problema tengo y qué estoy dispuesto a sacrificar?".

### Cada responsabilidad tiene su sitio

El hilo que recorre el libro entero: **el cliente miente, el backend manda** ([capítulo 02](02-responsabilidades.md)). El secreto vive en el servidor ([08](08-seguridad-cliente.md)). La orquestación de un proceso de negocio vive en el backend, no en el componente ([11](11-asincrono.md)). La validación de verdad es la del servidor. Cuando algo no sabes dónde ponerlo, la pregunta es: _¿de quién es esta responsabilidad?_ —y casi nunca es del frontend.

### Diseña para el fallo, no solo para el camino feliz

El junior programa lo que pasa cuando todo va bien. El sistema real pasa la mayor parte del tiempo gestionando lo que va mal: la red se cae ([10](10-latencia.md)), un worker reintenta ([11](11-asincrono.md)), dos peticiones llegan a la vez. Por eso existen los timeouts, la idempotencia ([04](04-diseno-api.md)), los estados "en proceso" ([11](11-asincrono.md)) y los reintentos. **Asume el fallo desde el diseño**: ¿qué pasa si esto falla a la mitad? Si no tienes respuesta, no has terminado de diseñar.

### El coste de cada capa: no añadas lo que no necesitas

Cada servicio, cada caché, cada cola, cada microservicio resuelve un problema **y crea otros**: más cosas que pueden fallar, más que mantener, más que entender. La sofisticación no es una virtud. Montar Kafka para 100 usuarios o partir en microservicios un sistema que cabe en un monolito es el mismo error que elegir tecnología por moda ([capítulo 04](04-diseno-api.md)). **Añade complejidad solo cuando el problema la exige**, no por si acaso.

### Las preguntas antes que el código

Es la filosofía de todo el libro condensada: **los conceptos van antes que el código**. La IA escribe el código; tú decides qué pedirle y detectas cuándo lo que te devuelve está mal. Ese juicio no sale de teclear rápido: sale de entender el sistema. Ante cualquier feature, las dimensiones a interrogar son siempre las mismas:

```mermaid
mindmap
  root((Nueva feature))
    Estado
      ¿Dónde vive el dato?
      ¿Quién es la fuente de verdad?
    Contrato
      ¿Qué promete la API?
      ¿Cómo evoluciona sin romper?
    Tiempo
      ¿Síncrono o asíncrono?
      ¿La UI refleja el en proceso?
    Fallo
      ¿Qué pasa si falla a la mitad?
      ¿Reintentos? ¿Idempotencia?
    Seguridad
      ¿Quién puede hacerlo?
      ¿Qué no debe viajar al cliente?
    Coste
      ¿Cuántos viajes a la red?
      ¿Necesito de verdad esta capa?
```

---

## Ejemplo real

Volvamos a "compartir la foto con el dinosaurio". Así lo piensa alguien que terminó el libro, **antes** de escribir el componente:

- **Estado — ¿dónde vive un archivo de 8 MB?** No en la base de datos ni en el estado de React. En un _blob store_ (S3 y similares, [capítulo 17](17-archivos-blobs.md)). La base de datos guarda solo la **referencia** (la URL y el dueño), no los bytes ([capítulo 06](06-bases-de-datos.md)).
- **Contrato — ¿cómo subo sin que pase por mi backend?** El front pide a la API una _URL firmada_ y sube directo al blob store. El contrato es "dame permiso para subir", no "toma 8 MB" ([capítulo 04](04-diseno-api.md)).
- **Tiempo — ¿y si tarda 30 segundos en 4G?** La subida es lenta: es asíncrona. La UI muestra progreso y un estado "subiendo…", no una rueda que acaba en timeout ([capítulos 10](10-latencia.md) y [11](11-asincrono.md)).
- **Fallo — ¿y si se corta a la mitad?** Subida reintentable e idempotente: reintentar no crea tres fotos ([capítulo 11](11-asincrono.md)).
- **Seguridad — ¿quién sube y quién ve?** Subir exige estar autenticado y ser dueño de la visita ([capítulo 07](07-auth.md)). El enlace "público" es un token que no se puede adivinar; el bucket no se abre entero al mundo ([capítulo 08](08-seguridad-cliente.md)). Y se valida que lo subido sea una imagen, no un ejecutable.
- **Coste — ¿cuánto cuesta servir 100.000 fotos?** Por CDN y cacheadas ([capítulos 09](09-cache.md) y [10](10-latencia.md)), no servidas desde tu backend una a una.

Mira lo que pasó: **una sola feature tocó nueve capítulos del libro**. Ninguno por separado la resuelve; el pensamiento de sistemas es lo que los enhebra. El componente de React —lo que el junior escribió primero— resultó ser la parte más pequeña y la última en escribirse. Y por eso salió bien.

```tsx
// El front, escrito AL FINAL, cuando el sistema ya está pensado:
async function sharePhoto(file: File, visitId: string) {
  // 1. Pido permiso para subir (el backend valida quién soy y qué subo)
  const { uploadUrl, publicUrl } = await api.post("/photos/upload-url", {
    visitId,
    contentType: file.type,
  });
  // 2. Subo directo al blob store, no a mi backend (un viaje, no dos)
  await uploadWithRetry(uploadUrl, file); // reintentable, con progreso
  return publicUrl; // un enlace con token, no adivinable
}
```

El código es casi trivial. Lo difícil —y lo valioso— fue todo lo que pensaste antes de escribirlo.

---

## Anti-patrones

### 🚫 Abrir el editor antes de entender el problema

Empezar por el componente, como en el problema de este capítulo. El código es la última fase de pensar un sistema, no la primera. Primero el flujo, las responsabilidades y los fallos; luego se teclea.

### 🚫 Copiar la arquitectura de moda

Microservicios, Kafka, event sourcing… porque lo usa una _big tech_ con mil ingenieros y mil millones de usuarios. Tú no tienes su problema. Elegir arquitectura sin entender tu restricción es lo que este libro lleva veinte capítulos pidiéndote que dejes de hacer.

### 🚫 Optimizar lo que no es el cuello de botella

Pulir tres milisegundos de un render mientras la pantalla hace cinco viajes encadenados a la red ([capítulo 10](10-latencia.md)). Mide primero dónde duele de verdad; optimizar a ciegas es gastar esfuerzo donde no cambia nada.

### 🚫 Pensar solo en el camino feliz

Diseñar para cuando todo va bien y descubrir los fallos en producción. La red se cae, las cosas se reintentan, los usuarios cierran pestañas. El "¿y si falla?" es parte del diseño, no un parche posterior.

### 🚫 Confundir "funciona en mi máquina" con "funciona en el sistema"

`localhost` no tiene latencia, ni concurrencia real, ni red que falla, ni 8.000 usuarios a la vez. Casi todo lo que rompe en producción es invisible en local. Diséñalo pensando en el sistema real, no en tu portátil.

---

## Preguntas que deberías hacerte

Antes de escribir una línea de cualquier feature, recorre las seis dimensiones:

- **Estado:** ¿dónde vive el dato y quién es la fuente de verdad?
- **Contrato:** ¿qué promete la API y cómo evoluciona sin romper a nadie?
- **Tiempo:** ¿es síncrono o asíncrono?, ¿la UI sabe representar el "en proceso"?
- **Fallo:** ¿qué pasa si esto falla a la mitad?, ¿hay reintentos e idempotencia?
- **Seguridad:** ¿quién puede hacerlo?, ¿qué no debe viajar al cliente?
- **Coste:** ¿cuántos viajes a la red?, ¿de verdad necesito esta capa de complejidad?

Si no sabes responder a alguna, ahí está tu próximo capítulo que releer. No en el editor.

---

## Recursos recomendados

- **"Designing Data-Intensive Applications"** — Martin Kleppmann. Si solo te llevas un libro de toda esta guía, es este. El pensamiento de sistemas hecho libro.
- **"Thinking in Systems"** — Donella Meadows. No es de software: es sobre cómo pensar cualquier sistema (flujos, retroalimentación, cuellos de botella). Cambia cómo miras el mundo, no solo el código.
- **"A Philosophy of Software Design"** — John Ousterhout. Sobre gestionar la complejidad: cuándo una abstracción ayuda y cuándo solo estorba.
- **"The Pragmatic Programmer"** — Hunt & Thomas. La mentalidad del que piensa antes de teclear, capítulo a capítulo.
- **Capítulo [01 · Introducción](01-introduccion.md)** — vuelve al principio. Ahora la frase "deja de pensar en pantallas y empieza a pensar en sistemas" significa algo distinto que la primera vez.
- **Todos los anteriores** — este capítulo no se entiende solo; es el hilo que cose los diecinueve que tiene detrás.
