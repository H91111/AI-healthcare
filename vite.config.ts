import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default defineConfig({
  base: './',
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:4177', changeOrigin: false } },
  },
  preview: { port: 5173, strictPort: true },
  plugins: [viteSingleFile()],
  build: { license: true },
})
