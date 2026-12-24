import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import path from 'node:path'
import { build } from 'esbuild'

/** Execute the actual pre-R5 reader/writer/recovery, not a permissive mock of their contract. */
export async function loadLegacyV11R4() {
  const root = process.cwd()
  const revision = 'ccc221c820f97c30dd87cd4f9a1e31dc7e2d50c5'
  const frozen = new Set(['storageV11.ts', 'recoveryV11.ts', 'teachingHostV11.ts',
    'teachingDomainV11.ts', 'v11Keys.ts', 'v11.ts'])
  const result = await build({
    stdin: { contents: `export * from './src/data/storageV11';
      export * from './src/data/recoveryV11'; export * from './src/data/validators/v11';
      export * from './src/data/teachingHostV11';`, resolveDir: root },
    bundle: true, write: false, platform: 'browser', format: 'iife', globalName: 'LegacyV11R4',
    plugins: [{ name: 'frozen-r4-contract', setup(builder) {
      builder.onLoad({ filter: /[\\/]src[\\/].*\.ts$/ }, async ({ path: filename }) => {
        if (!frozen.has(path.basename(filename))) return undefined
        const relative = path.relative(root, filename).split(path.sep).join('/')
        const { stdout } = await promisify(execFile)('git', ['show', `${revision}:${relative}`],
          { cwd: root, encoding: 'utf8', maxBuffer: 1024 * 1024 })
        return { contents: stdout, loader: 'ts', resolveDir: path.dirname(filename) }
      })
    } }],
  })
  return new Function(`${result.outputFiles[0].text}; return LegacyV11R4;`)() as
    typeof import('../data/storageV11') & typeof import('../data/recoveryV11')
    & typeof import('../data/validators/v11') & typeof import('../data/teachingHostV11')
}
