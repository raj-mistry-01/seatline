import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'SEATLINE_');
  const target = env.SEATLINE_GATEWAY_URL || 'http://127.0.0.1:3000';
  return {
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: { '/api': target, '/graphql': target },
    },
  };
});
