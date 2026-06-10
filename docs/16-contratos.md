# 16 · Contratos

> ¿Por qué se rompe mi frontend si yo no toqué nada?

---

## Problema

Viernes por la tarde. Tu app del parque lleva semanas funcionando perfecta. No has tocado una línea en días. Y de repente, la pantalla de detalle del visitante empieza a mostrar `undefined` por todas partes y la consola escupe `Cannot read properties of undefined`.

Tú no cambiaste nada. ¿Quién, entonces?

El equipo de backend. Esa mañana hicieron una "pequeña mejora": el campo que devolvía el endpoint `/visitors/:id` como `name` ahora se llama `fullName`, más descriptivo. Para ellos, un cambio trivial, un rename. Desplegaron, sus tests pasaron, a casa.

Pero tu front tenía esto, en cuarenta sitios:

```tsx
<h1>{visitor.name}</h1>   // ahora visitor.name es undefined, porque el campo es fullName
```

Nadie te avisó. No saltó ningún error en el despliegue del backend. Sus tests pasaron porque probaban **su** código, no el tuyo. El fallo apareció en producción, en el navegador del usuario, un viernes, y la primera persona en enterarse fue un visitante mirando `undefined` donde debería estar su nombre.

Aquí está el problema de fondo: entre tu frontend y el backend hay un **acuerdo implícito** sobre qué forma tienen los datos —que existe un campo `name`, que es un string, que siempre viene—. Ese acuerdo es un **contrato**. Y el drama es que era un contrato **de palabra**: nadie lo escribió, nadie lo verifica, y cualquiera de los dos lados puede romperlo sin enterarse hasta que un usuario sufre las consecuencias. Este capítulo va de convertir ese apretón de manos invisible en un contrato **explícito, verificable y compartido**.

---

## Conceptos clave

### El contrato es la frontera, y vive entre los dos equipos

Cada vez que tu front consume un endpoint, dependes de un montón de supuestos: que la ruta existe, que acepta estos parámetros, que devuelve esta forma, con estos campos, de estos tipos. Eso es el contrato de la API. Es **la frontera** entre dos mundos que evolucionan por separado.

La clave que mucha gente no ve: el contrato **no pertenece al backend**. Pertenece a los dos. El backend lo ofrece, pero el frontend lo consume, y un cambio que para el backend es inofensivo —renombrar un campo— para el frontend es una bomba. Tratar el contrato como "cosa del backend" es lo que te deja indefenso ante el rename del viernes.

### Breaking change: el cambio que rompe a quien te consume

No todos los cambios son iguales. La distinción que tienes que tener grabada:

```text
NO rompe (compatible hacia atrás)        SÍ rompe (breaking change)
─────────────────────────────────       ──────────────────────────
+ añadir un campo nuevo opcional         - eliminar un campo
+ añadir un endpoint nuevo               - renombrar un campo (name → fullName)
+ aceptar un parámetro opcional más      - cambiar el tipo (string → number)
+ relajar una validación                 - hacer obligatorio algo que era opcional
                                         - cambiar el significado de un valor
```

La regla de oro: **añadir suele ser seguro; quitar, renombrar o cambiar el tipo, casi nunca**. El rename del inicio fue un breaking change disfrazado de mejora. Quien rompe un contrato tiene que **saber que lo está rompiendo**, y eso solo pasa si el contrato es explícito.

### El contrato explícito: una sola fuente de verdad de la forma

La solución no es "comunicarse mejor" (eso es humano y falla). Es escribir el contrato en un sitio que ambos lados puedan leer y, mejor aún, del que se pueda generar código. La herramienta estándar para APIs REST es **OpenAPI** (antes Swagger): un documento, normalmente generado desde el propio backend, que describe **exactamente** cada endpoint, sus parámetros y la forma de cada respuesta.

```text
Antes:  "el endpoint devuelve los datos del visitante" (en la cabeza de alguien)
Ahora:  GET /visitors/{id} → 200 → { id: string, fullName: string, ticketType: enum }
        (escrito, versionado, leíble por máquinas)
```

Para GraphQL ([capítulo 04](04-diseno-api.md)) esto viene de serie: el **schema** ES el contrato, y es obligatorio. Para gRPC, lo es el archivo `.proto`. La idea es la misma en todos: una **descripción formal y única** de la forma, que deja de vivir en la memoria de la gente.

### Tipos generados: que el contrato llegue a tu editor

Aquí es donde esto se vuelve mágico para ti. Si el contrato está escrito en OpenAPI o GraphQL, puedes **generar los tipos de TypeScript automáticamente** a partir de él. Tu `Visitor` ya no lo escribes tú a mano adivinando: lo genera una herramienta desde la verdad del backend.

