import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  // 测试环境不加载项目 PostCSS/Tailwind 配置：页面里的 *.css import
  // 只需被忽略，跑 Tailwind 插件会拖慢并报 "Invalid PostCSS Plugin"
  css: {
    postcss: { plugins: [] },
  },
  test: {
    environment: "happy-dom",
    setupFiles: ["./src/test/setup.ts"],
    globals: true,
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
