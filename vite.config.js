import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    // Disable native CSS minification so builds work in Termux/Android
    // without requiring Lightning CSS or an additional esbuild package.
    cssMinify: false,
  },
})
