# 17 · Archivos y blobs

> ¿Por qué subir una foto no es como enviar un formulario?

---

## Problema

El parque te pide una función sencilla: que cada visitante suba una foto de perfil para su pase anual. Tú ya sabes mandar datos al backend —lo haces todo el día con JSON—, así que haces lo natural: lees el archivo, lo conviertes a base64, y lo metes en el `POST` como un campo más.

```tsx
const base64 = await fileToBase64(file);
await api.post("/visitors/me/photo", { image: base64 }); // un campo de texto más, ¿no?
```

En tu máquina, con la foto de prueba de 80 KB que tienes en el escritorio, funciona. Mergeas.

Y entonces los visitantes empiezan a subir fotos de verdad: 6 MB recién salidas de un iPhone. Y empiezan los problemas, todos a la vez. La subida tarda una eternidad y el visitante no ve ningún progreso, solo un spinner congelado. Base64 **infla el archivo un 33%**, así que esos 6 MB viajan como 8. Tu servidor de aplicaciones, que debería estar despachando peticiones rapidísimas, se queda **bloqueado** recibiendo el churro de texto y se le dispara la memoria. El balanceador corta las peticiones que pasan de cierto tamaño con un `413 Payload Too Large`. Y cuando por fin algo llega, lo guardas... ¿dónde? ¿En la base de datos? ¿En el disco del servidor, que es efímero y desaparece en el próximo despliegue?

El problema de fondo es un **error de categoría**: trataste un archivo como si fuera un dato. Y no lo es. Un dato es pequeño, estructurado y va a una base de datos. Un archivo —un **blob**, _Binary Large OBject_— es grande, opaco, binario, y tiene su propio mundo de reglas: cómo viaja, dónde se guarda, cómo se sirve. Meter un blob por la tubería de los datos es como intentar mandar un sofá por el buzón del correo. Este capítulo va de la tubería correcta.

---

## Conceptos clave

### Un archivo no es un dato: es un blob

La primera reorganización mental. Tus datos —el nombre del visitante, su tipo de pase, su reserva— son pequeños y estructurados, y su sitio es la base de datos ([capítulo 06](06-bases-de-datos.md)). Un archivo es otra cosa:

```text
DATO                              BLOB (archivo)
────                              ──────────────
pequeño (bytes, KB)               grande (MB, GB)
estructurado (campos, tipos)      opaco (una ristra de bytes binarios)
va a la base de datos             va a un almacén de objetos
lo consultas, filtras, ordenas    lo subes, lo descargas, lo sirves entero
```

Confundir los dos es el origen de todos los males del inicio. El archivo necesita su propia infraestructura, y casi nada de lo que sabes de mandar JSON aplica.

### No metas el blob por la tubería del JSON

Convertir un archivo a base64 para meterlo en un JSON es el antipatrón raíz. Tres razones, todas serias:

- **Infla un 33%**: base64 representa binario con texto, y eso cuesta un tercio más de bytes. Pagas ese sobrecoste en la red del visitante ([capítulo 10](10-latencia.md)).
- **Carga toda la memoria**: para meterlo en JSON, el archivo entero tiene que estar en RAM —en el cliente y en el servidor—. Un par de subidas grandes simultáneas y tumbas el proceso.
- **No hay progreso ni streaming**: el JSON es atómico, llega entero o no llega. No puedes mostrar una barra de progreso ni procesar el archivo por trozos.

La forma correcta de mandar un archivo por HTTP es **`multipart/form-data`**: un formato pensado para binario, que viaja sin inflarse y se puede transmitir en streaming. En el navegador es la clase `FormData`.

### El almacén de objetos: dónde viven de verdad los blobs

