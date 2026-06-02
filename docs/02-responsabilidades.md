# 02 · Responsabilidades y límites

> ¿Dónde debe vivir esta lógica?

---

## Problema

Estás construyendo la app del parque de dinosaurios, la que usan los visitantes para sacar las entradas. El producto pide: _"los visitantes VIP tienen 15% de descuento, y si la compra supera los 100 € el acceso a la zona del T-Rex es gratis."_

Tú, frontend, abres el componente de la entrada y escribes:

```tsx
function TicketSummary({ tickets, visitor }: Props) {
  const subtotal = tickets.reduce((acc, t) => acc + t.price * t.qty, 0);
  const discount = visitor.isVip ? subtotal * 0.15 : 0;
  const trexAccess = subtotal - discount > 100 ? 0 : 25;
  const total = subtotal - discount + trexAccess;

  return <Total value={total} />;
}
```

Funciona. Se ve perfecto. Haces el merge.

**Y acabas de plantar una bomba.**

Tres meses después, el equipo de mobile (app nativa) implementa SU propia versión del cálculo. Un mes más, ponen tótems de autoservicio en la entrada que también calculan precios. Ahora **el descuento VIP vive en tres lugares distintos**. El producto cambia la regla a 20% y... adivina: la web dice 20%, la app dice 15%, el tótem dice 18%. Un visitante paga distinto según por dónde compre.

Peor: un visitante abre las DevTools, cambia `visitor.isVip` a `true`, y se autoaplica el descuento. Y agárrate: si ese mismo patrón decidiera también el **acceso a la zona del T-Rex**, alguien podría editarse el acceso y colarse a una zona con un depredador de 6 toneladas. Porque **la regla de negocio estaba del lado del cliente, que es territorio enemigo.** (Por qué el navegador es territorio enemigo, y qué más puede hacer un usuario hostil contra tu front, lo desarrolla [08 · Seguridad del cliente](08-seguridad-cliente.md).)

Este no es un bug de código. Es un error de **ubicación de responsabilidad**. Y es, de lejos, el error más común y más caro que comete un frontend que no piensa en sistemas.

---

## Conceptos clave

### La pregunta que lo ordena todo

Antes de escribir lógica, pregúntate: **¿esto es una decisión de negocio o una decisión de presentación?**

- **Decisión de negocio**: cuánto cuesta algo, quién puede hacer qué, si un pedido es válido. → **vive en el backend.**
- **Decisión de presentación**: cómo muestro ese precio, en qué orden pinto la lista, si abro un modal o navego. → **vive en el frontend.**

El descuento VIP es una **regla de negocio**. El frontend no decide cuánto descuenta; el frontend **muestra** lo que el backend decidió.

### Las tres capas y qué le toca a cada una

```
┌──────────────────────────────────────────────────────────┐
│ FRONTEND          Presentación e interacción             │
│                   "Cómo lo ve y lo toca el usuario"      │
│                   Validación de UX (rápida, no fiable)   │
├──────────────────────────────────────────────────────────┤
│ BACKEND           Reglas de negocio y orquestación       │
│                   "La verdad. La fuente única."          │
│                   Validación real, autorización, cálculo │
├──────────────────────────────────────────────────────────┤
│ BASE DE DATOS     Integridad y persistencia              │
│                   "Que los datos no se corrompan"        │
│                   Constraints, relaciones, transacciones │
└──────────────────────────────────────────────────────────┘
```

**Frontend** -> responde a _"¿cómo lo experimenta el usuario?"_

- Renderizar, animar, navegar.
- Estado de UI (modal abierto, tab activo, scroll).
- Validación **de experiencia**: avisar "el email no tiene @" _antes_ de mandar el request, para no hacerlo esperar. Pero ojo: esto es cortesía, **no seguridad**.

**Backend** -> responde a _"¿qué es verdad y qué se permite?"_

- Las reglas de negocio. Todas. Sin excepción.
- La validación que **cuenta** (la que protege al sistema).
- Autorización: quién puede hacer qué.
- Orquestación: coordinar varios pasos para completar una operación.

**Base de datos** -> responde a _"¿cómo evito que esto se corrompa?"_

- Integridad referencial (no puedes tener un pedido sin cliente).
- Constraints (un email es único, un precio no puede ser negativo).
- Transacciones (o pasa todo, o no pasa nada).

### La validación vive en DOS lugares (y está bien)

