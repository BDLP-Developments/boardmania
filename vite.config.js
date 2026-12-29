import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    assetsInlineLimit: 0, // The security headers don't allow files written inside other files.
    // One script file. A page that's open during a deploy would ask for parts that are gone.
    rollupOptions: { output: { codeSplitting: false } },
  },
  server: {
    port: 3000,
    strictPort: true,
    // Written out, because the short form changes the Host header, and then the server refuses every change.
    proxy: { '/api': { target: 'http://localhost:3001' } },
  },
});
