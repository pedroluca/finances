import { useSyncExternalStore } from 'react'

// Mouse e teclado de verdade (desktop, notebook): digita direto, sem teclado na tela
const KEYBOARD_QUERY = '(hover: hover) and (pointer: fine)'

function subscribe(onChange: () => void) {
  const query = window.matchMedia(KEYBOARD_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

/** Digita o PIN no teclado físico? (no toque, celular e tablet, aparece o teclado numérico) */
export function useKeyboardEntry() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(KEYBOARD_QUERY).matches)
}
