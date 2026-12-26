// Embed terminal runs instead of maintaining a second renderer in the offline page.
import { readFileSync, writeFileSync } from 'node:fs';
import { branchRows } from '../src/layout.mjs';
import { branchPalette, themeCatalog, themePreset } from '../src/theme.mjs';
import { demoGit, scenarios } from '../src/branch-demo.mjs';

const page = new URL('../docs/index.html', import.meta.url);
const html = readFileSync(page,'utf8');
const theme = themePreset('E4');
const keys = branchPalette(theme);
const palettes = {};
for (const name of Object.keys(themeCatalog())) {
    for (const mode of ['dark','light']) palettes[name+mode] = branchPalette(themePreset(name,mode));
}
const scenes = {};
for (const [key,[label,hint]] of Object.entries(scenarios)) {
    const now = new Date(2026,0,7,12,25);
    const {panel} = demoGit(key,now);
    const widths = {};
    if (panel) for (const width of [32,56,80,100,116,140]) {
        widths[width] = branchRows(panel,width,theme,now).map(row=>row.map(run=>{
            const color = keys.indexOf(run.color);
            if (color < 0) throw Error('Unknown branch ink');
            return [run.text,color,Number(run.bold)];
        }));
    }
    scenes[key] = {label,hint,widths};
}
const marker = /(<script id="branch-data" type="application\/json">).*?(<\/script>)/s;
if (!marker.test(html)) throw Error('Missing branch-data');
const next = html.replace(marker,(_,open,close)=>open+JSON.stringify({palettes,scenes}).replaceAll('<','\\u003c')+close);
if (process.argv.includes('--check')) {
    if (next !== html) throw Error('交互预览过期，请运行 node scripts/preview.mjs');
} else writeFileSync(page,next);
