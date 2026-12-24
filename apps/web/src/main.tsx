import '@fontsource-variable/outfit'
import { preloadFeatures } from 'motion/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './styles.css'

// Motion loads the code for sliding lists and dragging when it is first needed. Then it would come too late.
void preloadFeatures()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
