# vite-chat

## Documentación de la práctica: asistente IA local con Ollama

### 1. Proyecto base elegido y enlace al repositorio original

El proyecto base es **[vite-chat](https://github.com/jeeanribeiro/vite-chat)**
(MIT, © Jean Ribeiro): un chat en tiempo real con salas, presencia, indicador
de escritura, reacciones y compartición de archivos, construido con **Vue 3.5 +
Socket.IO + Pinia + Tailwind** y contratos tipados de extremo a extremo con
[Zod](https://zod.dev).

Se eligió porque ya traía todo el andamiaje de un chat real (eventos tipados,
validación en el servidor, salas e historial en memoria) sobre una pila
moderna, de modo que la práctica pudo centrarse en integrar el asistente de IA
sin reinventar la mensajería.

Repositorio original: <https://github.com/jeeanribeiro/vite-chat>

### 2. Modelo de Ollama utilizado (nombre y versión)

- **Modelo:** `qwen2.5:1.5b` — familia Qwen 2.5, versión de 1 500 millones de
  parámetros.
- **Comando para descargarlo:**

```sh
ollama pull qwen2.5:1.5b
```

Es un modelo pequeño: responde en segundos sobre hardware local (funciona
incluso solo con CPU) y soporta llamadas a herramientas, que la integración
usa para consultar Wikipedia. El modelo se define en
[`server/src/ollama.ts`](server/src/ollama.ts) y puede sobreescribirse con la
variable de entorno `OLLAMA_MODEL`.

### 3. Instrucciones de ejecución

Con Ollama instalado y el modelo descargado, se abren dos terminales:

```sh
# Terminal 1 — arrancar Ollama
ollama serve

# Terminal 2 — instalar dependencias y arrancar el proyecto Vue
npm install
npm run dev
```

`ollama serve` levanta la API local en `http://127.0.0.1:11434`. `npm run dev`
inicia en paralelo el servidor Node y el cliente Vite con HMR; se abre en el
navegador la dirección que Vite imprime en la consola, se entra a una sala y ya
se puede chatear. Para consultar al asistente se usa el botón **IA** del
compositor o el prefijo `@ia` antes del mensaje.

### 4. Descripción de la integración

**Llamada a la API de Ollama.** La integración vive en el módulo creado
[`server/src/ollama.ts`](server/src/ollama.ts). La función `askOllama()` hace
un `POST` a la API nativa de Ollama (`http://127.0.0.1:11434/api/chat`) con:

- `model: qwen2.5:1.5b` y `stream: false` (respuesta de una sola vez);
- un prompt de sistema que define al bot como "Asistente IA": respuestas
  breves (máximo dos párrafos), siempre en el idioma de la pregunta y sin
  inventar datos;
- como contexto, los últimos 12 mensajes de la sala;
- la herramienta `buscar_wikipedia` para datos concretos (años, fechas,
  cifras, personas), con hasta 3 rondas de llamadas antes de responder;
- un timeout de 60 s con `AbortController`; la respuesta se sanea y se recorta
  al límite de mensaje compartido.

**Componentes creados y modificados.**

- **Creados:** `server/src/ollama.ts` (cliente de Ollama + herramienta de
  Wikipedia), `server/test/ollama.test.ts`, `web/src/components/AiAvatar.vue`
  y `web/verify-chat.mjs` (verificación de extremo a extremo: dos clientes
  chatean, uno pregunta al asistente y todos reciben la respuesta).
- **`shared/src/schemas.ts` y `shared/src/events.ts`:** nuevo evento `ai:ask`
  con su esquema Zod (`aiAskSchema`), el tipo de ack `AiResult` y la identidad
  compartida `AI_USER` ("Asistente IA"), de modo que cliente y servidor
  compilan contra los mismos contratos.
- **`server/src/socket.ts`:** el manejador `ai:ask` valida la pregunta con
  Zod, aplica un rate limit propio, publica la pregunta en la sala, responde
  el ack de inmediato y recién entonces consulta al modelo; la respuesta
  llega después como un `message:new` normal enviado por `AI_USER`.
- **`server/src/rooms.ts`:** `setExternalTyping()` muestra al bot como
  "escribiendo" aunque no sea miembro de la sala.
- **`web/src/stores/chat.ts`:** la acción `askAI()` emite `ai:ask` con ack y
  timeout de 5 s, y avisa con un toast si algo falla.
- **`web/src/components/MessageComposer.vue`:** botón de alternancia **IA** y
  prefijos `@ia` / `@ai` / `@ollama` para dirigirse al asistente aunque el
  botón esté apagado.

**Estados manejados.**

- `aiMode` en el compositor: alterna entre mensaje normal y pregunta a la IA;
  el placeholder cambia según el modo.
- "Pensando": mientras el modelo responde, el servidor reutiliza el
  indicador de escritura y `MessageList` lo muestra como una tarjeta propia
  ("Asistente IA está pensando" con tres puntos animados), separado del
  indicador de los usuarios.
- Errores: Ollama apagado, timeout o respuesta vacía se convierten en
  `OllamaError` con un mensaje claro que se publica en la sala ("El asistente
  no pudo responder: …"); si el envío falla, se muestra un toast y se
  conserva el borrador del mensaje.
- Uso intensivo: rate limit dedicado para `ai:ask` (ráfaga de 3, luego 1 cada
  4 s) → "El asistente está ocupado, inténtalo en un momento."
- El ack se envía antes de empezar la inferencia: un modelo lento nunca
  parece un mensaje perdido.

### 5. Modificaciones visuales

Para integrar el asistente al diseño existente sin romperlo:

- **Avatar propio** (`AiAvatar.vue`): SVG dibujado a mano con degradado
  violeta y un destello, en lugar de los avatares generados de DiceBear, con
  anillo de acento en la lista de mensajes.
- **Insignia "IA · Ollama local"** junto al nombre del asistente en cada
  grupo de mensajes.
- **Burbuja-respuesta** (clase `.ai-bubble`): las respuestas se ven como una
  tarjeta suave con borde, filo de acento a la izquierda y animación de
  entrada (`msg-in`), con variantes para el modo oscuro; los colores quedan
  apagados a propósito para convivir con los mensajes normales.
- **Indicador de "pensando"** propio con el avatar del bot y tres puntos
  animados, en lugar del texto plano "está escribiendo".
- **Botón IA** en el compositor con icono de destello y estado activo con la
  paleta `brand` del proyecto (mismos radios, bordes y sombras del resto de
  la UI).
- **Panel de personas:** bloque propio "Asistente · Ollama local · siempre
  disponible" con punto verde, para que el bot no influya el conteo de
  usuarios en línea.
- **Estado vacío** con la pista: "o escribe `@ia` para preguntarle al
  asistente local".

Además, toda la interfaz se tradujo al español y se añadió el selector de
fondos ("Fondo") con degradados que adaptan los colores de la UI mediante
variables CSS, manteniendo la paleta y el dark mode originales.

### 6. Dificultades encontradas y cómo se resolvieron

1. **El modelo pequeño alucinaba datos.** Se resolvió con un prompt de
   sistema estricto ("nunca inventes datos", respuestas cortas) y la
   herramienta `buscar_wikipedia`: para datos concretos el modelo consulta
   Wikipedia (con respaldo por búsqueda si el título exacto no existe) y, si
   la herramienta no encuentra nada, lo dice claramente en lugar de inventar.
2. **Ollama apagado o lento.** Se creó la clase `OllamaError` con mensajes
   claros en español ("Ollama respondió con 503. ¿Está arrancado?"), un
   timeout de 60 s y la publicación del error en la sala para que todos lo
   vean; el indicador de "pensando" se limpia siempre en el `finally`.
3. **La inferencia local tardaba y parecía un mensaje perdido.** Se envía el
   ack nada más aceptar la pregunta y la respuesta llega después como un
   mensaje normal; mientras tanto, la sala ve el estado "pensando".
4. **La pregunta aparecía dos veces en el contexto del modelo.** Se captura
   el historial de la sala *antes* de insertar la pregunta, así el modelo la
   recibe una sola vez.
5. **Abuso y coste de la inferencia.** `ai:ask` tiene rate limit propio y más
   estricto que los mensajes normales, validación con Zod (`aiAskSchema`) y
   saneado tanto de la pregunta como de la respuesta.
6. **El bot no debe parecer un usuario más.** La identidad `AI_USER` se
   comparte desde `shared`, el asistente tiene avatar, insignia y bloque
   propios, y su "escribiendo" es externo (`setExternalTyping`): nunca se
   suma a la lista de miembros ni al conteo de la sala.
7. **Mantener el tipado de extremo a extremo.** El evento se agregó en el
   paquete `shared` (esquema + tipos), de modo que cualquier cambio que rompa
   el contrato falla en `npm run typecheck` / build y no en tiempo de
   ejecución.
8. **No había una prueba del flujo completo.** Se creó
   `web/verify-chat.mjs`, que simula dos clientes, envía un mensaje normal,
   pregunta al asistente y verifica que todos reciban su respuesta; la lógica
   pura (contexto, herramientas, errores) queda cubierta por
   `server/test/ollama.test.ts`.
