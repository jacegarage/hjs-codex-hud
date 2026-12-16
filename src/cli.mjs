import { readFileSync } from 'node:fs';
import { loadTheme, paneEnvironment, saveTheme, themeCatalog, themePath, themePreset } from './theme.mjs';

export const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export function width(value) {
    const cols = Number(value);
    if (!Number.isInteger(cols) || cols < 12 || cols > 400) throw new Error('列数必须是 12 至 400 的整数。');
    return cols;
}

export async function configureTheme(args) {
    const pane = args.includes('--pane');
    args = args.filter(arg => arg !== '--pane');
    const [action, input, mode] = args;
    const env = pane ? paneEnvironment(process.env, action !== 'show') : process.env;
    if (action === 'list' && args.length === 1) {
        for (const [id, theme] of Object.entries(themeCatalog())) console.log(id + ' · ' + theme.name);
        return;
    }
    if (action === 'show' && args.length === 1) {
        console.log(JSON.stringify({ path: themePath(env), theme: loadTheme(env) }, null, 2));
        return;
    }
    if (action === 'set' && input && args.length <= 3) {
        console.log(await saveTheme(themePreset(input, mode), env));
        return;
    }
    if (action === 'import' && input && args.length === 2) {
        console.log(await saveTheme(JSON.parse(readFileSync(input, 'utf8')), env));
        return;
    }
    throw new Error('用法：theme [--pane] list | theme show | theme set <编号> [dark|light] | theme import <theme.json>');
}
