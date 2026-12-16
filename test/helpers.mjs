import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Import the built package from an isolated working directory so the SQLite
 * cache never touches the repository root.
 */
export async function importDDNet() {
  const cwd = mkdtempSync(join(tmpdir(), 'ddnet-test-'));
  process.chdir(cwd);

  const mod = await import('../dist/DDNet.js');

  return { mod, cwd };
}
