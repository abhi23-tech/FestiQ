import tailwindcss from "@tailwindcss/vite";
export default {
  plugins: [tailwindcss()],
  server: { host: "127.0.0.1", strictPort: true },
  build: {
    rollupOptions: {
      maxParallelFileOps: 4,
    },
  },
};
