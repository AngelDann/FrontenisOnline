import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function emitVersionFile(buildId: string): Plugin {
  return {
    name: 'frontenis-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ buildId }),
      });
    },
  };
}

export default defineConfig(({ command }) => {
  const buildId =
    command === 'serve'
      ? 'dev'
      : process.env.BUILD_ID?.trim() ||
        `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    plugins: [react(), emitVersionFile(buildId)],
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
    },
    server: {
      port: 5173,
      host: true,
      proxy: {
        '/socket.io': {
          target: 'http://localhost:3001',
          ws: true,
        },
        '/api': {
          target: 'http://localhost:3001',
        },
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
  };
});
