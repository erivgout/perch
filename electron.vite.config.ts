import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

const alias = { '@shared': resolve(__dirname, 'src/shared') }

export default defineConfig({
  main: {
    resolve: { alias },
    build: { rollupOptions: { input: { index: resolve(__dirname, 'src/main/index.ts') } } }
  },
  preload: {
    resolve: { alias },
    build: {
      // Sandboxed preloads must be single self-contained CommonJS files.
      isolatedEntries: true,
      externalizeDeps: false,
      rollupOptions: {
        input: {
          control: resolve(__dirname, 'src/preload/control.ts'),
          wallpaper: resolve(__dirname, 'src/preload/wallpaper.ts'),
          mate: resolve(__dirname, 'src/preload/mate.ts')
        },
        output: { format: 'cjs', entryFileNames: '[name].js' }
      }
    }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    resolve: { alias },
    plugins: [react()],
    build: {
      rollupOptions: {
        input: {
          control: resolve(__dirname, 'src/renderer/control/index.html'),
          wallpaper: resolve(__dirname, 'src/renderer/wallpaper/index.html'),
          mate: resolve(__dirname, 'src/renderer/mate/index.html')
        }
      }
    }
  }
})
