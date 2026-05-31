# 01 · Introducción

> ¿Por qué un frontend necesita entender backend?

---

## Problema

Estás en la reunión de arranque del nuevo sistema del parque de dinosaurios. La sala está llena: producto, dos backends, un DevOps, tu lead. Y tú, el frontend.

Producto suelta el requisito: _"queremos que cuando un recinto entra en cuarentena, los visitantes que tenían una visita reservada a esa zona reciban un aviso, se les reubique automáticamente en otra franja y, si no hay franja disponible, se les devuelva el dinero."_

Y entonces empieza la conversación de verdad:

- _"Eso es un evento, no una llamada síncrona. El que mete la cuarentena no puede quedarse esperando a que se manden 4.000 emails."_
- _"¿La reubicación es idempotente? Si el worker reintenta, no podemos mandar al mismo visitante a dos franjas a la vez ni cobrarle dos entradas para colarlo en la jaula del T-Rex por duplicado."_
- _"El refund lo dispara nuestro servicio o lo delega al de pagos. Y eso es eventual, no inmediato."_
- _"¿Quién es el dueño del estado del recinto? Porque si lo consultan tres servicios, necesitamos una fuente de verdad."_

Tú sigues la conversación a medias. Entiendes las palabras sueltas, pero no el **mapa**. Y cuando llega el momento de hablar, dices lo único que el mapa que tienes te permite decir:

> _"Vale, y... ¿qué endpoints me vais a dar?"_

La reunión sigue sin ti. No porque seas peor ingeniero, sino porque **estabas mirando una sola pieza de un sistema que se decidía entero en esa sala.** Y las decisiones que se tomaron ahí, dónde vive el estado, qué es síncrono y qué no, quién es responsable de qué, van a condicionar tu trabajo. Pero las tomaron otros, porque tú solo podías hablar de tu esquina.

Ese es el problema que esta guía existe para resolver. No es que no sepas React. Es que **solo ves una pieza, y los sistemas se diseñan viendo el tablero entero.**

---

## Conceptos clave

### Una pantalla es la punta de un iceberg

Cuando un visitante pulsa "Reservar visita", para ti eso es un `onClick` y un `fetch`. Pero mira lo que de verdad ocurre debajo:

```
  [ Visitante pulsa "Reservar" ]
            │
            ▼
  ┌───────────────────┐
  │ FRONTEND          │  Recoge el input, valida UX, manda el request
  └─────────┬─────────┘
            │  ── red: latencia, errores, timeouts ──
            ▼
  ┌───────────────────┐
  │ BACKEND           │  ¿Quién eres? (auth)  ¿Puedes? (permisos)
  │                   │  ¿Queda aforo? ¿La regla de negocio se cumple?
  └─────────┬─────────┘
            │
     ┌──────┴───────┬──────────────┐
     ▼              ▼              ▼
 ┌────────┐   ┌──────────┐   ┌──────────┐
 │  BASE  │   │  CACHÉ   │   │  EVENTOS │
 │  DATOS │   │          │   │ (email,  │
 │        │   │          │   │  refund) │
 └────────┘   └──────────┘   └──────────┘
```

El `fetch` que escribes es **una línea sobre una infraestructura de decenas de decisiones**. Cada una de esas cajas es un capítulo de esta guía. Y cada una puede fallar, ser lenta, mentirte o cambiar bajo tus pies. El frontend que solo ve la primera caja vive a merced de las otras sin entender por qué.

### Entender el sistema no es "aprender backend"

Quiero ser honesto contigo desde el primer minuto: **el objetivo de esta guía no es que escribas backend.** No vas a salir de aquí montando microservicios ni optimizando queries.

El objetivo es que tengas el **modelo mental** del sistema completo. La diferencia es enorme:

- **Saber hacer backend** es una habilidad de implementación. Lleva años y no la necesitas para tu rol.
- **Entender el backend** es una habilidad de **criterio**. Te permite saber _dónde_ debe vivir una decisión, _qué_ pedir, _por qué_ una propuesta es buena o un tiro en el pie. Eso sí lo necesitas, y lo necesitas ya.

Un arquitecto no pone ladrillos. Pero si no entiende cómo se comporta una estructura bajo carga, diseña edificios que se caen. Tú no vas a poner los ladrillos del backend. Pero si no entiendes cómo se comporta un sistema, vas a diseñar pantallas que arrastran al sistema entero al suelo.

