import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/@mui/') || id.includes('\\@mui\\')) return 'vendor-mui';
          if (id.includes('/@emotion/') || id.includes('\\@emotion\\')) return 'vendor-emotion';
          if (id.includes('/lucide-react/') || id.includes('\\lucide-react\\')) return 'vendor-icons';
          if (id.includes('/@supabase/') || id.includes('\\@supabase\\')) return 'vendor-supabase';
          if (id.includes('/react-router') || id.includes('\\react-router')) return 'vendor-router';
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('\\react\\') || id.includes('\\react-dom\\')) return 'vendor-react';
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
});