¿Dónde se guarda el archivo? **No** en la base de datos (la hinchas y la haces lenta) y **no** en el disco del servidor (es efímero: el siguiente despliegue o el siguiente contenedor se lo lleva). Los blobs viven en un **almacén de objetos** (_object storage_): Amazon S3, Google Cloud Storage, Cloudflare R2, Azure Blob. Sistemas hechos solo para esto: guardar cantidades enormes de archivos de forma barata, duradera y servirlos a escala.

```text
Datos pequeños y estructurados  →  Base de datos       (capítulo 06)
Archivos grandes y opacos       →  Almacén de objetos  (S3 y compañía)
```

En la base de datos guardas, como mucho, una **referencia** al blob: su URL o su identificador. El visitante en tu tabla tiene un campo `photoUrl`, no la foto.

### Presigned URLs: el cliente sube directo, sin pasar por tu servidor

Aquí está la idea más potente del capítulo, y la que arregla el cuello de botella del inicio. En lugar de que el archivo viaje **a través** de tu servidor de aplicaciones (que se bloquea y se queda sin memoria), el cliente lo sube **directamente al almacén de objetos**. ¿Y la seguridad? La resuelve una **URL prefirmada** (_presigned URL_):

```text
1. CLIENTE → TU SERVIDOR:  "quiero subir una foto, jpg, 6MB"
2. TU SERVIDOR valida (permiso, tipo, tamaño) y le pide a S3 una URL temporal y firmada
3. TU SERVIDOR → CLIENTE:  "sube AQUÍ" (una URL que caduca en 5 min y solo sirve para esto)
4. CLIENTE → S3 (DIRECTO):  PUT del archivo. Tu servidor NI SE ENTERA del tráfico pesado.
5. CLIENTE → TU SERVIDOR:  "ya está, la foto vive en esta URL" → guardas la referencia
```

Tu servidor solo maneja peticiones pequeñas (pedir el permiso, registrar el resultado). El trabajo pesado de tragar 6 MB lo hace S3, que está hecho para eso. Tu aplicación deja de ser el embudo. Este es el patrón estándar para subir archivos en serio, y la pieza que lo dispara —pedir la URL, subir directo— **la implementas tú en el cliente**.

### Servir blobs: CDN, no tu servidor

La descarga tiene la misma lógica que la subida, al revés. No sirvas las fotos desde tu servidor de aplicaciones: ponlas detrás de una **CDN** (_Content Delivery Network_), una red de servidores repartidos por el mundo que **cachean** el archivo cerca de cada usuario. El visitante en Madrid recibe la foto desde un servidor en Madrid, no desde tu datacenter en Virginia. Es la misma lucha contra la latencia del [capítulo 10](10-latencia.md), aplicada a archivos: acerca el blob al usuario y no hagas que tu servidor lo sirva una y otra vez.

### Validar el archivo: nunca te fíes de la extensión

Un archivo subido por un usuario es entrada no confiable, y aquí la seguridad del [capítulo 08](08-seguridad-cliente.md) muerde fuerte. Reglas:

- **No te fíes de la extensión ni del `Content-Type` que dice el cliente**: `foto.jpg` puede ser un ejecutable renombrado. La validación real del tipo se hace en el **servidor**, mirando los primeros bytes del archivo (los _magic numbers_).
- **Valida el tamaño** antes de aceptar, no después de que te haya reventado la memoria.
- **La validación del cliente es solo UX**: comprobar tipo y tamaño en el navegador da feedback rápido al visitante, pero **no es seguridad**. La de verdad ocurre en el servidor, que es quien firma la presigned URL.

### El procesamiento pesado va en asíncrono

Cuando llega la foto de 6 MB, casi nunca la quieres tal cual: quieres una miniatura para el listado, una versión optimizada para móvil, quizá quitar metadatos de localización (privacidad). Eso es trabajo lento, y **no lo hagas durante la subida** bloqueando al usuario. Encólalo: la subida termina rápido ("foto recibida"), y un proceso en segundo plano genera las versiones cuando puede. Es exactamente el patrón asíncrono del [capítulo 11](11-asincrono.md): la respuesta inmediata es "lo estoy procesando", no "ya está todo hecho".

