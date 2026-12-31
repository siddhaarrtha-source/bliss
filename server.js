import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distIndex = path.join(__dirname, 'dist', 'index.html');

async function boot() {
  if (!fs.existsSync(distIndex)) {
    const { build } = await import('vite');
    await build({ root: __dirname });
  }

  const serverTsPath = path.join(__dirname, 'server.ts');

  try {
    await import(pathToFileURL(serverTsPath).href);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : '';
    if (code !== 'ERR_UNKNOWN_FILE_EXTENSION') {
      throw err;
    }

    const compiledPath = path.join(__dirname, '.server.compiled.mjs');
    const buildScript =
      "import esbuild from 'esbuild'; await esbuild.build({ entryPoints: ['server.ts'], bundle: true, platform: 'node', format: 'esm', packages: 'external', outfile: '.server.compiled.mjs' });";
    const res = spawnSync(process.execPath, ['--input-type=module', '-e', buildScript], {
      cwd: __dirname,
      stdio: 'inherit',
    });
    if (res.status !== 0) {
      throw err;
    }
    await import(pathToFileURL(compiledPath).href);
  }
}

boot().catch((err) => {
  console.error('Failed to start Bliss server:', err);
  process.exit(1);
});
