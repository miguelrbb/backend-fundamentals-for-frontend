# 13 · Sincronización cliente-servidor

> ¿Por qué mi pantalla muestra algo que ya cambió?

---

## Problema

En el [capítulo 02](02-responsabilidades.md) grabamos a fuego un concepto: cada dato tiene **una sola fuente de verdad**, y vive en el backend. Perfecto. Pero hay una mitad de esa historia que no contamos, y es la que te va a morder en producción.

Una visitante abre la app del parque en el móvil y ve su reserva: _"Valle de los Gallimimus, 14:30, confirmada"_. Va al baño, saca el móvil otra vez, y desde la tablet de su pareja **cancela** esa reserva. El backend la marca como `cancelled`. Fuente de verdad actualizada, impecable.

Pero en su móvil, la pantalla sigue diciendo **"confirmada"**.

Porque tu app, en cuanto cargó la reserva, **se guardó una copia** en memoria para no pedirla mil veces. Y esa copia no se enteró de nada. La visitante se planta a las 14:30 en el Valle de los Gallimimus con una entrada que su móvil jura válida y que el sistema canceló hace una hora. Discute con el guarda. El guarda mira su consola: cancelada. ¿Quién miente? Nadie. Es que hay **dos verdades desincronizadas**: la del servidor (la real) y la copia que tu cliente se quedó.

Aquí está el matiz que el capítulo 02 no remató: el backend es la fuente de verdad, sí, pero **tu cliente nunca trabaja con la verdad. Trabaja con una copia.** En el momento en que pintas un dato, ese dato puede ya haber cambiado en el servidor. Toda la programación de frontend moderno es, en el fondo, **gestionar la distancia entre tu copia y la verdad**. Y hacerlo bien es lo que separa una app que "a veces muestra cosas raras" de una en la que puedes confiar.

---

## Conceptos clave

### Tu cliente tiene una COPIA, no la verdad

Interiorízalo, porque reordena toda tu forma de pensar la UI:

```
   SERVIDOR (fuente de verdad)            CLIENTE (una copia, ya envejeciendo)
   ───────────────────────────           ────────────────────────────────────
   reserva v_123: cancelled       ≠       reserva v_123: confirmed
        (la realidad)                          (lo que pintaste hace 1h)
```

Esa copia que el cliente guarda para no repetir peticiones se llama **caché de cliente**. Y tiene una propiedad incómoda: **envejece**. Desde el instante en que la guardas, puede dejar de coincidir con el servidor. Un dato de tu caché que ya no coincide con la verdad se dice que está **stale** (rancio, caducado).

El trabajo no es evitar que la copia exista —la necesitas, pedir todo siempre sería absurdo y lento—. El trabajo es **decidir cuánto toleras que esté rancia** y **cómo la refrescas**.

### Stale-while-revalidate: la idea que lo ordena casi todo

La estrategia que mejor equilibra rapidez y frescura, y la que usan por debajo React Query, SWR (que literalmente se llama así por esto) y el propio HTTP:

> Muestra la copia que tienes **ya** (rápido), y **en paralelo** pregúntale al servidor si cambió. Si cambió, actualiza la pantalla.

El usuario ve algo al instante (la copia cacheada) en vez de un spinner, y un momento después la UI se corrige sola si hacía falta. No eliges entre "rápido" y "fresco": tienes las dos, en ese orden.

La pieza de criterio es el **staleTime**: cuánto tiempo consideras que una copia es "suficientemente fresca" como para no molestar al servidor. El precio de una reserva en mitad de una compra: staleTime casi cero, revalida agresivo. El listado de atracciones del parque, que cambia un par de veces al año: staleTime de horas, no machaques el servidor. Es el mismo criterio de "¿cuánto cambia esto?" del [capítulo 12](12-tiempo-real.md), aplicado a tu caché.

### Optimistic vs pessimistic updates: ¿pinto antes o después de confirmar?

Cuando el usuario hace una acción (cancelar la reserva), tienes dos formas de reflejarla:

- **Pesimista**: lanzas la petición, **esperas** la respuesta del servidor, y _entonces_ actualizas la UI. Seguro (nunca muestras algo que no se confirmó), pero el usuario ve un spinner y siente la app lenta.
- **Optimista**: actualizas la UI **ya**, asumiendo que va a salir bien, y lanzas la petición por detrás. Si el servidor confirma, perfecto, no se notó la latencia. Si **falla**, deshaces el cambio (_rollback_) y avisas. Rápido, pero te obliga a tener un plan para cuando la apuesta sale mal.

```
PESIMISTA                         OPTIMISTA
─────────                         ─────────
click → spinner → respuesta →     click → UI cambia YA → (petición por detrás)
        UI cambia                          ├─ ok:    se queda
   lento pero seguro                       └─ error: ROLLBACK + aviso
                                          rápido, pero necesita rollback
```

El [capítulo 02](02-responsabilidades.md) ya lo asomó: "el front puede anticipar el resultado para UX, pero el número que vale es el del backend". Eso es un update optimista. La clave que mucha gente olvida: **un optimistic update sin rollback es una mentira con buena cara**. Si no manejas el error, le confirmaste al usuario algo que no pasó.

