---
slug: /
title: Backend Fundamentals for Frontend
sidebar_label: Inicio
sidebar_position: 0
---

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

| #   | Capítulo                                              | La pregunta que responde                         |
| --- | ----------------------------------------------------- | ------------------------------------------------ |
| 01  | [Introducción](./01-introduccion.md)                  | ¿Por qué un frontend necesita entender backend?  |
| 02  | [Responsabilidades y límites](./02-responsabilidades.md) | ¿Dónde debe vivir esta lógica?                |
| 03  | [Backend de servicios vs BFF](./03-bff-vs-servicios.md)  | ¿Quién adapta los datos?                      |
| 04  | [Diseño de APIs](./04-diseno-api.md)                  | ¿Cómo se exponen las capacidades del sistema?    |
| 05  | [Modelado de dominio](./05-modelado-dominio.md)       | ¿Estamos modelando negocio o tablas?             |
| 06  | Bases de datos para frontend _(próximamente)_         | ¿Qué ocurre detrás de una consulta?              |
| 07  | [Autenticación y autorización](./07-auth.md)          | ¿Quién eres y qué puedes hacer?                  |
| 08  | [Seguridad del cliente](./08-seguridad-cliente.md)    | ¿Por qué el navegador es territorio enemigo?     |
| 09  | Caché _(próximamente)_                                | ¿Por qué no todo debería consultarse siempre?    |
| 10  | Latencia y el coste de la red _(próximamente)_        | ¿Cuánto cuesta de verdad un viaje al servidor?   |
| 11  | [Procesamiento asíncrono](./11-asincrono.md)          | ¿Por qué no todo es petición-respuesta?          |
| 12  | [Tiempo real](./12-tiempo-real.md)                    | ¿Cómo llega el dato sin que yo lo pida?          |
| 13  | [Sincronización cliente-servidor](./13-sincronizacion.md) | ¿Por qué mi pantalla muestra algo que ya cambió? |
| 14  | Sistemas distribuidos _(próximamente)_                | ¿Qué pasa cuando hay más de un servicio?         |
| 15  | Observabilidad _(próximamente)_                       | ¿Cómo sabemos qué está pasando?                  |
| 16  | Evolución y contratos _(próximamente)_                | ¿Cómo cambia un sistema sin romperlo?            |
| 17  | Archivos y blobs _(próximamente)_                     | ¿Cómo viajan los ficheros grandes?               |
| 18  | Arquitecturas modernas _(próximamente)_               | ¿Cuándo usar cada enfoque?                       |
| 19  | Anti-patrones _(próximamente)_                        | ¿Cómo reconocer problemas antes de construirlos? |
| 20  | Pensamiento arquitectónico _(próximamente)_           | Las preguntas que importan                       |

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
