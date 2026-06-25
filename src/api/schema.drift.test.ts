/**
 * Contract drift test — ensures `src/api/schema.ts` stays in sync with
 * `openapi.json`.
 *
 * On failure, regenerate with:
 *   npm run gen:api
 */

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Repo root is two levels up from src/api/
const repoRoot = resolve(import.meta.dirname, '../..')
const committedSchema = join(repoRoot, 'src', 'api', 'schema.ts')
const specFile = join(repoRoot, 'openapi.json')
const prettierConfig = join(repoRoot, '.prettierrc.json')

describe('OpenAPI schema drift', () => {
  it('src/api/schema.ts is up-to-date with openapi.json (run `npm run gen:api` to fix)', () => {
    const outDir = join(tmpdir(), `mcf-schema-drift-${process.pid}`)
    mkdirSync(outDir, { recursive: true })
    const freshSchema = join(outDir, 'schema.ts')

    try {
      // Use the pinned openapi-typescript binary from the project's own node_modules.
      const bin = join(repoRoot, 'node_modules', '.bin', 'openapi-typescript')
      execFileSync(bin, [specFile, '-o', freshSchema], { cwd: repoRoot })

      // Apply the same Prettier formatting that `npm run gen:api` applies.
      // Pass --config explicitly so Prettier finds the project config even
      // though the temp file lives outside the project directory.
      const prettier = join(repoRoot, 'node_modules', '.bin', 'prettier')
      execFileSync(prettier, ['--config', prettierConfig, '--write', freshSchema], {
        cwd: repoRoot,
      })

      const committed = readFileSync(committedSchema, 'utf8')
      const fresh = readFileSync(freshSchema, 'utf8')

      expect(fresh, 'schema.ts is stale — run `npm run gen:api` to regenerate').toBe(committed)
    } finally {
      if (existsSync(outDir)) {
        rmSync(outDir, { recursive: true, force: true })
      }
    }
  })
})
