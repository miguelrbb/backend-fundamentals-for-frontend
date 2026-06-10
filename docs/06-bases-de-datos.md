# 06 · Bases de datos

> ¿Dónde vive el estado y cómo se consulta?

---

## Problema

Te toca el panel del guarda: una tabla con todos los visitantes del día, su reserva y el recinto asignado a cada uno. Lo modelas como piensas, recorriendo los datos:

```ts
// Panel del guarda: visitantes del día con su reserva y recinto
async function dayPanel(date: string) {
  const visits = await db.visits.findByDate(date); // 1 query: 8.000 reservas

  const rows = [];
  for (const visit of visits) {
    const visitor = await db.visitors.find(visit.visitorId); // 1 query por reserva
    const enclosure = await db.enclosures.find(visit.enclosureId); // otra más
    rows.push({ visitor, enclosure, slot: visit.slot });
  }
  return rows;
}
```

Limpio, se lee de corrido. En pruebas, con diez reservas, responde al instante. A producción.

Y un sábado con 8.000 reservas, ese bucle dispara **una query por visitante, más otra por recinto**: 1 + 8.000 + 8.000 = **más de 16.000 consultas** para pintar una tabla. La base de datos se ahoga, el panel tarda 40 segundos y el guarda cree que la app se colgó. Has cometido el error más clásico que existe contra una base de datos, y ni te diste cuenta porque en `localhost` con diez filas era invisible.

El problema de fondo: ves la base de datos como **una caja negra donde se guardan cosas**, y la recorres como recorrerías un array en memoria. Pero una base de datos no es un array: es un sistema al otro lado de la red ([capítulo 10](10-latencia.md)), con un coste por cada consulta, que premia que le pidas las cosas **en bloque y bien** en lugar de una a una. Entender cómo piensa cambia radicalmente el código que escribes a su alrededor.

---

## Conceptos clave

### Relacional vs documental: no es "viejo vs moderno"

La elección entre una base de datos **relacional** (SQL: PostgreSQL, MySQL) y una **documental** (NoSQL: MongoDB) no es de modas. Es sobre la **forma de tus datos** y **cómo los vas a consultar**:

- **Relacional**: los datos viven en tablas con relaciones entre ellas (un visitante _tiene_ muchas reservas; una reserva _pertenece_ a un recinto). Brilla cuando hay relaciones y necesitas **consistencia** y consultas flexibles que las crucen.
- **Documental**: los datos viven en documentos autocontenidos, tipo JSON. Brilla cuando lees casi siempre el documento entero por su id y los patrones de acceso son conocidos y estables.

> No elijas MongoDB "porque guarda JSON como mis objetos de frontend". Esa es una decisión de comodidad, no de diseño. La pregunta correcta es: ¿mis datos tienen relaciones que voy a cruzar? Si sí, relacional casi siempre te lo pone más fácil.

### El modelo relacional: relaciones, no duplicados

En relacional, en vez de meter el visitante entero dentro de cada reserva, guardas una **referencia** (su id). Así el dato del visitante vive en un solo sitio:

```mermaid
erDiagram
    VISITOR ||--o{ VISIT : "hace"
    ENCLOSURE ||--o{ VISIT : "se reserva en"
    VISITOR {
        uuid id PK
        string name
        string email
    }
    ENCLOSURE {
        uuid id PK
        string name
        int aforo_max
    }
    VISIT {
        uuid id PK
        uuid visitor_id FK
        uuid enclosure_id FK
        datetime slot
        string status
    }
```

Una reserva (`VISIT`) **apunta** a un visitante y a un recinto por su id (las _foreign keys_). El nombre del visitante está una vez, en `VISITOR`. Si cambia su email, lo cambias en un sitio y todas sus reservas lo reflejan.

### Normalización vs denormalización: el trade-off

- **Normalizar**: cada dato vive en un único lugar (lo de arriba). Evita duplicados e incoherencias, pero para juntar información necesitas **cruzar tablas** (un `JOIN`).
- **Denormalizar**: duplicar datos a propósito (meter el nombre del visitante dentro de la reserva) para leer más rápido sin cruzar. Ganas velocidad de lectura, pero ahora el mismo dato está en varios sitios y mantenerlo coherente es tu problema.