¿Y qué pasa el viernes del rename? Que el backend regenera el contrato, tú regeneras los tipos, y **TypeScript te marca los cuarenta `visitor.name` en rojo** antes de desplegar. El breaking change deja de explotar en el navegador del usuario y explota en tu editor, donde es barato arreglarlo. El contrato pasó de "acuerdo de palabra" a "error de compilación".

```text
Backend cambia el contrato → regeneras tipos → tsc falla en tu CI → lo arreglas ANTES de producción
                                                  ↑
                              aquí muere el undefined del viernes
```

### Validación en runtime: los tipos no te protegen en la frontera

Cuidado con una trampa: los tipos de TypeScript **desaparecen al compilar**. Si declaras que la respuesta es `Visitor`, TypeScript te cree, pero **en tiempo de ejecución no comprueba nada**. Si el backend manda algo distinto, tu app lo traga y revienta más adelante, lejos del origen.

La frontera con el exterior —lo que entra por un `fetch`— es justo donde necesitas **validar de verdad, en runtime**. Herramientas como **Zod** o **Valibot** definen un esquema que comprueba la forma real de los datos al recibirlos:

```ts
const Visitor = z.object({ id: z.string(), fullName: z.string(), ticketType: z.enum(["day", "annual"]) });
type Visitor = z.infer<typeof Visitor>; // el tipo SALE del esquema: una sola fuente
```

Ahora, si el backend rompe el contrato en producción, te enteras **en el punto exacto donde entró el dato malo**, con un error claro, en vez de un `undefined` que viaja por media app antes de estallar. Es el principio de [validar en los bordes](02-responsabilidades.md): no te fíes de lo que cruza la frontera, ni siquiera de tu propio backend.

### Versionado: cómo evolucionar sin romper

A veces un breaking change es inevitable. La respuesta civilizada no es "romper y avisar": es **versionar**. Mantienes la versión vieja viva mientras los clientes migran:

- **Versión en la ruta**: `/v1/visitors` y `/v2/visitors` conviven. Simple y explícito.
- **Campos en transición**: durante un tiempo el endpoint devuelve `name` **y** `fullName`. Los clientes migran a su ritmo y luego retiras el viejo (con aviso). Es lo que el backend del viernes debería haber hecho.

La idea madre: en una API pública o consumida por equipos distintos, **nunca tiras de la alfombra**. Das un camino de migración. Esto enlaza con la idempotencia y la tolerancia a cambios del [capítulo 14](14-distribuidos.md): los sistemas que duran son los que evolucionan sin obligar a todos a moverse a la vez.

### Contract testing: verificar el acuerdo en CI

El siguiente nivel, para que ni siquiera dependas de regenerar tipos a mano: los **tests de contrato**. El consumidor (tu front) declara qué espera de la API ("necesito que `/visitors/:id` devuelva un `fullName` string"), y esa expectativa se verifica **contra el backend en cada despliegue**. Herramientas como **Pact** hacen esto: si el backend rompe algo de lo que tú dependes, **su** CI falla, no tu producción. El contrato se convierte en una prueba automática que protege a ambos lados.

---

## Ejemplo real

El consumo del visitante, blindado: tipos generados desde el contrato y validación en runtime en la frontera. Si el backend rompe el acuerdo, te enteras en el sitio correcto y en el momento correcto.

```ts
// 1. EL CONTRATO como esquema de validación. De aquí sale el tipo: una sola verdad.
//    (En un proyecto real, este esquema o sus tipos se generan desde el OpenAPI del backend.)
import { z } from "zod";

export const VisitorSchema = z.object({
  id: z.string(),
  fullName: z.string(),                    // el campo nuevo, explícito
  ticketType: z.enum(["day", "annual"]),
  enclosureId: z.string(),
});
export type Visitor = z.infer<typeof VisitorSchema>;
```

```ts
// 2. VALIDAR EN LA FRONTERA. El fetch no devuelve "lo que diga el backend":
//    devuelve algo que hemos COMPROBADO que cumple el contrato.
async function getVisitor(id: string): Promise<Visitor> {
  const raw = await api.get(`/visitors/${id}`);

  const result = VisitorSchema.safeParse(raw);
  if (!result.success) {
    // El backend rompió el contrato. Nos enteramos AQUÍ, con detalle, no con un
    // undefined que estalla tres pantallas más allá.
    observability.captureError(result.error, { event: "contract_violation", endpoint: "/visitors/:id" });
    throw new Error("La respuesta del servidor no cumple el contrato esperado.");
  }
  return result.data; // a partir de aquí, el dato es de fiar y está tipado
}
```

```tsx
// 3. EL CONSUMO. Si el backend renombra fullName, TypeScript marca esto en rojo
//    al regenerar el tipo, y el safeParse lo cazaría en runtime. Doble red de seguridad.
function VisitorHeader({ visitor }: { visitor: Visitor }) {
  return <h1>{visitor.fullName}</h1>;
}
```

Compara los dos viernes:

