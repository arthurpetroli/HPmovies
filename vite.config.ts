import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import legacy from '@vitejs/plugin-legacy';

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    // WebViews de TV e celulares antigos. Acima do Chrome 64 o navegador recebe o pacote
    // moderno, então os polyfills dele são escolhidos pelo uso real do código. No build, os
    // plugins nativos do rolldown-vite ficam desligados: eles pulam o rebaixamento do pacote
    // final e deixavam `??` (Chrome 80+) passar, o que dá tela branca nesses aparelhos.
    plugins: [react(), legacy({ targets: ['Chrome >= 60'], modernPolyfills: true })],
    experimental: command === 'build' ? { enableNativePlugin: false } : undefined,
    build: { outDir: 'dist/web', cssTarget: 'chrome60' },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': {
          target: env.DEV_API_PROXY_URL || `http://127.0.0.1:${env.BACKEND_PORT || env.PORT || 4000}`,
          changeOrigin: true,
        },
      },
    },
    preview: { host: '127.0.0.1', port: 5173, strictPort: true },
  };
});
