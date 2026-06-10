# 03 · Backend de servicios vs BFF

> ¿Quién adapta los datos?

---

## Problema

El parque ya no tiene una sola app. Tiene la **web** (donde compras la entrada antes de ir), la **app móvil** (tu compañera dentro del parque: mapa, tiempos de cola, tu próxima reserva), la **consola de los guardas** (estado de recintos, alertas) y los **tótems** de la entrada. Cuatro clientes, necesidades muy distintas.

Detrás hay servicios de dominio bien hechos, cada uno dueño de lo suyo: `visits`, `enclosures`, `capacity`, `payments`, `dinosaurs`. Genéricos y reutilizables, como debe ser.

Ahora producto pide la **home de la app móvil**: _"cuando el visitante abre la app dentro del parque, quiero ver su próxima reserva, los tiempos de cola de las 3 atracciones más cercanas, y un aviso bien visible si algún recinto cercano está en cuarentena."_

Abres la app y te das cuenta de que para pintar **una sola pantalla** necesitas:

```
GET /visits?visitor=me&upcoming=true      → mi próxima reserva
GET /enclosures?near=<lat,lng>            → atracciones cercanas
GET /capacity?enclosures=[1,2,3]          → tiempos de cola de cada una
GET /enclosures/status?ids=[1,2,3]        → ¿alguna en cuarentena?
```

Cuatro llamadas. Desde un móvil. Con la conexión de mierda que hay dentro de un parque lleno de gente y vallas electrificadas. El usuario mira una pantalla en blanco mientras tu app hace malabares. (Por qué cuatro viajes al servidor duelen tanto —y cuándo van en serie o en paralelo— es justo lo que desglosamos en [10 · Latencia y el coste de la red](10-latencia.md).)

Tienes dos salidas malas:

1. **Que el frontend orqueste las 4 llamadas** y junte todo en el cliente. Lento, frágil, y acabas metiendo lógica de "qué es cercano" o "qué cola es relevante" en el móvil (hola otra vez, [capítulo 02](02-responsabilidades.md)).
2. **Hinchar el servicio de `visits`** para que devuelva también colas y alertas. Lo arreglas para el móvil... y rompes la web y los tótems, que no necesitan nada de eso. Acoplaste un servicio de dominio a una pantalla concreta.

El problema de fondo: tus servicios de dominio están diseñados para ser **genéricos y reutilizables**, pero ninguna pantalla consume datos genéricos. Cada pantalla quiere **una forma específica**. Falta una pieza en el medio. Esa pieza es el **BFF**.

---

## Conceptos clave

### Dos trabajos distintos que solemos confundir

Hay dos responsabilidades que parecen la misma pero no lo son:

- **Tener la verdad y las reglas** → eso es un **servicio de dominio**. Es el dueño del dato, ejecuta la lógica de negocio, es la fuente de verdad. Genérico, porque le sirve a todos.
- **Adaptar esa verdad a una pantalla concreta** → eso es un **BFF**. No decide nada de negocio; agrega, recorta y da forma a lo que un cliente concreto necesita.

Confundir las dos es la raíz de casi todos los líos de esta capa. El servicio de dominio **piensa**; el BFF **traduce**.

### Qué es un BFF (Backend For Frontend)

Un **BFF** es un backend fino y dedicado a **un solo tipo de cliente**. Su trabajo es estar pegado a una experiencia concreta (la app móvil, la web) y darle a sus pantallas **exactamente lo que necesitan, en la forma que lo necesitan**, hablando por detrás con los servicios de dominio.

```mermaid
flowchart TD
    subgraph CL["CLIENTES"]
        W["Web"]
        M["Móvil"]
        T["Tótems"]
    end
    subgraph BF["BFFs · adaptan, agregan, recortan"]
        BW["BFF Web"]
        BM["BFF Móvil"]
        BT["BFF Tótem"]
    end
    W --> BW
    M --> BM
    T --> BT
    BW --> S
    BM --> S
    BT --> S
    S["<b>SERVICIOS DE DOMINIO</b><br/>visits · enclosures · capacity · payments · dinosaurs<br/><i>la verdad y las reglas</i>"]
```

La home del móvil pasa de 4 llamadas a **una**: `GET /home` contra el BFF móvil. El BFF hace las 4 llamadas a los servicios (por la red interna del datacenter, rapidísima, no por el 3G del parque), las junta, recorta lo que el móvil no usa, y devuelve un único JSON listo para pintar.

### La regla de oro: el BFF NO tiene lógica de negocio

Esto es lo que separa un BFF de un desastre. El BFF **agrega y adapta**, pero **no decide**. El precio de la entrada, si una cancelación lleva penalización, si un recinto puede abrirse: eso vive en los servicios de dominio. Siempre.

Si te descubres calculando un descuento o validando una transición de estado en el BFF, **párate**. Acabas de duplicar una regla de negocio fuera de su dueño, y volvemos al problema del [capítulo 02](02-responsabilidades.md): dos fuentes de verdad, inconsistencia garantizada.