Esto confunde a mucha gente, así que presta atención: **validar en el frontend Y en el backend no es duplicación, es defensa en capas.**

- El frontend valida para dar **feedback rápido** y no molestar al usuario con una petición al servidor de 2 segundos solo para decirle "te falta el @".
- El backend valida porque **el frontend puede mentir**. Cualquiera puede mandar un request con `curl` saltándose tu formulario entero.

La regla: **la validación del frontend es recomendable, pero realmente es opcional y descartable. La del backend es obligatoria e innegociable.** Si tuvieras que elegir una sola, siempre es la del backend.

### Source of truth: el concepto que te ordena la cabeza

Cada dato y cada regla tienen **un solo dueño**. Ese dueño es la _fuente de verdad_. Todos los demás son **copias** o **vistas** de esa verdad.

El descuento VIP tiene como fuente de verdad al backend. La web, la app y el tótem son tres **vistas** de esa única verdad. Cuando la regla cambia, cambia en un lado, y las tres vistas reflejan lo nuevo automáticamente.

Cuando algo tiene **dos dueños**, tienes un problema garantizado. Es cuestión de tiempo.

---

## Ejemplo real

Volvamos a las entradas del parque. Así se ve cuando las responsabilidades están donde corresponde.

**Backend** — dueño de la regla. Expone una capacidad, no una tabla:

```ts
// POST /tickets/quote
function quoteTickets(cart: TicketCart, visitor: Visitor): TicketQuote {
  const subtotal = sum(cart.tickets, (t) => t.price * t.qty);

  // La regla vive aquí. Una sola vez. Para todos los clientes.
  const discount = visitor.tier === "vip" ? subtotal * VIP_DISCOUNT_RATE : 0;
  const trexAccess =
    subtotal - discount > FREE_TREX_THRESHOLD ? 0 : TREX_ACCESS_COST;

  return {
    subtotal,
    discount,
    trexAccess,
    total: subtotal - discount + trexAccess,
    // Le mando al front TODO calculado y listo para mostrar.
  };
}
```

**Frontend** — dueño de la presentación. No calcula nada de negocio, solo muestra:

```tsx
function TicketSummary({ quote }: { quote: TicketQuote }) {
  return (
    <dl>
      <Row label="Subtotal" value={formatMoney(quote.subtotal)} />
      {quote.discount > 0 && (
        <Row label="Descuento VIP" value={`-${formatMoney(quote.discount)}`} />
      )}
      <Row
        label="Acceso zona T-Rex"
        value={
          quote.trexAccess === 0 ? "Gratis" : formatMoney(quote.trexAccess)
        }
      />
      <Row label="Total" value={formatMoney(quote.total)} strong />
    </dl>
  );
}
```

Mira lo que ganas:

- **Una sola fuente de verdad.** La regla cambia → cambia en `quoteTickets` → web, app y tótem se actualizan solos.
- **Seguridad.** No hay nada que el usuario pueda manipular en las DevTools. El descuento lo decide el servidor.
- **El frontend quedó tonto a propósito.** `formatMoney` es presentación pura: eso SÍ es tu trabajo. Decidir **cómo** se muestra un número según la región del usuario (en la jerga, su _locale_: `es-ES`, `en-US`...) es una decisión de presentación legítima. El mismo `1234.56` se pinta `1.234,56 €` en España y `$1,234.56` en EE. UU.: **el valor lo decide el backend; cómo se pinta, el frontend.**

¿Notas la diferencia de roles? El front pasó de _calcular el negocio_ a _renderizar la verdad_. Y créeme: en un parque lleno de dinosaurios, lo último que quieres es que el cliente decida quién entra a cada zona. Eso es pensar en sistemas.

---

## Anti-patrones

### 🚫 Frontend con reglas de negocio

El que ya vimos. La regla de "cuánto descuenta el VIP" vive en el componente. Síntomas:

- Lógica de `if/else` sobre roles, tiers, límites o importes en el cliente.
- Cálculos de precios, impuestos o comisiones en JavaScript del navegador.
- "Total" calculado en el front y mandado al backend (¡que el backend confía!).

**Por qué es peligroso:** múltiples clientes = múltiples copias de la regla = inconsistencia garantizada + superficie de ataque. El cliente es territorio del usuario, no tuyo.

