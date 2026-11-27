import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Ruhusu Vite kusoma SUPABASE_* bila kutumia VITE_ prefix.
  // SUPABASE_URL na SUPABASE_PUBLISHABLE_KEY ni public client config;
  // usiweke service_role key au API secrets hapa.
  envPrefix: ['SUPABASE_'],
  build: {
    // Disable native CSS minification so builds work in Termux/Android
    // without requiring Lightning CSS or an additional esbuild package.
    cssMinify: false,
  },
})