El BFF puede: juntar respuestas de 3 servicios, renombrar campos, quitar los 40 campos que esta pantalla no usa, convertir formatos, ordenar una lista por "cercanía". El BFF no puede: decidir cuánto cuesta algo, quién puede hacer qué, o si una operación es válida.

### Un BFF por tipo de cliente (no uno para todos)

La tentación, cuando ya tienes el BFF móvil, es enchufarle también la web "para no duplicar". **No lo hagas.** En el momento en que un BFF sirve a dos clientes distintos, vuelve a ser una API genérica que no le sirve bien a ninguno: cada cambio para el móvil arriesga romper la web. El valor del BFF es justamente que **puede ser egoísta**: solo le importa su cliente.

Duplicar algo de código entre el BFF web y el móvil está bien. Es el precio de que cada uno evolucione a su ritmo. Es [un acoplamiento que NO quieres](19-antipatrones.md) a cambio de una duplicación que sí toleras.

### BFF no es lo mismo que API Gateway

Se confunden mucho. No son lo mismo:

- **API Gateway**: una puerta de entrada **genérica** para todo el tráfico. Se encarga de cosas transversales: autenticación, rate limiting, enrutado, logging. No conoce ninguna pantalla. Es infraestructura.
- **BFF**: backend **específico** de un cliente. Conoce sus pantallas íntimamente y les da forma a los datos. Es producto.

A menudo conviven: el tráfico entra por el Gateway (que valida el token) y este enruta al BFF correspondiente. No eliges "Gateway o BFF"; resuelven problemas distintos.

### ¿BFF o GraphQL?

GraphQL ataca el mismo dolor, que cada pantalla quiere una forma distinta de los datos, pero desde otro ángulo: en vez de que el backend prepare la forma, deja que **el cliente pida exactamente los campos que quiere** en una sola query. Para una app con muchísimas pantallas que combinan datos de formas impredecibles, puede ahorrarte tener que mantener mil endpoints en el BFF.

No son excluyentes: hay quien monta GraphQL **dentro** del BFF. La pregunta no es "¿Cuál es mejor?" sino "¿Mi dolor es que cada pantalla quiere campos distintos?" → GraphQL, o "¿Necesito orquestar varios servicios y proteger al cliente de su complejidad?" → BFF. Repasa la tabla de estilos del [capítulo 04](04-diseno-api.md).

### Cuándo un BFF es buena idea... y cuándo es un tiro en el pie

Un BFF **no es gratis**: es un servicio más que desplegar, monitorear, mantener y por el que pasan tus requests (un salto de red extra). Vale la pena cuando:

- Tienes **varios clientes distintos** con necesidades de datos muy diferentes (web vs móvil vs TV).
- Tus pantallas necesitan **agregar varios servicios** y no quieres esa orquestación en el cliente.
- El **equipo de frontend quiere moverse solo**, sin depender del calendario del equipo de cada servicio.
- Necesitas **recortar el payload** para clientes con poco ancho de banda o batería (móvil).

Es **over-engineering** cuando:

- Tienes **un solo cliente** y una API que ya le encaja bien.
- Tu backend es CRUD sencillo sobre pocos recursos.
- El BFF sería un **proxy tonto** que solo reenvía la llamada sin agregar ni adaptar nada. Si tu BFF no junta, no recorta ni da forma, no es un BFF: es latencia con pasos extra.

---

## Ejemplo real

La home del móvil, bien resuelta. El BFF móvil expone **una** capacidad pensada para esa pantalla:

```
GET /home
Authorization: Bearer <token-del-visitante>

# Respuesta: TODO lo que la home necesita, ya con forma, en un solo viaje
200 OK
{
  "nextReservation": {
    "enclosure": "Valle de los Gallimimus",
    "slot": "14:30",
    "status": "confirmed"
  },
  "nearbyQueues": [
    { "enclosure": "T-Rex Kingdom", "waitMinutes": 75, "distanceM": 120 },
    { "enclosure": "Laguna Mosasaurus", "waitMinutes": 20, "distanceM": 300 }
  ],
  "safetyAlert": {
    "level": "warning",
    "message": "El recinto del T-Rex está en cuarentena. Mantén distancia."
  }
}
```

Por detrás, el BFF orquesta, pero **no decide**:

```ts
// BFF MÓVIL — GET /home
async function getHome(visitorId: string, location: GeoPoint) {
  // 4 llamadas a servicios de dominio, por la red interna (rápida),
  // en paralelo: el BFF no espera una para lanzar la siguiente.
  const [reservation, nearby] = await Promise.all([
    visitsService.nextReservation(visitorId), // la verdad vive ahí
    enclosuresService.near(location, { limit: 3 }), // la regla de "cercano" vive ahí
  ]);

  const ids = nearby.map((e) => e.id);
  const [queues, statuses] = await Promise.all([
    capacityService.waitTimes(ids), // los tiempos los calcula capacity
    enclosuresService.statuses(ids), // los estados los conoce enclosures
  ]);

  // El BFF SOLO da forma: junta, recorta, ordena, traduce para ESTA pantalla.
  return {
    nextReservation: pickReservationFields(reservation),
    nearbyQueues: zipQueues(nearby, queues), // une dos respuestas en una
    safetyAlert: toAlert(statuses), // ¿hay alguno en cuarentena? → aviso
  };
}
```

