import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // The page imports map data and movement rules from ../shared.
  server: { fs: { allow: ['..'] } },
})