---

## Ejemplo real

La foto de perfil del visitante, con la tubería correcta: presigned URL, subida directa a S3 con barra de progreso, y tu servidor fuera del camino pesado.

```ts
// 1. CLIENTE pide permiso. Manda solo METADATOS, no el archivo. Petición minúscula.
async function requestUpload(file: File) {
  return api.post("/uploads/photo", {
    contentType: file.type,   // el servidor lo re-validará, no se fía
    size: file.size,
  }); // → { uploadUrl, publicUrl }
}
```

```ts
// SERVIDOR valida y firma. Aquí está el control: el cliente NO decide solo.
async function createPhotoUpload(req, res) {
  const { contentType, size } = req.body;

  // Validación REAL, en el servidor: tipo permitido y tamaño tope.
  if (!["image/jpeg", "image/png", "image/webp"].includes(contentType))
    return res.status(415).json({ error: "Formato no admitido" });
  if (size > 8 * 1024 * 1024)
    return res.status(413).json({ error: "Máximo 8 MB" });

  const key = `visitors/${req.user.id}/photo-${crypto.randomUUID()}`;
  // URL temporal y firmada: solo sirve para subir ESTE archivo, caduca en 5 min.
  const uploadUrl = await s3.presignedPut(key, { contentType, expiresIn: 300 });
  res.json({ uploadUrl, publicUrl: cdnUrl(key) });
}
```

```ts
// 2. CLIENTE sube DIRECTO a S3, con progreso real. Tu servidor ni ve estos 6 MB.
async function uploadPhoto(file: File, onProgress: (pct: number) => void) {
  const { uploadUrl, publicUrl } = await requestUpload(file);

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest(); // XHR porque fetch aún no da progreso de subida fácil
    xhr.open("PUT", uploadUrl);
    xhr.upload.onprogress = (e) => onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error("Falló la subida")));
    xhr.onerror = () => reject(new Error("Error de red"));
    xhr.send(file); // el File va directo, sin base64, sin inflarse
  });

  // 3. Confirmamos: guardamos la REFERENCIA, no el archivo. Petición minúscula otra vez.
  await api.put("/visitors/me/photo", { photoUrl: publicUrl });
  return publicUrl;
}
```

```mermaid
sequenceDiagram
    autonumber
    participant C as App (navegador)
    participant S as Tu servidor
    participant O as S3 (almacén)
    C->>S: POST /uploads/photo (solo metadatos)
    Note over S: valida tipo y tamaño,<br/>firma URL temporal
    S-->>C: uploadUrl + publicUrl
    C->>O: PUT archivo (6 MB) — DIRECTO, con progreso
    Note over S: tu servidor no toca<br/>el tráfico pesado ✅
    O-->>C: 200 OK
    C->>S: PUT /visitors/me/photo (guarda la referencia)
    S-->>C: ✅ listo
    Note over O: la foto vive en S3, se sirve por CDN
```

El visitante ve una barra de progreso de verdad, su foto de 6 MB sube sin inflarse, tu servidor maneja solo peticiones diminutas, y la imagen acaba donde tiene que estar: en un almacén hecho para blobs, servida por CDN. Dejaste de mandar un sofá por el buzón.

---

## Anti-patrones

### 🚫 Mandar archivos como base64 dentro de un JSON

El antipatrón raíz. Infla el archivo un 33%, carga el binario entero en memoria de cliente y servidor, y te quita el progreso y el streaming. Los archivos van en `multipart/form-data` o, mejor, directos al almacén con una presigned URL. El JSON es para datos, no para sofás.

### 🚫 Pasar el archivo a través de tu servidor de aplicaciones

Que los 6 MB viajen por tu API antes de llegar al almacén. Tu servidor se bloquea, se queda sin memoria y se convierte en el embudo de todo el tráfico pesado. Presigned URLs: el cliente sube directo al almacén, tu servidor solo firma y registra.

