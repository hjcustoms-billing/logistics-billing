// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

function copyPdfjsWasm() {
  const src = resolve("node_modules/pdfjs-dist/wasm");
  const dest = resolve("public/pdfjs-wasm");
  if (!existsSync(src)) return;
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true });
}
copyPdfjsWasm();

export default defineConfig({
  // 카드척척과 같은 origin(localhost:8080)이면 localStorage/세션이 섞임 → 물류비 전용 포트
  vite: {
    // GitHub Pages 하위 경로(/logistics-billing/)로 배포할 때 PAGES_BASE로 넘긴다
    base: process.env.PAGES_BASE || "/",
    server: {
      port: 38471,
      strictPort: false,
    },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
    // GitHub Pages는 정적 파일만 올리므로 빌드 결과를 SPA로 만든다. 서버 기능은 Supabase Edge Function(app-api)이 맡는다.
    spa: { enabled: true },
  },
});
