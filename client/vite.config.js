import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Listen on every interface so a phone or another laptop on the same Wi-Fi can open
    // http://<this-computer-ip>:5173 . Vite prints that "Network" address on startup.
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        // Keep the browser's Host header: the API accepts its own origin (and the CSRF check
        // compares the Origin header with it) when the app is opened over the LAN address.
        changeOrigin: false,
      },
    },
  },
  preview: {
    // `npm run preview` serves the production build; it reuses server.proxy above.
    host: true,
    port: 4173,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
  },
})
