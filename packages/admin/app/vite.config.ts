import { fileURLToPath } from 'node:url'
import { defineConfig, searchForWorkspaceRoot } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    // the portals engine is its own package beside admin (line c, step c): the dev server may read it too
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), fileURLToPath(new URL('../../portals', import.meta.url))] },
    proxy: {
      '/api': { target: 'http://localhost:4680', ws: true },
      '/instance-skin.css': { target: 'http://localhost:4680' }, // the instance's own skin (server/instanceSkin.ts)
      '/instance-assets': { target: 'http://localhost:4680' }, // its images (server/instanceAssets.ts)
    },
  },
})