No hay opción correcta universal. Normalizas por defecto; denormalizas a propósito cuando una lectura concreta lo justifica y asumes el coste.

### El JOIN: dejar que la base de datos cruce por ti

Volvamos al panel del guarda. En vez de 16.000 viajes, **una sola consulta** que le pide a la base de datos que cruce las tablas ella misma, que para eso está optimizada:

```sql
SELECT v.slot, vi.name, e.name AS enclosure
FROM visits v
JOIN visitors vi ON vi.id = v.visitor_id
JOIN enclosures e ON e.id = v.enclosure_id
WHERE v.slot::date = '2026-06-06';
```

Una consulta, un viaje, la base de datos hace el trabajo pesado que sabe hacer. Esto es lo opuesto al bucle del problema.

### El problema N+1: el bug invisible del frontend

Lo del bucle tiene nombre: **N+1**. Una consulta para traer la lista (la "1") y luego **N consultas**, una por cada elemento, para completar sus datos. Es el bug que más veces dispara un frontend sin saberlo: pides una lista y, en el render, por cada item haces otra llamada. En el navegador son N peticiones HTTP ([capítulo 10](10-latencia.md)); en el backend son N queries. El mismo veneno en dos capas. La cura es siempre la misma: **pide en bloque** (un JOIN, un `IN (...)`, una carga _eager_), no de uno en uno.

### Índices: por qué una consulta es lenta

Un **índice** es como el índice alfabético de un libro: en vez de leer todas las páginas para encontrar "Tyrannosaurus", vas directo. Sin índice, la base de datos hace un _full scan_: recorre **toda** la tabla. Con 50 filas no se nota; con 5 millones, tu consulta tarda segundos.

Esto te toca de cerca: ese filtro o ese orden que añadiste en la UI (`WHERE email = ?`, `ORDER BY created_at`) se traduce en una consulta. Si la columna no está indexada, acabas de hacer lenta toda la pantalla. Los índices no son gratis (ocupan espacio y ralentizan las escrituras), así que se ponen sobre las columnas por las que **filtras y ordenas de verdad**, no sobre todas.

### Transacciones: todo o nada (ACID)

Recuerda la cancelación del [capítulo 04](04-diseno-api.md): reembolsar + liberar aforo + marcar cancelada. ¿Qué pasa si el reembolso funciona pero liberar el aforo falla a la mitad? Te queda dinero devuelto y una plaza fantasma ocupada. Mal.

Una **transacción** agrupa varias operaciones en una sola unidad **atómica**: o se aplican **todas**, o no se aplica **ninguna**. Es la **A** de ACID (Atomicidad, Consistencia, Aislamiento, Durabilidad), las garantías que te da una base de datos relacional seria.

```ts
await db.transaction(async (tx) => {
  await tx.refunds.create({ visitId, amount });
  await tx.enclosures.releaseSlot(enclosureId, slot);
  await tx.visits.markCancelled(visitId);
  // Si CUALQUIERA falla, se revierte TODO. No quedan estados a medias.
});
```

### La base de datos es un recurso finito

No es un servicio infinito al que puedes pedirle lo que sea: tiene un límite de **conexiones simultáneas** (por eso existen los _connection pools_) y su CPU se satura, como se ve en el [capítulo 09](09-cache.md). Cada consulta cuesta. Diseñar mirando esto —menos viajes, consultas indexadas, cachear lo repetido— es la diferencia entre una app que aguanta el sábado y una que se cae.

---

## Ejemplo real

El panel del guarda, resuelto. Del N+1 a una sola consulta.

**Mal** — el bucle que dispara 16.000 queries (lo del problema):

```ts
const visits = await db.visits.findByDate(date);
for (const visit of visits) {
  const visitor = await db.visitors.find(visit.visitorId); // N+1
  const enclosure = await db.enclosures.find(visit.enclosureId);
}
```

**Bien** — una consulta con JOIN; la base de datos cruza por ti:

```ts
// Una sola query. La base de datos hace el trabajo que sabe hacer.
async function dayPanel(date: string) {
  return db.query(
    `SELECT v.slot, vi.name AS visitor, e.name AS enclosure
     FROM visits v
     JOIN visitors vi ON vi.id = v.visitor_id
     JOIN enclosures e ON e.id = v.enclosure_id
     WHERE v.slot::date = $1
     ORDER BY v.slot`, // 'slot' indexado: el ORDER BY no hace full scan
    [date],
  );
}
```

```ts
// Y la cancelación, atómica: o todo, o nada.
async function cancelVisit(visitId: string) {
  await db.transaction(async (tx) => {
    const visit = await tx.visits.find(visitId);
    await tx.refunds.create({ visitId, amount: visit.price });
    await tx.enclosures.releaseSlot(visit.enclosureId, visit.slot);
    await tx.visits.markCancelled(visitId);
  });
}
```

El panel pasó de 16.000 viajes a **uno**, y la cancelación ya no puede dejar dinero devuelto con la plaza ocupada. No cambiaste de base de datos ni compraste más servidor: entendiste cómo piensa la que ya tenías y le pediste las cosas como le gusta que se las pidan.

---

## Anti-patrones

### 🚫 El N+1: pedir de uno en uno lo que cabe en una consulta

El bucle del problema, en el backend o en el navegador. Una lista y luego una consulta (o petición) por elemento. Pide en bloque: un JOIN, un `IN (...)`, una carga eager.

### 🚫 Elegir la base de datos por moda o por comodidad

"Uso MongoDB porque guarda JSON" o "uso X porque está de moda". Si tus datos tienen relaciones que vas a cruzar, una relacional te ahorra dolor. La forma de los datos y los patrones de acceso mandan, no la tendencia.

### 🚫 Mutar varias tablas sin transacción

Reembolsar, liberar aforo y cancelar en tres operaciones sueltas. Si una falla a la mitad, te quedan estados imposibles. Lo que debe pasar junto, va en una transacción.

### 🚫 Filtrar u ordenar en memoria lo que debería hacer la base de datos

Traerte 50.000 filas al backend (o al front) para filtrar tres con un `.filter()`. La base de datos filtra y ordena con índices, infinitamente más rápido y moviendo menos datos por la red.

### 🚫 Olvidarte de los índices

Filtrar u ordenar por una columna sin índice. Con pocos datos no se nota; en producción es un _full scan_ que tumba la pantalla. Indexa lo que de verdad usas en `WHERE` y `ORDER BY`.

---

## Preguntas que deberías hacerte

- **¿Esta pantalla dispara una consulta por elemento de una lista?** Si sí, tienes un N+1. Pide en bloque.
- **¿Mis datos tienen relaciones que voy a cruzar?** Esa respuesta orienta entre relacional y documental mucho más que la moda.
- **¿Estas operaciones deben aplicarse todas juntas o ninguna?** Si sí, necesitan una transacción.
- **¿Por qué columna filtro y ordeno, y está indexada?** Si no lo está, esa consulta no escala.
- **¿Estoy trayéndome más filas de las que necesito para filtrar luego en código?** Deja que filtre la base de datos.
- **¿Cuántas consultas hace esta pantalla en total?** Cada una cuesta. Menos y mejores siempre gana.

---

## Recursos recomendados

- **"Designing Data-Intensive Applications"** — Martin Kleppmann. El libro de referencia sobre cómo guardar y consultar datos. Denso, imprescindible, te acompañará años.
- **"Use The Index, Luke!"** — guía online gratuita y buenísima sobre índices y rendimiento en SQL, explicado desde cero.
- **"SQL Performance Explained"** — Markus Winand. Por qué tus consultas van lentas y cómo arreglarlas, con ejemplos claros.
- **Documentación de PostgreSQL: EXPLAIN ANALYZE** — la herramienta para ver qué hace de verdad tu consulta y si usa el índice o hace un full scan.
- **Capítulo [04 · Diseño de APIs](04-diseno-api.md)** — la idempotencia y las acciones de negocio que aquí se vuelven transacciones.
- **Capítulo [09 · Caché](09-cache.md)** — qué hacer cuando la consulta es buena pero se repite demasiado.
