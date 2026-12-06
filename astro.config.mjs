import { defineConfig } from "astro/config";

const authApiProxy = {
  // AUTH_API_ORIGIN points dev at another API, e.g. a local mock for UI work.
  target: process.env.AUTH_API_ORIGIN ?? "http://127.0.0.1:3001",
  changeOrigin: false,
  secure: false,
};

export default defineConfig({
  output: "static",
  prefetch: false,
  build: {
    assets: "assets",
    inlineStylesheets: "never",
  },
  vite: {
    build: {
      assetsInlineLimit: 0,
    },
    server: {
      port: 4321,
      strictPort: true,
      proxy: {
        "/api/auth": authApiProxy,
        "/v1": authApiProxy,
        "/health": authApiProxy,
        "/remote/consumer-authorizations": authApiProxy,
        "/remote/host-authorizations": authApiProxy,
        "/remote/hosts": authApiProxy,
        "/remote/enrollments": authApiProxy,
        "/remote/pair": authApiProxy,
      },
    },
  },
});
