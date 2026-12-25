import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { LOGIN } from './e2e/port.ts'

// "login" is the copy of the site for the tests of the login page. Its login service does not exist.
const PRETEND_LOGIN = {
  'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(`${LOGIN}/pretend`),
  'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('a-made-up-public-value'),
}

const VERSION = { 'import.meta.env.VITE_VERSION': JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'local') }

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  define: { ...VERSION, ...(mode === 'login' && PRETEND_LOGIN) },
  server: { port: 5173, strictPort: true },
  build: { target: 'baseline-widely-available', sourcemap: false },
}))
