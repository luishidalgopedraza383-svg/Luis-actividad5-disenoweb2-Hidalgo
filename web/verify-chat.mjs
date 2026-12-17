/* global process, console, setTimeout, clearTimeout */
// End-to-end check: two clients chat, then one of them asks the local
// Ollama assistant and everyone in the room receives its answer.
import { io } from 'socket.io-client'

const url = process.env.URL ?? 'http://localhost:5173'
const roomId = `verify-${Date.now()}`
const AI_ID = 'ai-assistant'

const a = io(url, { transports: ['websocket'] })
const b = io(url, { transports: ['websocket'] })

const join = (s, name) =>
  new Promise((resolve, reject) => {
    s.emit('room:join', { roomId, name }, (res) =>
      res.ok ? resolve(res) : reject(new Error(res.error)),
    )
    setTimeout(() => reject(new Error('join timeout')), 5000)
  })

/** Resolve with the next message Bob receives that matches `predicate`. */
const waitForMessage = (predicate, ms = 5000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      b.off('message:new', onMessage)
      reject(new Error('timeout waiting for a message'))
    }, ms)
    function onMessage(payload) {
      if (!predicate(payload)) return
      clearTimeout(timer)
      b.off('message:new', onMessage)
      resolve(payload)
    }
    b.on('message:new', onMessage)
  })

const [ja] = await Promise.all([join(a, 'Alice'), join(b, 'Bob')])
console.log('join ok -> members:', ja.snapshot.members.map((m) => m.name).join(', '))

// --- 1. plain message between the two clients ---
const gotPlain = waitForMessage((m) => m.text === 'hola desde el chat local')
const sent = await new Promise((resolve) =>
  a.emit('message:send', { text: 'hola desde el chat local' }, resolve),
)
if (!sent.ok) throw new Error('send failed: ' + sent.error)
console.log('mensaje directo ok ->', JSON.stringify((await gotPlain).text))

// --- 2. question for the local Ollama assistant ---
const question = process.argv[2] ?? 'Responde en una sola línea: ¿qué es Vue?'
const gotAi = waitForMessage((m) => m.authorId === AI_ID, 120000)
const asked = await new Promise((resolve) =>
  a.emit('ai:ask', { text: question }, resolve),
)
if (!asked.ok) throw new Error('ai:ask failed: ' + asked.error)
console.log('ai:ask aceptada -> messageId:', asked.messageId)

const aiMessage = await gotAi
console.log(`respuesta de "${aiMessage.authorName}":`)
console.log('  ' + aiMessage.text)
console.log('CHAT + OLLAMA OK ✅')

a.close()
b.close()
process.exit(0)