### Invalidación: el problema difícil de verdad

Hay una frase famosa en computación: _"solo hay dos cosas difíciles: invalidar cachés y nombrar cosas"_. La primera es esta. Cuando el usuario **cancela** la reserva, no solo cambia la reserva: probablemente cambió también la lista de "mis reservas", el contador del header, el aforo de esa franja... Todas esas copias acaban de quedar **stale**.

**Invalidar** es marcar esas copias como caducadas para que se vuelvan a pedir. El error clásico del frontend es mutar un dato y **olvidar invalidar lo que ese cambio afecta**: cancelas la reserva, la pantalla de detalle se actualiza, pero el contador "tienes 2 reservas" del header sigue diciendo 2. La acción tocó más copias de las que miraste.

Por eso herramientas como React Query trabajan con **claves de caché** (`["visits", id]`, `["visits", "list"]`): tras una mutación, invalidas las claves afectadas y ellas se refrescan solas. Pensar "¿qué copias deja rancias esta acción?" es la pregunta central de este capítulo.

### El cliente propone, el servidor dispone

Atamos el cabo del capítulo 02. Por muy lista que sea tu sincronización, la jerarquía no cambia:

> El cliente **propone** un cambio y lo refleja de forma optimista para que la UX vuele. El servidor **dispone**: valida, decide y emite la verdad. Tu copia se ajusta a lo que diga el servidor, nunca al revés.

Si el servidor rechaza la cancelación (la franja ya pasó, no se puede cancelar), tu UI optimista **se echa atrás**. La copia local jamás gana una discusión contra la fuente de verdad. Esto conecta con el [capítulo 12](12-tiempo-real.md): un canal en vivo te ayuda a enterarte antes de que la verdad cambió (la reserva que canceló otra pestaña), pero la regla es la misma: el servidor manda, tú reconcilias.

### Multi-dispositivo y multi-pestaña: la copia se desincroniza sola

El problema del inicio —cancelar en la tablet, ver "confirmada" en el móvil— no es un bug raro: es la norma en cuanto un usuario tiene dos pantallas. Tu copia puede quedar stale **sin que tú hayas hecho nada**, porque el cambio vino de fuera. Las defensas que ya tienes en la mano:

- **Refrescar en momentos clave**: al volver a enfocar la ventana (_refetch on focus_), al reconectar la red. React Query lo trae de serie, y resuelve el 80% de los casos sin esfuerzo.
- **Tiempo real** (cap. 12) cuando la frescura es crítica: el servidor te empuja "v_123 cambió" y tú invalidas esa copia.

---

## Ejemplo real

La cancelación de la reserva, sincronizada con criterio: optimista para que vuele, con rollback por si el servidor dice que no, e invalidando lo que el cambio deja rancio. Usamos React Query como ejemplo porque encarna estas ideas, pero el patrón es universal.

```tsx
function useCancelVisit() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (visitId: string) => api.cancelVisit(visitId),

    // 1. OPTIMISTA: actualizamos la copia local YA, antes de que responda el server.
    onMutate: async (visitId) => {
      await queryClient.cancelQueries({ queryKey: ["visits", visitId] });
      const previous = queryClient.getQueryData(["visits", visitId]); // guardamos por si hay que deshacer
      queryClient.setQueryData(["visits", visitId], (v) => ({ ...v, status: "cancelled" }));
      return { previous }; // este contexto viaja al onError
    },

    // 2. ROLLBACK: el servidor dijo que no (la franja ya pasó). Deshacemos la mentira.
    onError: (_err, _visitId, context) => {
      queryClient.setQueryData(["visits", _visitId], context.previous);
      toast.error("No se pudo cancelar: la franja ya ha comenzado.");
    },

    // 3. INVALIDAR: pase lo que pase, estas copias quedaron stale. Que se refresquen.
    onSettled: (_data, _err, visitId) => {
      queryClient.invalidateQueries({ queryKey: ["visits", visitId] });
      queryClient.invalidateQueries({ queryKey: ["visits", "list"] }); // la lista "mis reservas"
      queryClient.invalidateQueries({ queryKey: ["visits", "count"] }); // el contador del header
    },
  });
}
```

```tsx
function CancelButton({ visitId }: { visitId: string }) {
  const cancel = useCancelVisit();
  // La UI vuela: el estado pasa a "cancelada" al instante. Si el server rechaza, se revierte solo.
  return (
    <button onClick={() => cancel.mutate(visitId)} disabled={cancel.isPending}>
      Cancelar reserva
    </button>
  );
}
```

Y para el problema multi-dispositivo del inicio, una línea al configurar la query de la reserva cierra el agujero:

```tsx
// Al volver a enfocar la app, revalida: si la cancelaron en otra pantalla, te enteras.
useQuery({
  queryKey: ["visits", visitId],
  queryFn: () => api.getVisit(visitId),
  staleTime: 30_000, // "fresca" 30s; una reserva no cambia cada segundo, pero tampoco es eterna
  refetchOnWindowFocus: true, // la defensa barata contra el "confirmada" fantasma
});
```

