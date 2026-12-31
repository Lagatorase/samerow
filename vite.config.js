// three plain pages, the live rooms are built separately by Wrangler
export default {
  worker: { format: "es" },
  build: { target: "es2022", rollupOptions: { input: ["index.html", "app.html", "privacy.html"] } },
  optimizeDeps: { exclude: ["onnxruntime-web"] },
};