Y el frontend móvil hace **una sola cosa**:

```tsx
function HomeScreen() {
  const { data } = useQuery(["home"], () => api.getHome());
  if (!data) return <Skeleton />;

  return (
    <>
      <NextReservationCard reservation={data.nextReservation} />
      {data.safetyAlert && <SafetyBanner alert={data.safetyAlert} />}
      <QueueList queues={data.nearbyQueues} />
    </>
  );
}
```

Fíjate en el reparto: `visitsService` sabe cuál es tu próxima reserva (la verdad). `enclosuresService` sabe qué es "cercano" (la regla). `capacityService` calcula las colas (el cálculo). El **BFF no sabe ninguna de esas cosas**: solo las pide, las junta y les da la forma que la home necesita. El frontend, todavía más tonto: solo pinta. Cada uno en su sitio.

---

## Anti-patrones

### 🚫 El BFF que se llena de lógica de negocio

Empieza inocente: "calculo aquí el precio total para no hacer otra llamada". Tres meses después, el BFF decide descuentos, valida transiciones y aplica reglas que también viven en los servicios. Ahora tienes la regla en **dos sitios** y vuelven todos los problemas del [capítulo 02](02-responsabilidades.md). **El BFF adapta, no decide.**

### 🚫 Un BFF para gobernarlos a todos

Montas un BFF y, para "ahorrar", le enchufas la web, el móvil y los tótems. Felicidades: reinventaste la API genérica. Cada cambio para el móvil pone en riesgo la web. El BFF solo aporta valor cuando es **egoísta y monocliente**. Si sirve a varios, dejó de ser un BFF.

### 🚫 El BFF proxy tonto

Tu BFF recibe `GET /visits` y hace... `GET /visits` al servicio y devuelve la respuesta tal cual. No agrega, no recorta, no da forma. No es un BFF: es un salto de red extra, más latencia y un servicio más que mantener a cambio de **cero** valor. Si no transforma nada, no debería existir.

### 🚫 El frontend orquestando microservicios

El espejo del anterior. Tienes 5 servicios de dominio y, sin BFF, cada cliente hace las 5 llamadas, las junta a mano y queda **acoplado directo** a esos 5 contratos. El problema de verdad no es el número de llamadas: es que cuando uno de esos servicios cambia su forma, el cambio **sube hasta el cliente**. Y el cliente es lo más caro de tocar: una app nativa hay que republicarla y esperar a que la gente actualice; mientras tanto, las versiones viejas quedan rotas.

¿La mejora del BFF? Ojo, **no** es "tocar menos sitios": si un servicio cambia, sí, retocas el BFF —y si tienes varios clientes, varios BFF—. La mejora es **dónde** lo tocas y **a quién deja de tocar**. El cambio del servicio **muere en el BFF**: ajustas una capa de servidor (deploy al instante, todos los usuarios al momento) y el cliente, que sigue viendo el mismo contrato estable, ni se entera. El BFF **absorbe** el cambio en un sitio barato en vez de propagarlo al caro. Esa —más que pasar de 5 llamadas a 1— es la razón del patrón. Y la cuenta, para que no te líes: un BFF **por cliente** (es monocliente), no uno por servicio.

---

## Preguntas que deberías hacerte

- **¿Esta lógica es adaptación o es negocio?** Si es negocio, no va en el BFF; va en el servicio de dominio.
- **¿Cuántas llamadas hace mi pantalla para pintarse?** Si son muchas y las orquesta el cliente, quizá necesitas un BFF.
- **¿Mis clientes (web, móvil, TV) necesitan formas muy distintas de los datos?** Si sí, un BFF por cliente. Si todos quieren lo mismo, probablemente no hace falta.
- **¿Mi BFF transforma de verdad, o solo reenvía?** Si solo reenvía, sobra.
- **¿Estoy a punto de meter una segunda app en este BFF?** Párate: mejor un BFF nuevo que un BFF compartido.
- **¿Mi dolor es "campos distintos por pantalla" o "agregar varios servicios"?** Lo primero apunta a GraphQL; lo segundo, a BFF.

---

## Recursos recomendados

- **"Backends For Frontends"** — Sam Newman (samnewman.io). El artículo de referencia sobre el patrón, del propio autor de _Building Microservices_.
- **"Building Microservices"** — Sam Newman. El libro entero para entender dónde encaja esta pieza en un sistema distribuido (lo verás en el [capítulo 14](14-distribuidos.md)).
- **El caso de SoundCloud** — donde nació el patrón BFF. Busca sus charlas sobre cómo pasaron de una API monolítica a BFFs por cliente.
- **Capítulo [02 · Responsabilidades y límites](02-responsabilidades.md)** — la base de todo esto: por qué la lógica de negocio jamás puede vivir en el BFF.
- **Capítulo [04 · Diseño de APIs](04-diseno-api.md)** — cómo diseñas los endpoints (del servicio o del BFF) con criterio.
