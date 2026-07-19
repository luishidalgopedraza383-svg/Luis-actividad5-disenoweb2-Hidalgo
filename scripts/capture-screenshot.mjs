/**
 * Captures the README hero screenshot: two real browser sessions (one light,
 * one dark) chatting through the actual server, composited side by side.
 *
 * Usage: pnpm build && pnpm screenshot
 * Output: docs/assets/screenshot.png
 */
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const PORT = Number(process.env.SCREENSHOT_PORT ?? 4611)
const BASE = `http://localhost:${PORT}`
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'docs', 'assets', 'screenshot.png')

const PANE = { width: 820, height: 640 }
const ROOM = 'launch-day'

async function waitForServer(url, tries = 60) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`Server at ${url} did not come up`)
}

async function join(page, name) {
  await page.goto(`${BASE}/r/${ROOM}`)
  await page.getByTestId('join-name').fill(name)
  await page.getByTestId('join-submit').click()
  await page.getByTestId('room-code').waitFor()
}

async function send(page, text) {
  await page.getByTestId('composer-input').fill(text)
  await page.getByTestId('composer-send').click()
  await page.getByTestId('message-list').getByText(text).first().waitFor()
}

async function react(page, messageText, emoji) {
  const bubble = page.getByTestId('message').filter({ hasText: messageText }).first()
  await bubble.hover()
  await bubble.locator(`[data-testid="react-${emoji}"]`).click()
  await page.mouse.move(10, 10) // hide the hover palette again
}

/** A believable "shared design asset": gradient + shapes drawn on a canvas. */
async function makeBannerPng(page) {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 360
    const ctx = canvas.getContext('2d')
    const gradient = ctx.createLinearGradient(0, 0, 640, 360)
    gradient.addColorStop(0, '#7c3aed')
    gradient.addColorStop(1, '#2563eb')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 640, 360)
    ctx.fillStyle = 'rgba(255,255,255,0.12)'
    for (const [x, y, r] of [
      [520, 60, 90],
      [90, 300, 120],
      [600, 320, 60],
    ]) {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 52px system-ui, sans-serif'
    ctx.fillText('vite-chat 1.0', 40, 120)
    ctx.font = '26px system-ui, sans-serif'
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    ctx.fillText('rooms · presence · file sharing', 40, 170)
    return canvas.toDataURL('image/png')
  })
  return Buffer.from(dataUrl.split(',')[1], 'base64')
}

async function main() {
  const server = spawn(process.execPath, [path.join(ROOT, 'server', 'dist', 'index.js')], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore',
  })

  const browser = await chromium.launch()
  try {
    await waitForServer(`${BASE}/healthz`)

    const mayaContext = await browser.newContext({
      viewport: PANE,
      deviceScaleFactor: 2,
      colorScheme: 'light',
    })
    const leoContext = await browser.newContext({
      viewport: PANE,
      deviceScaleFactor: 2,
      colorScheme: 'dark',
    })
    const maya = await mayaContext.newPage()
    const leo = await leoContext.newPage()

    await join(maya, 'Maya')
    await join(leo, 'Leo')

    await send(leo, 'Morning Maya! ☕ Ready for launch day?')
    await send(maya, 'Absolutely — just tagged v1.0.0 🚀')
    await send(maya, 'Changelog ended up 42 commits long, don’t ask')

    const banner = await makeBannerPng(leo)
    await leo
      .getByTestId('file-input')
      .setInputFiles({ name: 'hero-banner.png', mimeType: 'image/png', buffer: banner })
    await maya.getByTestId('attachment-image').waitFor()
    await send(leo, 'New hero banner just landed — thoughts?')

    await react(leo, 'just tagged v1.0.0', '🎉')
    await react(maya, 'New hero banner just landed', '❤️')
    await maya.getByTestId('reaction-chip').first().waitFor()
    await leo.getByTestId('reaction-chip').first().waitFor()

    // Maya's pane first (clean composer), then her typing shows up on Leo's.
    await new Promise((resolve) => setTimeout(resolve, 400))
    const mayaShot = await maya.screenshot({ type: 'png' })

    await maya.getByTestId('composer-input').fill('Love it! Writing the announcement now')
    await leo.getByTestId('typing-indicator').getByText('Maya is typing').waitFor()
    const leoShot = await leo.screenshot({ type: 'png' })

    // Composite the two panes side by side.
    const GAP = 16
    const collage = await browser.newPage({
      viewport: { width: PANE.width * 2 + GAP * 3, height: PANE.height + GAP * 2 },
      deviceScaleFactor: 1.4,
    })
    const toUri = (buf) => `data:image/png;base64,${buf.toString('base64')}`
    await collage.setContent(`
      <style>
        body { margin: 0; display: flex; gap: ${GAP}px; padding: ${GAP}px;
               background: linear-gradient(135deg, #ede9fe 0%, #dbeafe 100%); }
        img { width: ${PANE.width}px; height: ${PANE.height}px;
              border-radius: 10px; box-shadow: 0 8px 24px rgb(0 0 0 / 0.18); }
      </style>
      <img src="${toUri(mayaShot)}" alt="Maya (light theme)">
      <img src="${toUri(leoShot)}" alt="Leo (dark theme)">
    `)
    await mkdir(path.dirname(OUT), { recursive: true })
    await collage.screenshot({ path: OUT, type: 'png' })
    console.log(`Saved ${OUT}`)
  } finally {
    await browser.close()
    server.kill()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