### 🚫 Guardar blobs en la base de datos o en el disco del servidor

En la base de datos la hinchas y la haces lenta; en el disco del servidor es efímero y desaparece en el próximo despliegue. Los blobs viven en un almacén de objetos; en tu base de datos solo guardas la referencia (la URL o el id).

### 🚫 Fiarte de la extensión o del Content-Type que dice el cliente

Aceptar `foto.jpg` como imagen porque lo dice el nombre o la cabecera. Un atacante renombra cualquier cosa. La validación real del tipo es en el servidor, mirando los bytes del archivo. La del cliente es UX, no seguridad ([capítulo 08](08-seguridad-cliente.md)).

### 🚫 Procesar el archivo (miniaturas, optimización) durante la subida

Bloquear la respuesta mientras generas thumbnails de una foto de 6 MB. La subida se eterniza y el usuario espera de más. Confirma rápido ("recibido") y procesa en segundo plano de forma asíncrona ([capítulo 11](11-asincrono.md)).

### 🚫 Servir los archivos desde tu propio servidor

Que cada descarga de la foto golpee tu API, que la lee del almacén y la reenvía. Multiplicas carga y latencia. Pon los blobs detrás de una CDN que los cachee cerca del usuario ([capítulo 10](10-latencia.md)).

### 🚫 No validar el tamaño antes de aceptar

Empezar a tragar el archivo y descubrir que pesa 2 GB cuando ya te reventó la memoria. Comprueba el tamaño en el cliente (UX) y en el servidor (seguridad) **antes** de aceptar la subida.

---

## Preguntas que deberías hacerte

- **¿Esto que voy a mandar es un dato o un blob?** Si es un archivo, no entra por la tubería del JSON: tiene su propio mundo.
- **¿El archivo pasa por mi servidor de aplicaciones?** Si pesa, no debería: presigned URL y subida directa al almacén.
- **¿Dónde se guarda físicamente?** Si la respuesta es "la base de datos" o "el disco del servidor", está en el sitio equivocado. Va a un almacén de objetos.
- **¿Estoy validando el tipo de verdad o solo me fío de la extensión?** La extensión y el Content-Type del cliente mienten; valida los bytes en el servidor.
- **¿El usuario ve progreso?** Una subida grande sin barra de progreso es un spinner congelado y un usuario que abandona.
- **El procesamiento pesado (miniaturas, optimización), ¿bloquea la subida?** Si sí, sácalo a un proceso asíncrono y confirma rápido.
- **¿Sirvo los archivos desde mi servidor o desde una CDN?** Desde tu servidor es latencia y carga que la CDN te quita gratis.

---

## Recursos recomendados

- **Documentación de Amazon S3 — Presigned URLs** — el patrón de subida directa explicado por la referencia del sector. Aplica igual a GCS, R2 y Azure Blob.
- **MDN — `FormData` y la API `File`** — cómo manejar archivos en el navegador de verdad: `multipart/form-data`, leer archivos, y por qué no necesitas base64.
- **MDN — `XMLHttpRequest.upload` / Streams API** — para mostrar progreso de subida real, lo que `fetch` todavía no resuelve cómodamente.
- **web.dev — Image optimization** — cómo servir imágenes optimizadas (formatos modernos, tamaños responsivos) una vez el blob está en su sitio.
- **Capítulo [06 · Bases de datos](06-bases-de-datos.md)** — el otro lado de la frontera: dónde van los datos estructurados, que NO es donde van los blobs.
- **Capítulo [11 · Asíncrono](11-asincrono.md)** — el procesamiento pesado de archivos (miniaturas, transcodificación) es un caso de libro de trabajo en segundo plano.
- **Capítulo [10 · Latencia y coste de red](10-latencia.md)** — por qué base64 hincha la red y por qué la CDN acerca el archivo al usuario.