### Por qué AHORA y no hace cinco años

Durante años, la frontera estaba clara: el backend pensaba, el frontend pintaba. Funcionaba porque la parte de "pintar" daba para una carrera entera.

Eso cambió, y cambió por dos razones a la vez:

1. **La IA absorbió lo mecánico.** Maquetar, conectar un fetch, escribir un componente: un modelo lo hace en segundos. Lo que la IA **no** hace por ti es decidir dónde vive una regla, quién es dueño de un dato, o si ese microservicio es buena idea. Eso es criterio, y el criterio no se delega.

2. **El frontend subió de nivel.** SSR, edge, BFF, estado distribuido, optimistic updates, real-time. La frontera entre "front" y "back" se volvió porosa. Hoy tomas decisiones de sistema sin que nadie te avise de que lo son.

El frontend que solo ejecuta tickets compite contra una herramienta que ejecuta tickets más rápido. El que **diseña sistemas y dirige a la IA** no compite con la herramienta: la usa.

### El criterio se entrena con preguntas, no con definiciones

Cada capítulo de esta guía arranca de un **problema**, no de una definición. Y termina con **las preguntas que deberías hacerte**. No es decoración: es el método.

Memorizar "qué es un BFF" no te da criterio. Saber preguntarte _"¿esto que quiero hacer en el cliente debería existir en el cliente?"_ sí. El criterio no es un conjunto de respuestas. Es un conjunto de **preguntas que disparas en automático** antes de tocar una línea de código.

### Esto no es la biblia (y esa es la idea)

Tengo que pedirte una cosa: no leas esta guía como un recetario de reglas que se cumplen al pie de la letra. Las reglas que vas a encontrar son el **punto de partida por defecto**, lo que funciona en la mayoría de los casos, no leyes inmutables grabadas en piedra.

Porque casi todas tienen excepciones legítimas. Y aquí está la distinción que lo cambia todo: una excepción legítima es un **tradeoff consciente**. Conoces la regla, conoces el coste de romperla, y la rompes a propósito porque tu contexto lo justifica. Eso es criterio. Romper la regla porque no la entendías no es una excepción: es un error con buen marketing.

Un ejemplo concreto. Más adelante vas a leer que "nunca devuelvas todo" desde una API: que pagines o uses scroll infinito en vez de mandar el dataset entero. Regla sensata. Pero imagina el listado de países para un selector, o el menú del restaurante del parque: 200 filas que casi nunca cambian. ¿Las paginas? No. Las mandas **todas** de una vez y filtras en el cliente, y le das al usuario una búsqueda instantánea sin un viaje al servidor por cada tecla. ¿Rompiste la regla? Sí. ¿Está mal? Para nada.

Lo que pasa es que la regla nunca fue "siempre pagina". Era "nunca devuelvas un set **no acotado**". Un listado de 200 países está acotado y no crece; los 2.000.000 de reservas del parque, no. (Ojo: esto cambia si son datos **sensibles**, que no deberían viajar enteros al cliente aunque sean pocos; eso lo verás en los capítulos [02](02-responsabilidades.md) y [07](07-auth.md).) Saber leer **la condición que vive detrás de cada regla** es, exactamente, el criterio que esta guía entrena. La regla es la respuesta fácil; la condición es el porqué.

---

## Ejemplo real

Volvamos a la reunión de la cuarentena. Mira la diferencia entre las dos versiones de ti.

**El frontend que solo ve su pieza** piensa así:

```
El recinto del T-Rex entra en cuarentena
        ↓
"Necesito un endpoint que me devuelva los visitantes con franja en
 esa zona, otro para reubicarlos en otra atracción, otro para el
 refund... y los llamo en orden desde el cliente cuando el guarda
 abra la pantalla de gestión del recinto."
```

Acaba de meter la orquestación de un proceso de negocio crítico **dentro de un componente de React**. Si el guarda cierra la pestaña a la mitad, la mitad de los visitantes se quedan reubicados y sin reembolsar... y la otra mitad sigue con su franja activa para entrar a una zona donde hay un T-Rex suelto. Y si son 4.000 visitas, el navegador se muere antes de vaciar la zona.

