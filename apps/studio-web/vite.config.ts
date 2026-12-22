import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const api = "http://127.0.0.1:5274";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // What `staticFile()` resolves to inside the player, and where uploads appear.
  publicDir: fileURLToPath(new URL("../../assets", import.meta.url)),
  resolve: { dedupe: ["react", "react-dom", "remotion"] },
  worker: { format: "es" },
  server: {
    host: "127.0.0.1",
    port: 5273,
    strictPort: true,
    proxy: { "/api": api, "/files": api },
  },
});
