import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
export function pwaVersion(root) {
  const hash = createHash('sha256');
  const visit = folder => {
    for (const entry of readdirSync(path.join(root, folder), { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name))) {
      const name = entry.name;
      const relative = path.join(folder, name);
      if (entry.isDirectory()) visit(relative);
      else { hash.update(relative); hash.update(readFileSync(path.join(root, relative))); }
    }
  };
  visit('src');
  for (const name of ['index.html', 'vite.config.ts', 'package-lock.json', 'scripts/pwa-version.mjs']) { hash.update(name); hash.update(readFileSync(path.join(root, name))); }
  return `pwa-${hash.digest('hex').slice(0, 16)}`;
}