**El frontend que ve el sistema** piensa así:

```
El recinto del T-Rex entra en cuarentena
        ↓
"Esto es un proceso de negocio, no una pantalla. Disparo UNA acción
 —'poner el recinto del T-Rex en cuarentena'— y el backend orquesta
 lo demás de forma asíncrona: avisar, reubicar, reembolsar y, sobre
 todo, invalidar las franjas de esa zona. Mi pantalla solo necesita:
 un botón que dispara la acción, y una forma de mostrar el progreso."
```

La misma persona, el mismo requisito. Lo único que cambió es **el tamaño del mapa**. Uno ve un formulario con tres llamadas. El otro ve un proceso de negocio que vive en el backend y una UI que lo refleja. Y en la reunión, el segundo puede decir:

> _"Esto debería ser un evento de 'cuarentena iniciada' que dispare la reubicación y el refund por detrás. Mi pantalla solo lanza la acción y muestra el estado. ¿De acuerdo?"_

Esa frase no es de backend. Es de alguien que **entiende el sistema**. Y a partir de ahí, ya no eres el último eslabón: eres una voz en la mesa.

---

## Anti-patrones

### 🚫 "Yo solo hago la UI"

La frase que te encierra en tu esquina. Es una renuncia: estás delegando todas las decisiones de sistema que afectan tu trabajo. La UI no vive aislada; vive _sobre_ un sistema. Renunciar a entenderlo es trabajar a ciegas sobre cimientos que no controlas.

### 🚫 Aprender el framework antes que los fundamentos

Querer dominar el último meta-framework sin entender qué es una petición, qué es estado en un sistema o quién es dueño de un dato. Es construir el tejado antes que los cimientos. El framework cambia cada dos años; los fundamentos llevan décadas siendo los mismos y van a seguir ahí cuando el framework de moda sea historia.

### 🚫 Confundir "usar la IA" con "que la IA decida"

Pedirle a la IA que diseñe la arquitectura y aceptar lo que escupe sin criterio para juzgarlo. La IA es un ejecutor brillante y un arquitecto no tan fiable: te dará una respuesta plausible aunque sea un tiro en el pie. Sin el modelo mental para evaluarla, no la diriges: la obedeces. Y entonces el que manda en tu sistema es un modelo que no responde a las consecuencias.

### 🚫 Esperar resultados de fin de semana

Creer que esto se aprende en un tutorial de tres horas. El criterio no se descarga; se construye entendiendo el _por qué_ de cada decisión, cometiendo errores y analizando los de otros. Quien busca el atajo se queda en la superficie justo donde empieza lo que importa.

---

## Preguntas que deberías hacerte

Estas son las preguntas que esta guía entera te va a enseñar a disparar en automático. Hoy quizá no sepas responderlas. Ese es exactamente el punto:

- **¿Esto que quiero hacer en el cliente debería existir en el cliente?** (cap. 02)
- **¿Quién es la fuente de verdad de este dato?** (cap. 02, 05)
- **¿Esto necesita respuesta inmediata o puede ser un evento?** (cap. 09)
- **¿Mi API expone capacidades del negocio o un reflejo de las tablas?** (cap. 04)
- **¿Qué pasa cuando este servicio del que dependo falla o tarda?** (cap. 10, 11)
- **¿Estoy modelando el negocio o estoy modelando una base de datos?** (cap. 05)

Si al terminar la guía estas preguntas te salen solas antes de escribir código, habrá cumplido su objetivo. No te habrá convertido en backend. Te habrá dado **criterio**.

---

## Recursos recomendados

- **"A Philosophy of Software Design"** — John Ousterhout. El mejor libro sobre por qué la complejidad de un sistema importa más que la sintaxis de cualquier lenguaje.
- **"Designing Data-Intensive Applications"** — Martin Kleppmann. El mapa completo del tablero que esta guía te enseña a mirar. Denso, pero es _la_ referencia.
- **"The Pragmatic Programmer"** — Hunt & Thomas. Sobre la mentalidad de ingeniero que diseña en lugar de solo ejecutar.
- **Capítulo [02 · Responsabilidades y límites](02-responsabilidades.md)** de esta guía — el primer paso concreto: la pregunta que ordena dónde vive cada decisión.
