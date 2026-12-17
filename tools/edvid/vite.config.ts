import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Server lives on 4821, Vite dev server on 4820. Proxying /api means the
// client can use plain relative fetches and EventSource with no CORS setup.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 4820,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:4821",
        changeOrigin: true,
      },
    },
  },
});
