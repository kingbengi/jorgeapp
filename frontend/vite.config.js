import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Escucha en todas las interfaces para que otros usuarios de la red puedan
  // abrir el frontend desde la IP local del servidor.
  server: { host: true },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.js"],
    css: true,
  },
});
