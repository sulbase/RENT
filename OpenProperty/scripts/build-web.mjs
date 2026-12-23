import { copyFile, mkdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { build, createServer } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const appDist = path.join(dist, "app");
const configFile = path.join(root, "vite.config.ts");

/** Windows: dist suele quedar bloqueado por Wrangler, el explorador o el antivirus. */
async function clearDist() {
  const opts = { recursive: true, force: true, maxRetries: 12, retryDelay: 400 };
  try {
    await rm(dist, opts);
    return;
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? String(err.code) : "";
    if (code !== "EBUSY" && code !== "EPERM") throw err;
    console.warn(
      "[build] No se pudo borrar dist/ entera (carpeta en uso). Se limpia solo dist/app y se sobrescribe el resto.",
    );
    for (const name of ["index.html", "robots.txt", "sitemap.xml", "llms.txt", "icon.svg"]) {
      await unlink(path.join(dist, name)).catch(() => {});
    }
    try {
      await rm(appDist, opts);
    } catch (inner) {
      const innerCode =
        inner && typeof inner === "object" && "code" in inner ? String(inner.code) : "";
      if (innerCode === "EBUSY" || innerCode === "EPERM") {
        throw new Error(
          "dist/app está bloqueada. Cierra wrangler preview/deploy, terminales con pnpm dev o el Worker y cualquier ventana del Explorador en dist/, luego vuelve a ejecutar pnpm build.",
          { cause: inner },
        );
      }
      throw inner;
    }
  }
}

await clearDist();

const iconSvg = await readFile(path.join(root, "icon.svg"));
const publicApp = path.join(root, "public");
await mkdir(publicApp, { recursive: true });
for (const size of [192, 512, 180]) {
  const name = size === 180 ? "apple-touch-icon.png" : `pwa-${size}x${size}.png`;
  await sharp(iconSvg).resize(size, size).png().toFile(path.join(publicApp, name));
}

/** SSR de la landing antes del build de la SPA (evita choque con vite-plugin-pwa y con pnpm dev). */
const server = await createServer({
  configFile,
  server: { middlewareMode: true, watch: null },
  optimizeDeps: { noDiscovery: true },
  appType: "custom",
});

let landingBundle;
try {
  const landing = await server.ssrLoadModule("/src/landing/entry-server.tsx");
  const site = await server.ssrLoadModule("/src/shared/public-site.ts");
  landingBundle = {
    indexHtml: await landing.renderLandingDocument(),
    robotsTxt: site.robotsTxt(),
    sitemapXml: site.sitemapXml(),
    llmsTxt: site.llmsTxt(),
  };
} finally {
  await server.close();
}

await build({ configFile });

await mkdir(dist, { recursive: true });
await writeFile(path.join(dist, "index.html"), landingBundle.indexHtml);
await writeFile(path.join(dist, "robots.txt"), landingBundle.robotsTxt);
await writeFile(path.join(dist, "sitemap.xml"), landingBundle.sitemapXml);
await writeFile(path.join(dist, "llms.txt"), landingBundle.llmsTxt);
await copyFile(path.join(root, "icon.svg"), path.join(dist, "icon.svg"));