Mira todo lo que aplicaste: el cliente **propuso** la cancelación de forma optimista (UX instantánea), el servidor **dispuso** (y si rechaza, hay rollback), **invalidaste** las tres copias que el cambio dejó rancias (detalle, lista y contador), y **revalidas al enfocar** para que la copia no se quede mintiendo cuando el cambio viene de otra pantalla. La visitante ya no se planta delante del guarda con una verdad de hace una hora. Eso es gestionar la distancia entre tu copia y la verdad.

---

## Anti-patrones

### 🚫 Tratar el estado del cliente como si fuera la fuente de verdad

Guardar el dato en el cliente y operar sobre él como si fuera _la_ realidad, sin volver a contrastarlo con el servidor. Es el problema del inicio. Tu estado local es una **copia que envejece**; la verdad vive en el backend ([capítulo 02](02-responsabilidades.md)) y tu copia se le subordina.

### 🚫 Optimistic update sin rollback

Pintar el cambio al instante y no tener plan para cuando el servidor lo rechaza. Le confirmaste al usuario algo que no ocurrió, y la UI se queda mostrando una mentira. Todo update optimista necesita su camino de vuelta.

### 🚫 Mutar y olvidar invalidar lo que el cambio afecta

Cancelas la reserva, refrescas la pantalla de detalle, y dejas el contador del header y la lista de reservas mostrando datos viejos. Una acción casi nunca toca una sola copia. Pregúntate siempre: **¿qué más quedó stale con esto?**

### 🚫 Cachear sin pensar el `staleTime` (los dos extremos)

`staleTime` infinito: tu app muestra datos de hace horas y nunca se entera de los cambios. `staleTime` cero en todo: refrescas en cada parpadeo y castigas el servidor como en el polling agresivo del [capítulo 12](12-tiempo-real.md). El valor correcto sale de una pregunta: **¿cuánto cambia este dato y cuánto duele verlo rancio?**

### 🚫 Reinventar el cache de servidor con `useState` + `useEffect`

Montar a mano fetching, caché, revalidación, reintentos y deduplicación con un `useEffect` que pide en cada render. Es un problema resuelto: React Query, SWR, Apollo o RTK Query ya gestionan la copia, su frescura y su invalidación. Reinventarlo es firmar bugs de sincronización que esas librerías ya pagaron por ti.

### 🚫 Confundir estado de servidor con estado de UI

Meter en el mismo saco "los datos que son una copia del servidor" (la reserva) y "el estado puramente local de la pantalla" (si un modal está abierto, el [capítulo 02](02-responsabilidades.md)). El primero necesita sincronización, caché e invalidación; el segundo no sale nunca de tu cliente. Tratarlos igual te lleva a sobre-complicar lo simple y a subestimar lo difícil.

---

## Preguntas que deberías hacerte

- **¿Este dato es una copia del servidor o es estado puramente local?** Solo el primero necesita sincronización; no los mezcles.
- **¿Cuánto tolero que esta copia esté rancia?** Esa tolerancia es tu `staleTime`, y se decide por dato, no en global.
- **Si hago este cambio optimista y el servidor lo rechaza, ¿qué ve el usuario?** Si no tienes respuesta, te falta el rollback.
- **¿Qué otras copias deja rancias esta mutación?** La lista, el contador, el agregado... casi siempre hay más de una.
- **¿Qué pasa si el usuario cambia este dato desde otro dispositivo?** Si tu copia no se entera nunca, te falta revalidar (al enfocar, al reconectar) o tiempo real.
- **¿Estoy reconstruyendo a mano un caché de servidor con `useEffect`?** Si sí, casi seguro que una librería lo hace mejor y con menos bugs.

---

## Recursos recomendados

- **Documentación de TanStack Query (React Query)** — no es solo la doc de una librería: es el mejor curso gratuito sobre sincronización cliente-servidor que existe. Lee las guías de _caching_, _mutations_ y _query invalidation_ aunque uses otra herramienta.
- **"SWR" docs** (Vercel) — la idea de _stale-while-revalidate_ explicada desde su origen, minimalista y clara.
- **"Designing Data-Intensive Applications"** — Martin Kleppmann. El capítulo de consistencia y replicación es el fundamento teórico de por qué dos copias divergen y cómo se reconcilian.
- **HTTP Caching (MDN)** — `Cache-Control`, `ETag`, `stale-while-revalidate`: el navegador y la red llevan haciendo esto desde antes que tu librería. Entenderlo te da la base.
- **Capítulo [02 · Responsabilidades y límites](02-responsabilidades.md)** — la fuente de verdad única; este capítulo es la mitad que faltaba: tu cliente solo tiene una copia de ella.
- **Capítulo [12 · Tiempo real](12-tiempo-real.md)** — cómo enterarte de que la verdad cambió en el momento en que cambia, en vez de descubrirlo tarde.
