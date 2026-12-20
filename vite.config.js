import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // Keep stable dependencies cacheable when only screens or business logic change.
        manualChunks(id) {
          // Avoid separate requests for each shared icon or date helper.
          if (/\/node_modules\/lucide-react\//.test(id)) return 'icons'
          if (/\/node_modules\/date-fns\//.test(id)) return 'dates'
          if (/\/node_modules\/(?:@firebase|firebase)\//.test(id)) return 'firebase'
          if (/\/node_modules\/(?:react|react-dom|react-router|react-router-dom|scheduler|@remix-run\/router)\//.test(id)) return 'react'
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.js',
    css: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
})
