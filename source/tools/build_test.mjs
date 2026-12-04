// Build a test copy of the app that uses the fake store and fake rates.
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const swap = {
  name: 'swap',
  setup(b) {
    b.onResolve({ filter: /^\.\/store\.js$/ }, () => ({ path: path.join(root, 'tools/fake_store.js') }));
    b.onResolve({ filter: /^\.\/rates\.js$/ }, () => ({ path: path.join(root, 'tools/fake_rates.js') }));
  }
};
mkdirSync(path.join(root, 'test-build'), { recursive: true });
cpSync(path.join(root, 'public'), path.join(root, 'test-build'), { recursive: true });
await esbuild.build({ entryPoints: [path.join(root, 'src/app.js')], bundle: true, format: 'esm', outfile: path.join(root, 'test-build/app.js'), plugins: [swap] });
console.log('test build ready');
