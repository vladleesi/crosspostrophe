// Packs src/app into dist/: one page with its style and script inside, an icon, a manifest and the offline worker.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, transform } from 'esbuild';

const app = new URL('../src/app/', import.meta.url);
const dist = new URL('../dist/', import.meta.url);
const target = ['chrome111', 'firefox115', 'safari16.4'];
const read = name => readFile(new URL(name, app), 'utf8');
const hash = text => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

const pack = name => build({ entryPoints: [fileURLToPath(new URL(name, app))], bundle: true, minify: true, format: 'iife', target, charset: 'utf8', legalComments: 'none', write: false });
const [script, theme] = await Promise.all(['main.js', 'theme.js'].map(async name => (await pack(name)).outputFiles[0].text.trim().replaceAll('</script', '<\\/script')));
const style = (await transform(await read('app.css'), { loader: 'css', minify: true, target, charset: 'utf8' })).code.trim();
const policy = [
    "default-src 'none'", `script-src ${hash(theme)} ${hash(script)}`, `style-src ${hash(style)}`, "img-src 'self' http: https: blob: data:", "connect-src 'self' http: https:",
    "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'none'",
].join('; ');
const html = (await read('index.html')).replace(/\n\s*/g, '\n')
    .replace('%POLICY%', () => policy).replace('/*STYLE*/', () => style).replace('/*SCRIPT*/', () => script).replace('/*THEME*/', () => theme);
const license = async (name, file) => `${name}\n\n${(await readFile(new URL(file, import.meta.url), 'utf8')).trim()}\n`;
const files = {
    'index.html': html, 'licenses.txt': [await license('crosspostrophe', '../LICENSE'), await license('marked, which reads the Markdown', '../node_modules/marked/LICENSE'),
        'The GitHub mark, the sun and the moon are from Octicons, https://github.com/primer/octicons, MIT License, Copyright (c) 2026 GitHub Inc.\nThe mark is a trademark of GitHub and links to this project there.\n'].join('\n---\n\n'),
    'icon.svg': await read('icon.svg'), 'manifest.webmanifest': JSON.stringify(JSON.parse(await read('manifest.webmanifest'))),
};
const version = createHash('sha256').update(Object.values(files).join('\n')).digest('hex').slice(0, 12);
files['sw.js'] = (await read('sw.js')).replace('%VERSION%', version);

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await Promise.all(Object.entries(files).map(([name, text]) => writeFile(new URL(name, dist), text)));
console.log(`Built dist/ (${version}): the page is ${(gzipSync(html, { level: 9 }).length / 1024).toFixed(1)} KB compressed.`);
