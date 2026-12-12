// Build a double-clickable copy without a package manager, CDN or server.
// Flatten the app's sibling modules into a native browser import map. Named
// modules are shared, so each song and audio engine is initialized only once.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const data = (type, content) => 'data:' + type + ';base64,' + Buffer.from(content).toString('base64');
const types = { woff2: 'font/woff2', svg: 'image/svg+xml', webp: 'image/webp' };
const embed = text => text.replace(/\.\.?\/assets\/([\w-]+\.(woff2|svg|webp))/g,
  (_, file, type) => data(types[type], readFileSync(new URL('../assets/' + file, import.meta.url))));

const imports = {};
for (const file of readdirSync(new URL('../src/', import.meta.url))) {
  if (!file.endsWith('.js')) continue;
  const module = read('src/' + file).replace(/from '\.\/([\w-]+\.js)'/g, "from 'pitchpop/$1'");
  imports['pitchpop/' + file] = data('text/javascript', embed(module));
}
const html = embed(read('index.html'))
  .replace(/<link rel="stylesheet" href="\.\/(src\/[\w-]+\.css)">/g, (_, file) => '<style>' + embed(read(file)) + '</style>')
  .replace('<script type="module" src="./src/app.js"></script>', () =>
    '<script type="importmap">' + JSON.stringify({imports}) + '</script>\n' +
    '  <script type="module">import "pitchpop/app.js"</script>')
  .replace('</head>', () => '<!-- Outfit variable font\n' + read('assets/OFL.txt') + '\n-->\n</head>');

const dist = new URL('../dist/', import.meta.url);
mkdirSync(dist, { recursive: true });
writeFileSync(new URL('PitchPop.html', dist), html);
console.log('Created dist/PitchPop.html');
