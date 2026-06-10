# 09 · Caché

> ¿Por qué volver a calcular lo que ya sabes?

---

## Problema

La portada del parque muestra la lista de atracciones con su descripción, su foto y el aforo disponible de cada una. Es la pantalla más visitada: todo el que entra en la web la ve primero.

```ts
// GET /attractions — la portada llama aquí en cada carga
async function listAttractions(req: Request, res: Response) {
  const attractions = await db.query(`
    SELECT a.*, COUNT(v.id) AS reservas
    FROM attractions a
    LEFT JOIN visits v ON v.enclosure_id = a.id AND v.slot = CURRENT_DATE
    GROUP BY a.id
    ORDER BY a.popularity DESC
  `); // una query pesada: join + count + group + order
  res.json(attractions);
}
```

Funciona. En el entorno de pruebas, con tres atracciones y dos visitas, responde al instante. A producción.

Y llega el sábado. Diez mil personas abren la portada en una hora. Esa query pesada —join, count, group, order— se ejecuta **diez mil veces**, devolviendo prácticamente **el mismo resultado** cada vez. La base de datos se pone al 100% de CPU. La portada empieza a tardar tres segundos. Y lo absurdo es que la descripción y la foto de cada atracción **no han cambiado en seis meses**.

Tu reflejo de frontend: _"lo cacheo en el componente, o en `localStorage`"_. Pero entonces cada navegador guarda su propia copia, el aforo se queda congelado y enseñas plazas que ya no existen. Y la query pesada se sigue ejecutando igual para el siguiente visitante que entra por primera vez.

El problema no es la query. Es que estás **recalculando algo caro que casi nunca cambia**, una y otra vez, en lugar de guardar el resultado y reutilizarlo. Eso es lo que resuelve una caché: memoria a corto plazo para no repetir trabajo.

---

## Conceptos clave

### Qué es una caché (y qué no)

Una caché guarda el **resultado de algo caro** —una query, un cálculo, una respuesta de otro servicio— para devolverlo rápido la próxima vez sin volver a hacer el trabajo.

> Una caché es una **copia rápida y temporal** de algo cuya fuente de verdad vive en otro sitio.

Eso último es la clave: la caché **nunca es la fuente de verdad**. Es una copia. Si la pierdes entera, no pierdes datos: solo vuelves a calcularlos (más lento un rato). El día que tratas la caché como tu base de datos, has perdido datos sin saberlo.

### La caché vive en muchas capas

No hay "una" caché. El mismo dato puede estar cacheado en varios sitios entre la base de datos y el ojo del usuario:

```text
Base de datos
    ↑  (caché de aplicación: Redis, memoria del servidor)
Servidor / BFF
    ↑  (caché de CDN: copias repartidas por el mundo)
CDN
    ↑  (caché HTTP: el navegador guarda la respuesta)
Navegador
```

Tú, frontend, tocas directamente las dos de arriba: la **caché HTTP del navegador** (con cabeceras) y, a veces, una **CDN**. Las de abajo (Redis, memoria del servidor) son del backend, pero te conviene saber que existen para no cachear dos veces lo mismo sin querer.

### Caché HTTP: tu palanca más directa

El backend le dice al navegador (y a la CDN) cuánto tiempo puede reutilizar una respuesta, con cabeceras:

- **`Cache-Control: max-age=3600`** — "puedes reutilizar esto durante una hora sin volver a preguntar". Ideal para la descripción y la foto de las atracciones, que no cambian.
- **`ETag`** — una huella de la respuesta. El navegador pregunta "¿sigue siendo la `abc123`?" y el servidor responde `304 Not Modified` (sin reenviar el cuerpo) si no cambió. Ahorras ancho de banda, no el viaje.
- **`no-store`** — "no guardes esto nunca". Para datos sensibles o que cambian a cada segundo.

### La invalidación: el problema difícil de verdad

Hay una frase famosa: _"solo hay dos cosas difíciles en informática: la invalidación de caché y nombrar las cosas"_. La invalidación es **decidir cuándo la copia dejó de ser verdad**.

Una caché desactualizada (_stale_) te miente. Si cacheas el **aforo** una hora y se agotan las plazas en cinco minutos, durante 55 minutos enseñas plazas que no existen y aceptas reservas que no caben. Estrategias para evitarlo:

- **TTL (Time To Live)**: la copia caduca sola a los X segundos. Simple y suficiente para casi todo. El truco es elegir el TTL según **cuánto cambia el dato**: la descripción, una hora; el aforo, cinco segundos o nada.
- **Invalidación por evento**: cuando algo cambia (una reserva nueva), borras o actualizas la entrada de caché afectada. Más preciso, más complejo.

### Cachea lo correcto, con el TTL correcto

La decisión no es "¿cacheo o no?", es "¿qué cacheo y por cuánto tiempo?". Mézclalo y la cagas:

| Dato                       | ¿Cambia?         | Estrategia                       |
| -------------------------- | ---------------- | -------------------------------- |
| Descripción y foto         | Casi nunca       | `max-age` largo (horas)          |
| Lista de atracciones       | De vez en cuando | TTL corto + invalidar al editar  |
| Aforo en tiempo real       | Cada segundo     | No cachear, o TTL de segundos    |
| Datos de un visitante      | Privados         | `no-store` (no cachear nunca)    |

### `stale-while-revalidate`: lo que ya usas en el front

Si trabajas con **React Query, SWR o similares**, ya estás cacheando: guardan la última respuesta y la enseñan al instante (_stale_) mientras piden por detrás la versión fresca (_revalidate_). El `staleTime` que configuras **es un TTL**. No es magia de React: es exactamente este capítulo aplicado en el cliente.

