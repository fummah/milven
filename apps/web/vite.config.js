import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      // Tabler icons behind Ant Design icon names (see src/lib/antIconCompat.jsx).
      // Exact match only, so antd's internal deep imports keep their own icons.
      { find: /^@ant-design\/icons$/, replacement: path.resolve(rootDir, './src/lib/antIconCompat.jsx') },
      { find: '@', replacement: path.resolve(rootDir, './src') }
    ]
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/uploads': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        secure: false
      }
    }
  }
});


