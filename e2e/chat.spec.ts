import { expect, test, type Page } from '@playwright/test'

/**
 * The showcase test: two real browser contexts (separate cookie jars,
 * separate websockets) talking to each other through the server, asserting
 * message delivery, typing indicators, presence, and reactions.
 */

async function join(page: Page, room: string, name: string): Promise<void> {
  await page.goto(`/r/${room}`)
  // Deep link without a session bounces to the join page with the room kept.
  await expect(page.getByTestId('join-room')).toHaveValue(room)
  await page.getByTestId('join-name').fill(name)
  await page.getByTestId('join-submit').click()
  await expect(page.getByTestId('room-code')).toHaveText(`#${room}`)
}

test('two users chat in realtime', async ({ browser }) => {
  const room = `e2e-${Date.now().toString(36)}`

  const aliceContext = await browser.newContext()
  const bobContext = await browser.newContext()
  const alice = await aliceContext.newPage()
  const bob = await bobContext.newPage()

  // --- Alice joins first and is alone.
  await join(alice, room, 'Alice')
  await expect(alice.getByTestId('member-count')).toHaveText('1 en línea')

  // --- Bob joins: Alice sees presence update + toast.
  await join(bob, room, 'Bob')
  await expect(alice.getByTestId('member-count')).toHaveText('2 en línea')
  await expect(alice.getByTestId('toast')).toContainText('Bob entró')
  await expect(alice.getByTestId('roster')).toContainText('Bob')
  await expect(bob.getByTestId('roster')).toContainText('Alice')

  // --- Bob types: Alice sees the typing indicator, Bob does not see himself.
  await bob.getByTestId('composer-input').fill('Hey Alice!')
  await expect(alice.getByTestId('typing-indicator')).toContainText('Bob está escribiendo')
  await expect(bob.getByTestId('typing-indicator')).not.toContainText('escribiendo')

  // --- Bob sends: both sides receive it; indicator clears for Alice.
  await bob.getByTestId('composer-send').click()
  await expect(bob.getByTestId('message-list')).toContainText('Hey Alice!')
  await expect(alice.getByTestId('message-list')).toContainText('Hey Alice!')
  await expect(alice.getByTestId('typing-indicator')).not.toContainText('escribiendo')

  // --- Alice replies; Bob receives it.
  await alice.getByTestId('composer-input').fill('Hi Bob — realtime works 🎉')
  await alice.getByTestId('composer-send').click()
  await expect(bob.getByTestId('message-list')).toContainText('Hi Bob — realtime works 🎉')

  // --- Alice reacts to Bob's message; the reaction chip shows up for Bob.
  await alice.getByTestId('message').first().hover()
  await alice.getByTestId('react-👍').first().click()
  await expect(bob.getByTestId('reaction-chip').first()).toContainText('👍 1')
  await expect(alice.getByTestId('reaction-chip').first()).toContainText('👍 1')

  // --- Late joiner gets history from the ring buffer.
  const caraContext = await browser.newContext()
  const cara = await caraContext.newPage()
  await join(cara, room, 'Cara')
  await expect(cara.getByTestId('message-list')).toContainText('Hey Alice!')
  await expect(cara.getByTestId('message-list')).toContainText('Hi Bob — realtime works 🎉')
  await expect(cara.getByTestId('member-count')).toHaveText('3 en línea')

  // --- Leaving updates presence for the others.
  await caraContext.close()
  await expect(alice.getByTestId('member-count')).toHaveText('2 en línea')
  await expect(alice.getByTestId('toast').last()).toContainText('Cara salió')

  await aliceContext.close()
  await bobContext.close()
})

test('file sharing delivers an inline image', async ({ browser }) => {
  const room = `e2e-files-${Date.now().toString(36)}`

  const senderContext = await browser.newContext()
  const receiverContext = await browser.newContext()
  const sender = await senderContext.newPage()
  const receiver = await receiverContext.newPage()

  await join(sender, room, 'Uploader')
  await join(receiver, room, 'Viewer')

  // A tiny valid PNG (1x1, red).
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
    'base64',
  )
  await sender.getByTestId('file-input').setInputFiles({
    name: 'pixel.png',
    mimeType: 'image/png',
    buffer: png,
  })

  const image = receiver.getByTestId('attachment-image')
  await expect(image).toBeVisible()
  // The image must actually load from the upload endpoint (natural size > 0).
  await expect
    .poll(async () => image.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0)

  await senderContext.close()
  await receiverContext.close()
})

test('join page validates input and can mint a room', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('join-submit').click()
  await expect(page.getByTestId('join-error')).toContainText('nombre')

  await page.getByTestId('join-name').fill('Solo')
  await page.getByTestId('join-submit').click()
  // Blank room code mints a readable slug like swift-otter-3f9c.
  await expect(page).toHaveURL(/\/r\/[a-z]+-[a-z]+-[0-9a-f]{4}$/)
  await expect(page.getByTestId('member-count')).toHaveText('1 en línea')
})