---

## Ejemplo real

La portada, resuelta. Cacheamos lo que no cambia y dejamos fuera lo que sí.

**Backend** — separa lo estable de lo volátil y lo declara con cabeceras:

```ts
// GET /attractions — descripción + foto: estable, se puede cachear fuerte.
async function listAttractions(req: Request, res: Response) {
  const data = await cache.getOrSet(
    "attractions:list", // clave
    60 * 10, // TTL: 10 minutos en la caché de aplicación (Redis)
    () => attractions.findAllWithPhotos(), // solo se ejecuta en un miss
  );

  // Y se lo decimos también al navegador y a la CDN:
  res.set("Cache-Control", "public, max-age=600"); // 10 min
  res.json(data);
}

// GET /attractions/:id/availability — el aforo: volátil, NO se cachea.
async function availability(req: Request, res: Response) {
  const free = await visits.freeSlots(req.params.id); // siempre fresco
  res.set("Cache-Control", "no-store"); // jamás una copia vieja del aforo
  res.json({ free });
}
```

```tsx
// CLIENTE: la lista se cachea agresivo; el aforo se pide aparte y fresco.
function AttractionsPage() {
  // La lista cambia poco: staleTime largo (esto ES un TTL en el cliente).
  const list = useQuery(["attractions"], fetchAttractions, {
    staleTime: 1000 * 60 * 10,
  });

  // El aforo cambia a cada segundo: sin caché, refetch frecuente.
  const availability = useQuery(["availability"], fetchAvailability, {
    staleTime: 0,
    refetchInterval: 5000,
  });

  return <AttractionGrid list={list.data} availability={availability.data} />;
}
```

El flujo de una caché es siempre el mismo —pregunta primero, calcula solo si hace falta—:

```mermaid
flowchart TD
    A[Petición: lista de atracciones] --> B{¿Está en la caché<br/>y aún válida?}
    B -->|Sí · hit| C[Devuelve la copia<br/>· rápido y barato]
    B -->|No · miss| D[Ejecuta la query pesada<br/>· caro]
    D --> E[Guarda el resultado<br/>con un TTL]
    E --> F[Devuelve al cliente]
```

Resultado: la query pesada pasó de ejecutarse 10.000 veces a ejecutarse **una vez cada diez minutos**. La base de datos respira. La portada vuela. Y el aforo, lo único que de verdad cambia, sigue fresco porque lo dejaste **fuera** de la caché a propósito. Cacheaste lo correcto.

---

## Anti-patrones

### 🚫 Cachear datos volátiles con un TTL largo

Guardar el aforo, el saldo o cualquier cosa que cambia a cada segundo durante una hora. Enseñas mentiras: plazas que no existen, datos viejos. El TTL se elige según lo rápido que cambia el dato, no por defecto.

### 🚫 Tratar la caché como fuente de verdad

Escribir solo en la caché, o asumir que si está en caché es la verdad. La caché es una copia desechable. La fuente de verdad es la base de datos; la caché se puede perder entera sin drama.

### 🚫 No invalidar nunca (o invalidar todo de golpe)

Cachear y olvidarse: el dato cambió hace horas y sigues sirviendo el viejo. O el extremo opuesto: ante cualquier cambio, borrar la caché entera y volver a martillear la base de datos. Invalida lo que cambió, no el universo.

### 🚫 Cachear datos privados en una caché compartida

Guardar la respuesta de `/me` o los datos de un visitante en una CDN o caché compartida (`Cache-Control: public`). El siguiente usuario recibe los datos del anterior. Datos por usuario: `private` o `no-store`, nunca en una capa compartida.

### 🚫 Cachear en el componente y creer que resolviste el problema

Guardar la lista en el estado de un componente que se pierde al recargar, y dejar la query pesada intacta para el siguiente visitante. La caché del cliente ayuda a ese usuario; el problema de carga del servidor se resuelve cacheando en el servidor.

---

## Preguntas que deberías hacerte

- **¿Cada cuánto cambia de verdad este dato?** Esa respuesta es tu TTL. No lo elijas al azar.
- **¿Qué pasa si sirvo una copia vieja de esto?** Si la respuesta es "alguien reserva una plaza que no existe", no lo caches (o cáchealo segundos).
- **¿Este dato es de un usuario concreto o es compartido?** Lo privado nunca va en una caché compartida.
- **¿En qué capa estoy cacheando, y no lo estaré cacheando ya en otra?** Navegador, CDN, servidor, base de datos: que no se solapen sin querer.
- **¿Cómo invalido esto cuando cambie?** Si no tienes plan de invalidación, el TTL es tu única red de seguridad.
- **Mi `staleTime` de React Query, ¿es coherente con cuánto cambia el dato?** Es un TTL: trátalo como tal.

---

## Recursos recomendados

- **MDN: HTTP Caching** — la referencia de `Cache-Control`, `ETag` y `304`. Léela una vez entera; son tus palancas directas como frontend.
- **"Caching Best Practices" (Google web.dev)** — guía práctica de qué cachear y con qué cabeceras, con ejemplos reales.
- **Documentación de React Query / SWR** — cómo `staleTime`, `cacheTime` e invalidación implementan este capítulo en el cliente.
- **Documentación de Redis** — el ejemplo canónico de caché de aplicación: TTL, expiración y patrones como _cache-aside_.
- **Capítulo [10 · Latencia y coste de red](10-latencia.md)** — por qué evitar trabajo repetido importa tanto: la red es lo más caro que tienes.
- **Capítulo [06 · Bases de datos](06-bases-de-datos.md)** — qué es esa query pesada que tanto duele repetir, y por qué.
