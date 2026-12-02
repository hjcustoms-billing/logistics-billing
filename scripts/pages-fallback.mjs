// GitHub Pages는 없는 경로를 404.html로 보내므로, SPA 셸을 index.html과 404.html로 복사한다.
import { copyFileSync, writeFileSync } from "node:fs";

const dir = "dist/client";
copyFileSync(`${dir}/_shell.html`, `${dir}/index.html`);
copyFileSync(`${dir}/_shell.html`, `${dir}/404.html`);
writeFileSync(`${dir}/.nojekyll`, "");
writeFileSync(`${dir}/version.json`, JSON.stringify({ id: process.env.VITE_BUILD_ID ?? "dev" }));
