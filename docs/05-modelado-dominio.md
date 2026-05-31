# 05 · Modelado de dominio

> ¿Estamos modelando negocio o tablas?

---

## Problema

Te toca modelar el recinto del parque. Miras la base de datos, ves la tabla `enclosures`, y traduces sus columnas a un tipo:

```ts
type Enclosure = {
  id: string;
  name: string;
  status: string; // "open" | "closed" | "quarantine" | ... lo que sea
  hasDinosaur: boolean;
  dinosaurType: string | null;
  visitorsInside: number;
  isLocked: boolean;
};
```

Limpio, mapea 1:1 con la tabla, el ORM lo escupe solito. Y está **podrido por dentro**.

Porque este tipo permite escribir cosas que en el parque **no pueden existir**:

```ts
const enclosure: Enclosure = {
  id: "e_trex",
  name: "T-Rex Kingdom",
  status: "open", // abierto...
  hasDinosaur: true,
  dinosaurType: "T-Rex", // ...con un T-Rex dentro...
  visitorsInside: 47, // ...y 47 visitantes...
  isLocked: false, // ...y la puerta sin cerrar.
};
```

El compilador dice que está perfecto. La realidad dice que tienes 47 personas a punto de ser el almuerzo. ¿Y `status: "open"` con `isLocked: true`? ¿Está abierto o cerrado? ¿`hasDinosaur: false` pero `dinosaurType: "Velociraptor"`? El tipo permite **estados imposibles**, y cada estado imposible es un bug esperando su turno.

El problema no es la base de datos. El problema es que modelaste **la tabla en vez del negocio**. Una tabla es un montón de columnas sin reglas. Tu negocio tiene reglas que **siempre** deben cumplirse: _un recinto con un carnívoro suelto no puede estar abierto al público_. Eso no es una columna. Es una **invariante**. Y tu modelo no la conoce.

Modelar dominio es justo eso: construir tipos y objetos donde **lo imposible no se pueda ni escribir**.

---

## Conceptos clave

### Una tabla no es un modelo de dominio

La tabla es un **detalle de cómo guardas** los datos. El modelo de dominio es **qué es y cómo se comporta** tu negocio. No son lo mismo, y dejar que la tabla mande sobre el modelo es el error original del que salen casi todos los demás.

La tabla `enclosures` guarda filas. El recinto del parque _abre_, _entra en cuarentena_, _se cierra de emergencia_, y tiene la regla sagrada de no exponer visitantes a un depredador suelto. Esas acciones y esas reglas son el dominio. La tabla es solo dónde acaban los datos al final del día.

### Lenguaje ubicuo: nombra las cosas como el negocio las nombra

Si en el parque dicen "poner un recinto en cuarentena", tu código dice `enclosure.quarantine()`, no `updateStatusFlag(3)`. El **lenguaje ubicuo** es usar las mismas palabras que usa la gente de negocio, en el código, en la API y en las conversaciones. Cuando el dev, el guarda y el de producto dicen "cuarentena" y todos significan exactamente lo mismo, desaparece una clase entera de malentendidos.

Un `status: string` con valores mágicos (`"3"`, `"st_q"`) es lo contrario: nadie sabe qué significan sin abrir otra pestaña.

### Entidades y value objects

Dos piezas básicas para construir un modelo:

- **Entidad**: tiene **identidad** propia que persiste en el tiempo. Una `Visit` con su `id` sigue siendo la misma reserva aunque cambies su hora. Dos visitas con los mismos datos pero distinto `id` son **distintas**.
- **Value object**: se define **por su valor**, no tiene identidad. `Money(80, "EUR")` es intercambiable con cualquier otro `Money(80, "EUR")`: son el mismo valor. Son **inmutables** y **se validan a sí mismos**.

El value object es el arma secreta contra los datos absurdos. Un `Money` que no puede ser negativo, un `DateRange` donde el fin no puede ser anterior al inicio, una `Capacity` que no baja de cero:

```ts
class Money {
  private constructor(
    readonly amount: number,
    readonly currency: string,
  ) {}

  static of(amount: number, currency: string): Money {
    if (amount < 0) throw new Error("El dinero no puede ser negativo");
    return new Money(amount, currency);
  }
}
```

A partir de aquí, en TODO tu sistema, un `Money` negativo **no puede existir**. No tienes que acordarte de validarlo en cada sitio: es imposible de construir. Eso es modelar.

### Invariantes: las reglas que SIEMPRE se cumplen

Una **invariante** es una regla que debe ser verdad en todo momento, pase lo que pase. "Un recinto abierto al público no puede tener un carnívoro suelto" es una invariante. "El aforo nunca supera la capacidad máxima" es otra.

