import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const modules = ['garden.js', 'accounts.js', 'scene.js', 'bank.js', 'payments.js', 'qr.js', 'glass.js', 'lens.js', 'dock-glass.js'];
const styles = ['garden.css', 'accounts.css', 'bank.css', 'payments.css', 'qr.css', 'surfaces.css'];
const code = await Promise.all([...modules, ...styles].map(async name => [name, await readFile(name, 'utf8')]));
const hash = createHash('sha256');
for (const [name, source] of code) hash.update(name).update('\0').update(source).update('\0');
const revision = hash.digest('hex').slice(0, 12);
const filenames = new Map(code.map(([name]) => [name, name.replace(/\.(js|css)$/, '.' + revision + '.$1')]));

await rm('dist', { recursive: true, force: true });
await mkdir('dist');
for (const [name, source] of code) {
  const output = name.endsWith('.js')
    ? source.replace(/(from\s+['"]\.\/)([\w-]+\.js)(['"])/g, (token, prefix, dependency, quote) =>
        filenames.has(dependency) ? prefix + filenames.get(dependency) + quote : token)
    : source;
  await writeFile('dist/' + filenames.get(name), output);
}

const html = (await readFile('index.html', 'utf8')).replace(/(href|src)="([^"]+)"/g,
  (attribute, key, path) => filenames.has(path) ? key + '="' + filenames.get(path) + '"' : attribute);
await writeFile('dist/index.html', html);
await cp('receive.html', 'dist/receive.html');
await cp('assets', 'dist/assets', { recursive: true });
