# Backend Fundamentals for Frontend Engineers

> Una guía para que los frontend dejen de pensar en pantallas y empiecen a pensar en sistemas.

---

## ¿Por qué existe esta guía?

Durante años, "soy bueno en React" fue suficiente. Sabías componer, sabías estado, sabías estilos, y con eso construías una carrera.

**Eso se terminó.**

No porque React deje de importar; de hecho, sigue importando. La cuestión es que la IA ha absorbido gran parte de la parte mecánica del trabajo. Escribir un componente, conectar un fetch o maquetar una pantalla son tareas que hoy un modelo puede resolver en segundos y, en muchos casos, incluso mejor que nosotros.

Lo que la IA no hace por ti es decidir dónde debe vivir una regla de negocio, quién es responsable de un dato, qué ocurre cuando un servicio falla o si ese microservicio que quieres crear es una buena idea o un auténtico tiro en el pie.

Eso es **criterio**. Y el criterio se construye entendiendo cómo funciona un sistema de punta a punta.

Esta guía es ese puente. No te va a convertir en backend. Te va a dar el criterio para **diseñar sistemas completos, discutir arquitectura de igual a igual, y dirigir a la IA en vez de copiarle**.

---

## El cambio de rol

```
Antes                          Ahora
─────                          ─────
Implementador            →     Diseñador
Componente               →     Sistema
"¿Cómo lo pinto?"        →     "¿Quién es dueño de esto?"
Ejecuto tickets          →     Cuestiono decisiones
Consumo APIs             →     Diseño contratos
```

El frontend que entiende el sistema completo deja de ser el último eslabón de la cadena y pasa a ser **una voz en la mesa donde se decide**.

---

## ¿Qué vas a poder hacer al terminar?

- Detectar **responsabilidades mal ubicadas** (lógica de negocio en el frontend, backends que son CRUD sin alma).
- Diseñar **APIs con criterio**, no copiando el primer ejemplo de REST que encontraste.
- Entender **cuándo hace falta un BFF** y cuándo es over-engineering.
- **Modelar negocio en lugar de tablas.**
- Participar en **discusiones de arquitectura** sin asentir por compromiso.
- **Cuestionar decisiones técnicas con argumentos**, no con intuiciones.
- Colaborar mejor con equipos backend porque hablas su idioma.
- **Aprovechar la IA para construir sistemas**, no solo para tapar agujeros.

---

## Cómo leer esta guía

No es un manual de referencia. Es un **entrenamiento de criterio**.

Cada capítulo parte de un **problema real**, no de una definición, porque así es como vas a encontrarte estas cosas en el trabajo: como una decisión que hay que tomar, no como un término que hay que memorizar.

Puedes leerla en orden (recomendado la primera vez) o saltar al capítulo que te apetezca. Cada uno es independiente.

> **Regla de oro de esta guía:** no toques una sola línea de código hasta entender el concepto. El código es la consecuencia, no el punto de partida.

---

## Estructura

| #   | Capítulo                                                            | La pregunta que responde                         |
| --- | ------------------------------------------------------------------- | ------------------------------------------------ |
| 01  | [Introducción](docs/01-introduccion.md)                             | ¿Por qué un frontend necesita entender backend?  |
| 02  | [Responsabilidades y límites](docs/02-responsabilidades.md)         | ¿Dónde debe vivir esta lógica?                   |
| 03  | [Backend de servicios vs BFF](docs/03-bff-vs-servicios.md)          | ¿Quién adapta los datos?                         |
| 04  | [Diseño de APIs](docs/04-diseno-api.md)                             | ¿Cómo se exponen las capacidades del sistema?    |
| 05  | [Modelado de dominio](docs/05-modelado-dominio.md)                  | ¿Estamos modelando negocio o tablas?             |
| 06  | [Bases de datos para frontend](docs/06-bases-de-datos.md)           | ¿Qué ocurre detrás de una consulta?              |
| 07  | [Autenticación y autorización](docs/07-auth.md)                     | ¿Quién eres y qué puedes hacer?                  |
| 08  | [Caché](docs/08-cache.md)                                           | ¿Por qué no todo debería consultarse siempre?    |
| 09  | [Procesamiento asíncrono](docs/09-eventos.md)                       | ¿Por qué no todo es petición-respuesta?          |
| 10  | [Sistemas distribuidos](docs/10-sistemas-distribuidos.md)           | ¿Qué pasa cuando hay más de un servicio?         |
| 11  | [Observabilidad](docs/11-observabilidad.md)                         | ¿Cómo sabemos qué está pasando?                  |
| 12  | [Evolución y contratos](docs/12-contratos.md)                       | ¿Cómo cambia un sistema sin romperlo?            |
| 13  | [Arquitecturas modernas](docs/13-arquitecturas.md)                  | ¿Cuándo usar cada enfoque?                       |
| 14  | [Anti-patrones](docs/14-antipatrones.md)                            | ¿Cómo reconocer problemas antes de construirlos? |
| 15  | [Pensamiento arquitectónico](docs/15-pensamiento-arquitectonico.md) | Las preguntas que importan                       |

---

## La plantilla de cada capítulo

Todos los capítulos siguen la misma estructura, a propósito. Queremos entrenar un **patrón de pensamiento**, no acumular datos sueltos:

1. **Problema** — la situación real donde aparece esto.
2. **Conceptos clave** — lo mínimo indispensable para tener criterio.
3. **Ejemplo real** — código y escenarios concretos.
4. **Anti-patrones** — cómo reconocer el problema antes de construirlo.
5. **Preguntas que deberías hacerte** — las que separan a quien implementa de quien diseña.
6. **Recursos recomendados** — para profundizar cuando lo necesites.

---

## Una advertencia honesta

Esta guía no te da atajos. Te da **fundamentos**. La diferencia es enorme.

La gente quiere aprender sistemas en un fin de semana. No funciona así. El criterio se construye entendiendo el _por qué_ de cada decisión, no memorizando el _qué_. Cometiendo errores y analizando errores que han cometido otras personas.

Cuestiona cada capítulo e investiga por tu cuenta.