La clave: **el modelo las hace cumplir él mismo**. No confías en que quien usa el objeto se acuerde de validar. El objeto se niega a entrar en un estado inválido. Si no puedes construir un recinto abierto con un T-Rex suelto, ese bug **no existe**, en ningún cliente, para siempre.

### Modelo rico vs modelo anémico

- **Modelo anémico**: los objetos son sacos de datos con getters y setters, sin comportamiento. Toda la lógica vive fuera, en "servicios" o "managers" que manipulan esos sacos desde afuera. Es la tabla disfrazada de objeto.
- **Modelo rico**: el comportamiento vive **junto a los datos que protege**. El recinto sabe abrirse, cerrarse y ponerse en cuarentena, y al hacerlo se asegura de no violar sus invariantes.

```ts
// Anémico: el recinto es tonto, la regla vive en otro lado (y se puede saltar)
enclosure.status = "open"; // nadie comprobó si hay un T-Rex suelto

// Rico: el recinto protege su propia regla
enclosure.reopen(); // lanza si las condiciones de seguridad no se cumplen
```

### Haz que los estados imposibles no se puedan representar

Esto te va a sonar, porque es **el mismo principio que usas en el frontend** con las uniones discriminadas de TypeScript. En vez de un puñado de booleanos y nullables que permiten combinaciones absurdas, modelas los estados de forma que **lo inválido no se pueda ni escribir**:

```ts
// ❌ "Boolean soup": permite estados imposibles
type Request = {
  isLoading: boolean;
  data?: Data;
  error?: Error; // ¿isLoading true Y error? ¿data Y error a la vez?
};

// ✅ Unión discriminada: solo existen los estados que existen de verdad
type Request =
  | { status: "loading" }
  | { status: "success"; data: Data }
  | { status: "error"; error: Error };
```

Lo que haces con el estado de un `fetch` es exactamente lo que el backend debe hacer con el estado de un recinto. Modelar dominio **no es una técnica de backend**: es una forma de pensar que ya aplicas, llevada a las reglas del negocio.

### Por qué esto te importa a ti, frontend

Porque **la forma del modelo del backend se filtra hasta tu pantalla**. Un backend que modeló tablas te expone sacos de datos anémicos y te empuja la lógica a ti (vuelve al [capítulo 02](02-responsabilidades.md)). Un backend que modeló dominio te expone **capacidades y estados con significado** (`confirmed`, `cancelled`, `quarantine`), y tu trabajo se vuelve lo que debe ser: pintar la verdad, no reconstruirla.

Y cuando te sientes en la mesa de diseño (que es a donde va esta guía), poder decir _"ese `status: string` permite estados imposibles, modelémoslo como una máquina de estados con transiciones válidas"_ es hablar de igual a igual con el backend.

---

## Ejemplo real

Modelemos el recinto **bien**. Estados reales, transiciones válidas, invariantes que el objeto protege solo.

```ts
// Lenguaje ubicuo: estos son los estados que el negocio reconoce, ni uno más.
type EnclosureState =
  | { kind: "operational" } // abierto al público
  | { kind: "quarantine"; reason: string } // cerrado por sanidad
  | { kind: "lockdown"; since: Date } // emergencia: depredador suelto
  | { kind: "maintenance" };

class Enclosure {
  private constructor(
    readonly id: string,
    readonly name: string,
    private state: EnclosureState,
    private readonly occupant: Dinosaur | null,
    private visitorsInside: number,
  ) {}

  // La invariante sagrada, en UN solo sitio. Imposible de saltarse.
  reopen(): void {
    if (this.occupant?.isPredator && !this.occupant.isContained) {
      throw new DomainError(
        "No se puede abrir un recinto con un depredador no contenido.",
      );
    }
    if (this.state.kind === "lockdown") {
      throw new DomainError("Sal del lockdown antes de reabrir.");
    }
    this.state = { kind: "operational" };
  }

  lockdown(): void {
    // Una emergencia se puede declarar desde cualquier estado. Siempre válida.
    this.state = { kind: "lockdown", since: new Date() };
    this.visitorsInside = 0; // evacuación: parte del invariante
  }
}
```

Mira lo que acabas de blindar:

- **`status: "open"` con T-Rex suelto ya no se puede construir.** `reopen()` lo impide. La invariante vive en un sitio, no esparcida por 4 clientes.
- **Los estados imposibles desaparecieron.** No hay `isLocked` + `status` contradiciéndose: hay **un** estado, y solo puede ser uno de los cuatro que el negocio reconoce.
- **El comportamiento vive con el dato.** Nadie hace `enclosure.state = ...` desde fuera; pide `lockdown()` y el recinto se encarga de quedar consistente.

Y esto sube hasta tu API y tu pantalla. El [capítulo 04](04-diseno-api.md) expone una **capacidad**, no una tabla:

```
POST /enclosures/e_trex/lockdown      # un verbo del negocio, no un PUT genérico
```

Y el frontend recibe un estado **con significado** y solo decide cómo pintarlo:

```tsx
function EnclosureBadge({ state }: { state: EnclosureState }) {
  switch (state.kind) {
    case "operational":
      return <Badge color="green">Abierto</Badge>;
    case "quarantine":
      return <Badge color="amber">Cuarentena: {state.reason}</Badge>;
    case "lockdown":
      return <Badge color="red">⚠ EMERGENCIA</Badge>;
    case "maintenance":
      return <Badge color="gray">Mantenimiento</Badge>;
  }
}
```

El `switch` es **exhaustivo**: si mañana el negocio añade un estado, TypeScript te obliga a contemplarlo aquí. Del modelo de dominio a la pantalla, sin un solo estado imposible por el camino. Eso es pensar en sistemas.

---

## Anti-patrones

### 🚫 Modelar la base de datos en vez del negocio

El pecado original. Tu tipo es un reflejo 1:1 de las columnas: `status: string`, banderas booleanas, nullables por todos lados. Mapea perfecto con el ORM y permite mil estados imposibles. La tabla es **cómo guardas**; el dominio es **qué es**. No los confundas.

### 🚫 El modelo anémico

Objetos que son puros getters y setters, sin comportamiento, y toda la lógica en "servicios" que los manipulan desde fuera. Martin Fowler lo llamó _anti-patrón_ con nombre y apellido. Si tu entidad no protege sus propias reglas, cualquiera puede ponerla en un estado inválido. Es la tabla con un disfraz de objeto.

### 🚫 Obsesión por los primitivos (_primitive obsession_)

Representar `Money` como `number`, un email como `string`, una franja horaria como dos `Date` sueltas. Cada primitivo es una invariante que **no estás protegiendo**: el `number` puede ser negativo, el `string` puede no tener `@`, el fin puede ser anterior al inicio. Envuélvelos en value objects que se validen solos y el problema desaparece de raíz.

### 🚫 Dejar que el ORM dicte tu dominio

"Como Prisma/TypeORM genera estos tipos, ese es mi modelo." No. El ORM modela **persistencia**. Si dejas que su esquema sea tu dominio, acabas con un modelo anémico y atado a la base de datos: el día que cambias una tabla, cambias tu negocio entero. El dominio manda; la persistencia se adapta.

### 🚫 Cerebro de CRUD

Pensar todo en términos de _create / read / update / delete_ en vez de **acciones del negocio**. "Actualizar el recinto a estado 3" en vez de "poner el recinto en cuarentena". El CRUD te hace modelar tablas; el negocio piensa en verbos. Lo viste desde la API en el [capítulo 04](04-diseno-api.md); aquí es la misma enfermedad un nivel más abajo.

---

## Preguntas que deberías hacerte

- **¿Mi tipo permite escribir estados que en el negocio no pueden existir?** Si sí, te falta modelar: hazlos irrepresentables.
- **¿Estoy modelando lo que el negocio hace, o las columnas de una tabla?** Si tus tipos huelen a `SELECT *`, modelaste la DB.
- **¿Quién protege esta invariante?** Si la respuesta es "cada quien que use el objeto se acuerda de validar", nadie la protege.
- **¿Esto debería ser un `string`/`number`, o un value object que se valide solo?** Dinero, fechas, emails, rangos: casi nunca son primitivos.
- **¿El comportamiento vive con el dato, o en un 'service' que manipula sacos tontos?** Lo segundo es un modelo anémico.
- **¿Uso las palabras del negocio en mi código, o flags y números mágicos?** Si un guarda no entendería tus nombres, te falta lenguaje ubicuo.

---

## Recursos recomendados

- **"Domain-Driven Design"** — Eric Evans. El libro que puso nombre a todo esto (entidades, value objects, lenguaje ubicuo). Denso pero fundacional.
- **"Domain Modeling Made Functional"** — Scott Wlaschin. El más cercano a un frontend: enseña a hacer estados imposibles irrepresentables con tipos, justo lo que ya haces con uniones discriminadas. Empieza por aquí.
- **"Anemic Domain Model"** — Martin Fowler (martinfowler.com). El artículo corto que explica por qué los objetos sin comportamiento son un anti-patrón.
- **"Implementing Domain-Driven Design"** — Vaughn Vernon. El "cómo" práctico, cuando quieras bajar la teoría de Evans a código.
- **Capítulo [02 · Responsabilidades y límites](02-responsabilidades.md)** — dónde vive la regla; este capítulo es el siguiente paso: cómo la modelas.
- **Capítulo [04 · Diseño de APIs](04-diseno-api.md)** — cómo un modelo de dominio bien hecho se expone como capacidades, no como tablas.