```mermaid
flowchart TD
    A["Backend renombra name → fullName"] --> B{¿Contrato explícito?}
    B -->|"❌ Sin contrato (de palabra)"| C["TS no se entera<br/>el dato llega mal en silencio"]
    C --> D["undefined viaja por la app"]
    D --> E["💥 estalla en el navegador<br/>del visitante, viernes 18h"]
    B -->|"✅ Contrato + tipos + Zod"| F["tsc falla al regenerar tipos<br/>safeParse falla en la frontera"]
    F --> G["error claro en el punto exacto<br/>ANTES de producción"]
    G --> H["lo arreglas en 5 min, nadie lo sufre"]
```

El cambio del backend es el mismo en los dos caminos. Lo que cambia es **dónde y cuándo te enteras**: con contrato explícito, en tu editor y tu CI, barato. Sin él, en el navegador del usuario, caro y un viernes. Eso es lo que compra escribir el contrato.

---

## Anti-patrones

### 🚫 Tratar el contrato como un acuerdo de palabra

Asumir la forma de las respuestas "porque lo hablamos" o "porque ahora mismo viene así". Lo no escrito no se puede verificar, y lo que no se verifica se rompe en silencio. El contrato tiene que estar escrito en un sitio que ambos lados lean.

### 🚫 Escribir a mano los tipos de las respuestas de la API

Mantener tus `interface Visitor` copiados a ojo de lo que crees que devuelve el backend. En cuanto el backend cambia, tu tipo miente y TypeScript te da una falsa sensación de seguridad. Genera los tipos desde el contrato, no los inventes.

### 🚫 Confiar en los tipos de TypeScript en la frontera

Castear la respuesta con `as Visitor` y quedarte tranquilo. Eso no comprueba **nada** en runtime: solo le dice a TS "confía en mí". Si el dato real no coincide, revienta lejos del origen. Valida con un esquema (Zod) lo que cruza la frontera.

### 🚫 Romper el contrato sin versionar ni avisar

Renombrar, eliminar o cambiar el tipo de un campo y desplegar como si nada. Para quien te consume es una bomba. Si el cambio es inevitable, versiona (`/v2`) o convive ambos campos un tiempo. Nunca tires de la alfombra.

### 🚫 Confundir "añadir" con "cambiar"

Creer que todo cambio en la API es peligroso, o que ninguno lo es. Añadir un campo opcional es seguro; renombrar uno existente rompe. Saber distinguirlos es lo que te deja evolucionar la API sin miedo y sin descuidos.

### 🚫 Dejar que el front sea el primero en descubrir el breaking change... en producción

Que la señal de "el contrato cambió" sea un usuario con `undefined` en pantalla. Esa señal tiene que llegar antes: en el `tsc` de tu CI, en un test de contrato, en el `safeParse`. Si tu primera alerta es un ticket de soporte, el contrato no te está protegiendo.

---

## Preguntas que deberías hacerte

- **¿Dónde está escrito el contrato de esta API?** Si la respuesta es "en la cabeza de alguien" o "míralo en la respuesta", no hay contrato, hay un acuerdo de palabra esperando a romperse.
- **¿Mis tipos los genero desde el contrato o los escribo a mano?** A mano, mienten en cuanto el backend cambia.
- **¿Valido en runtime lo que entra por la frontera?** Los tipos de TS desaparecen al compilar; en el borde necesitas un esquema real.
- **Este cambio en la API, ¿añade o quita?** Añadir suele ser seguro; quitar, renombrar o cambiar el tipo es un breaking change.
- **Si el backend rompe algo de lo que dependo, ¿dónde me entero?** Si la respuesta es "en producción", te falta contrato explícito, tipos generados o un test de contrato.
- **¿Hay un camino de migración o estoy tirando de la alfombra?** Versionar o convivir campos es la diferencia entre evolucionar y romper.

---

## Recursos recomendados

- **OpenAPI Specification (swagger.io)** — el estándar para describir APIs REST. Aprende a leer un documento OpenAPI: es el contrato hecho explícito.
- **`openapi-typescript` / GraphQL Code Generator** — las herramientas que generan tipos de TypeScript desde el contrato. Esto es lo que convierte un breaking change en un error de compilación.
- **Zod (documentación)** — validación de esquemas en runtime con inferencia de tipos. La herramienta para blindar la frontera entre tu front y todo lo externo.
- **Pact (pact.io)** — _consumer-driven contract testing_: cómo verificar el contrato automáticamente en CI para que el backend no pueda romperte sin que su propia build falle.
- **Capítulo [04 · Diseño de API](04-diseno-api.md)** — REST, GraphQL y por qué el schema de GraphQL es un contrato obligatorio de serie.
- **Capítulo [02 · Responsabilidades y límites](02-responsabilidades.md)** — el principio de validar en los bordes: nunca te fíes de lo que cruza la frontera, ni de tu propio backend.
