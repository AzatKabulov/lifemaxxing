import '@fontsource-variable/outfit'
import { preloadFeatures } from 'motion/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './styles.css'

// Motion loads the code for sliding lists and dragging when it is first needed. Then it would come too late.
void preloadFeatures()

// Safari gives the keys to a clicked button only when it has a `tabindex`, every other browser always does. A field has to
// know that its own "+" was clicked, suggestions hold still as long as the keys are on them, a closed sheet gives them back.
window.addEventListener('mousedown', ({ target }) => (target as Element).closest('button:not([tabindex])')?.setAttribute('tabindex', '0'), true)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
