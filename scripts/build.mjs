import { cp, mkdir } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
for (const entry of ['index.html', 'garden.css', 'garden.js', 'scene.js', 'glass.js', 'bank.js', 'bank.css', 'assets']) {
  await cp(entry, 'dist/' + entry, { recursive: true });
}
