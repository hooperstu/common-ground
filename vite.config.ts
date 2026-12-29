import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // Relative, so the build works at a domain root and under /common-ground/ on GitHub Pages.
  base: './',
  plugins: [react(), tailwindcss()],
  test: { include: ['src/**/*.test.ts'], exclude: ['src/vendor/**'] },
})
