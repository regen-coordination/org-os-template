// The engine's vitest (line d, step 7): the tests that moved from admin with what they test, in tests/v2/. Node's own
// runner keeps tests/*.test.ts (npm test runs both). A test asks for a part of the engine by its name, as admin does,
// and the name resolves through this package's own exports list, so a part not offered there is not found here either.
// `setupFiles`: tests/v2/no-network.setup.ts refuses any request beyond this machine, and fails the test that made it.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const exports = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).exports as Record<string, string>
const alias = Object.entries(exports).map(([part, file]) => ({ find: new RegExp(`^@org-os/portals${part.slice(1).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`), replacement: fileURLToPath(new URL(file, import.meta.url)) }))

export default defineConfig({
  resolve: { alias },
  test: { setupFiles: ['tests/v2/no-network.setup.ts'], include: ['tests/v2/**/*.test.ts'] },
})