**La excepción honesta:** el front puede _anticipar_ el resultado para UX (mostrar un total optimista mientras llega la respuesta), pero el número que vale es siempre el del backend. Esa danza entre "lo que muestro ya" y "lo que el server confirma luego" tiene su propio capítulo: [13 · Sincronización cliente-servidor](13-sincronizacion.md).

### 🚫 Backend CRUD sin comportamiento

El espejo del anterior, y casi igual de común. El backend es solo cuatro endpoints —`create`, `read`, `update`, `delete`— que escriben y leen la base sin **ninguna** regla. Toda la inteligencia terminó... en el frontend. Otra vez.

```ts
// Anti-patrón: el backend es un proxy tonto a la base de datos
app.put("/enclosures/:id", (req, res) => {
  db.enclosures.update(req.params.id, req.body); // confía en TODO lo que llega
  res.sendStatus(200);
});
```

¿Qué le falta? **Comportamiento.** ¿Se puede abrir la puerta de un recinto con un T-Rex dentro si hay visitantes en la zona? ¿Quién tiene permiso para hacerlo? ¿"abierto" es una transición válida desde "cuarentena"? Nada de eso está. El backend acepta cualquier cosa porque "ya valida el front". En un e-commerce, este descuido te cuesta dinero; en un parque con dinosaurios, te cuesta visitantes.

**Por qué es peligroso:** un backend sin comportamiento obliga al frontend a inventarse las reglas, y volvemos al anti-patrón anterior. Es la misma enfermedad vista desde el otro lado. Un backend bien diseñado expone **capacidades** (`openGate`, `lockdownZone`) que encapsulan reglas, no tablas que cualquiera pisa.

### 🚫 Lógica de negocio en la base de datos (sin querer)

Menos común en el mundo frontend, pero existe. Una base de datos no solo guarda datos: también puede **ejecutar código**, mediante _triggers_ (código que la DB dispara sola cuando algo cambia en una tabla: un insert, un update) o _stored procedures_ (funciones guardadas dentro de la propia base, escritas en el lenguaje del motor). El anti-patrón es esconder reglas de negocio ahí: quedan **invisibles** (fuera del repo que todo el equipo lee), **sin tests** y **sin versionar en git**.

La frontera la marca la diferencia entre **integridad** y **negocio**. Un `CHECK (capacity >= 0)` —una regla que impide que el dato sea absurdo, porque el aforo nunca puede ser negativo— está perfecto: eso es integridad, y es trabajo legítimo de la base. Pero un trigger de 200 líneas que calcula el precio dinámico de las entradas (temporada alta, plazas que quedan, descuento VIP...) es negocio: tiene que vivir en el backend, a la vista y con tests, no escondido en el motor.

---

## Preguntas que deberías hacerte

Antes de escribir lógica en cualquier lado, pasa la decisión por este filtro:

- **¿Esto es negocio o presentación?** Si es negocio, no va en el cliente.
- **¿Quién es la fuente de verdad de este dato/regla?** Si la respuesta es "varios", párate y rediséñala.
- **¿Qué pasa si esta lógica corre en tres clientes distintos en tu proyecto?** Si la respuesta te asusta, está mal ubicada.
- **¿Un usuario malicioso puede saltarse esto con las DevTools o un `curl`?** Si sí y es importante, tiene que estar (también) en el backend.
- **Si borro toda la validación del frontend, ¿el sistema sigue siendo correcto y seguro?** Debería. El front valida por UX, no por seguridad.
- **¿Mi backend expone capacidades o solo tablas?** Si son tablas, probablemente le estás pasando lógica del negocio al cliente sin darte cuenta.

---

## Recursos recomendados

- **"Patterns of Enterprise Application Architecture"** — Martin Fowler. El capítulo sobre dónde vive la lógica de dominio sigue siendo la referencia.
- **"The Twelve-Factor App"** — para entender la separación de responsabilidades a nivel sistema.
- **OWASP Top 10** — concretamente _"Broken Access Control"_: la prueba viviente de por qué la validación del frontend nunca alcanza.
- **Capítulo [05 · Modelado de dominio](05-modelado-dominio.md)** de esta guía — donde llevamos esto al siguiente nivel: no solo _dónde_ vive la regla, sino _cómo_ la modelas.
- **Capítulo [03 · BFF vs servicios](03-bff-vs-servicios.md)** — qué pasa cuando "adaptar datos para una pantalla" sí es una responsabilidad legítima cerca del frontend.
