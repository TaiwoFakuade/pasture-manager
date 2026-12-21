import { defineConfig } from 'vite';

// The production build goes into docs/ so GitHub Pages can serve
// it straight from the main branch (Settings → Pages → main /docs)
// with no build step on GitHub's side. base './' keeps asset
// paths relative, so the game works under the project subpath
// (taiwofakuade.github.io/pasture-manager/) as well as locally.
export default defineConfig({
  base: './',
  build: {
    outDir: 'docs',
    emptyOutDir: true,
  },
});
