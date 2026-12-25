/// <reference types="vite/client" />
export type { CSSProperties } from 'react'

declare global {
  interface ImportMetaEnv {
    readonly VITE_SUPABASE_URL?: string
    readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
    /** The commit this copy of the site was built from. */
    readonly VITE_VERSION: string
  }
}

declare module 'react' {
  // Our own CSS values, like style={{ '--tone': 'red' }}
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined
  }
}
