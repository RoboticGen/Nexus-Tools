import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

// SharedArrayBuffer (used so the MicroPython worker can sleep and read pins
// synchronously) needs a cross-origin isolated page.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  plugins: [react()],
  server: {headers: isolation},
  preview: {headers: isolation},
  worker: {format: 'es'},
  optimizeDeps: {exclude: ['@micropython/micropython-webassembly-pyscript']},
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/three/')) return 'three';
          if (id.includes('@react-three/')) return 'r3f';
          if (id.includes('@codemirror/') || id.includes('node_modules/codemirror/') || id.includes('@lezer/')) return 'editor';
        },
      },
    },
  },
});
