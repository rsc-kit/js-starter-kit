import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { rscKit } from '@rsc-kit/core/vite'
import { nitro } from 'nitro/vite'
import { fileURLToPath } from 'node:url'

export default defineConfig({
    // APP_URL's port: passkeys are bound to the origin the browser is on, in
    // development as in production.
    server: { port: 3000, strictPort: true },
    plugins: [
        // The node preset is the one server both runtimes start: `bun
        // .output/server/index.mjs` and `node .output/server/index.mjs` run
        // the same file. bun:sqlite stays an import the Node build never makes.
        nitro({ preset: 'node', serveStatic: 'inline' }),
        rscKit({ sourceDir: 'src' }),
        react({ compiler: true }),
        tailwindcss(),
    ],
    // ideal-auth's dist imports its own files without extensions, which
    // Node's ESM loader refuses: it is bundled rather than left to Node to
    // load, in the build's prerender as in the server it writes.
    environments: {
        rsc: { resolve: { noExternal: ['ideal-auth'] } },
        ssr: { resolve: { noExternal: ['ideal-auth'] } },
    },
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./src', import.meta.url)),
        },
    },
})
