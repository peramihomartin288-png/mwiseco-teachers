import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    // Avoid Lightning CSS native bindings that are unavailable in some
    // Android/Termux Node environments.
    cssMinify: 'esbuild',
  },
})
