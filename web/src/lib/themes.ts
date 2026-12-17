/**
 * Background themes. The old light/dense dark toggle is gone: the app now
 * sits on one of four full-viewport gradients and every surface above it
 * is a white glass panel, so a single set of colours works for all four.
 */
export interface ChatTheme {
  id: string
  name: string
  /** Gradient used by the swatch in the picker. */
  swatch: string
}

export const DEFAULT_THEME_ID = 'mar'

export const THEMES: ChatTheme[] = [
  {
    id: 'mar',
    name: 'Azul mar neón',
    swatch: 'linear-gradient(135deg, #00e5ff 0%, #0057ff 100%)',
  },
  {
    id: 'vino',
    name: 'Rojo vino neón',
    swatch: 'linear-gradient(135deg, #ff3366 0%, #7a0c25 100%)',
  },
  {
    id: 'anochecer',
    name: 'Cielo anochecer morado',
    swatch: 'linear-gradient(135deg, #c4b5fd 0%, #3b1d7a 100%)',
  },
  {
    id: 'atardecer',
    name: 'Atardecer naranja',
    swatch: 'linear-gradient(135deg, #ffb347 0%, #8a3a0f 100%)',
  },
]

const STORAGE_KEY = 'vite-chat-bg'

/** Theme id to restore from a previous session, falling back to the default. */
export function storedThemeId(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved && THEMES.some((theme) => theme.id === saved)) return saved
  } catch {
    /* storage unavailable (private mode): keep the default */
  }
  return DEFAULT_THEME_ID
}

/** Persist the choice and stamp it on <html> so the CSS can pick the gradient. */
export function applyTheme(id: string): void {
  const valid = THEMES.some((theme) => theme.id === id) ? id : DEFAULT_THEME_ID
  document.documentElement.dataset.bg = valid
  try {
    localStorage.setItem(STORAGE_KEY, valid)
  } catch {
    /* storage unavailable: the theme still applies for this session */
  }
}
