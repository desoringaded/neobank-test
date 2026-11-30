import { cp, mkdir } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
for (const entry of ['index.html', 'receive.html', 'garden.css', 'garden.js', 'scene.js', 'glass.js', 'lens.js', 'dock-glass.js', 'bank.js', 'bank.css',
  'accounts.js', 'accounts.css', 'surfaces.css', 'payments.js', 'payments.css',
  'qr.js', 'qr.css', 'assets']) {
  await cp(entry, 'dist/' + entry, { recursive: true });
}
