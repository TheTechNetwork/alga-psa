import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export const plugin = 'build/webpack/plugins/next-trace-entrypoints-plugin.js';
export const collector = 'build/collect-build-traces.js';
const inputs = {
  [plugin]: '5c66b8c1b0046fd4dac2ce5580776c1c62c3579a0cb73780a7eeef9ce87640f9',
  [collector]: '36bdde55826375f9660096266a7b7185df99fc3b67dc885b29ed5cf721f47931',
  'build/index.js': '2588186439180a57f5de79969de1bb0c6c8673c53e1e5e42bb288eab928d6b7f',
  'compiled/@vercel/nft/index.js': 'a6352032f602e963f48d8e1b08be6229aacfacbdfe9a781df49696963069f096',
  'compiled/webpack/bundle5.js': '160783052de1415ab5d77c32a810173df55a5e0de2e0ec0c594b2728b9b33516',
};
const outputs = {
  [plugin]: 'aff6238ebf0fe79087b5ed76d33e0b84b48706e5e072fe964e30d59631fd1a4c',
  [collector]: '1e4c7a280d4424ed116cd1b5b6e80be2b37951ec88cafb8e0384e745522b0695',
};
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const dist = 'node_modules/next/dist';

// Only prepare the reviewed compiler. A change of version uses stock Next.
// A mismatch within the pinned build is an error. Never modify the install
// while applying or verifying a patch.
export function prepare(root) {
  const version = JSON.parse(readFileSync(join(root, 'node_modules/next/package.json'))).version;
  if (version !== '16.5.3') return null;
  const patch = readFileSync(new URL('./16.5.3.patch', import.meta.url));
  if (digest(patch) !== '2a19379c3a7488258929a910cd925c1ea90b5ba88ce531a3a0070e0b3eae75b5') {
    throw new Error('Unverified Next trace patch');
  }
  const scratch = mkdtempSync(join(tmpdir(), 'next-tracing-'));
  try {
    const builds = {};
    for (const [file, hash] of Object.entries(inputs)) {
      const path = join(root, dist, file);
      const stock = readFileSync(path);
      if (digest(stock) !== hash) throw new Error('Unexpected Next compiler input ' + file);
      if (Object.hasOwn(outputs, file)) {
        const copy = join(scratch, dist, file);
        mkdirSync(dirname(copy), { recursive: true });
        writeFileSync(copy, stock);
        builds[file] = { path, stock };
      }
    }
    execFileSync('git', ['apply', '--whitespace=error', '-'], { cwd: scratch, input: patch });
    for (const [file, hash] of Object.entries(outputs)) {
      const candidate = readFileSync(join(scratch, dist, file));
      if (digest(candidate) !== hash) throw new Error('Unexpected Next compiler output ' + file);
      builds[file].candidate = candidate;
    }
    return builds;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
