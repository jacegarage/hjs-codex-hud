import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export const BAR_STYLES = Object.freeze({
    a: '█░', b: '▰▱', c: '━─', d: '●○', e: '■□',
});

export const E4B = Object.freeze({
    model: '#FF9A50',
    project: '#80E0FF',
    git: '#A0C0E0',
    gitBranch: '#FFB070',
    context: '#40E0E8',
    usage: '#FF8A40',
    warning: '#FFE080',
    usageWarning: '#E080FF',
    critical: '#FF6070',
    label: '#D0E0F0',
    barStyle: 'b',
    gradient: Object.freeze({
        angle: 123, middle: 0.55, stops: Object.freeze(['#180F25', '#0C2331', '#1A1430']),
    }),
});

const hex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export function themePath(env = process.env) {
    return resolve(env.HJS_AGENT_HUD_THEME ?? join(env.XDG_CONFIG_HOME || join(homedir(), '.config'),
        'hjs-agent-hud', 'theme.json'));
}

// Both agents share a base palette. A separate pane palette is optional.
export function paneEnvironment(env = process.env, writing = false) {
    if (env.HJS_AGENT_HUD_THEME) return env;
    const path = join(dirname(themePath(env)), 'pane.json');
    return writing || existsSync(path) ? { ...env, HJS_AGENT_HUD_THEME: path } : env;
}

export function loadTheme(env = process.env) {
    const path = themePath(env);
    let custom;
    try {
        custom = JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
        if (!env.HJS_AGENT_HUD_THEME && error.code === 'ENOENT') return E4B;
        throw new Error(`无法读取 HUD 主题 ${path}`, { cause: error });
    }

    return validateTheme(custom);
}

function validateTheme(custom) {
    if (!custom || typeof custom !== 'object' || Array.isArray(custom)) throw new Error('HUD 主题必须是 JSON 对象');
    const result = { ...E4B };
    for (const name of Object.keys(custom)) {
        if (!Object.hasOwn(E4B, name)) throw new Error(`未知 HUD 色彩字段：${name}`);
        if (name === 'gradient') continue;
        if (name === 'barStyle') {
            if (typeof custom.barStyle !== 'string' || !Object.hasOwn(BAR_STYLES, custom.barStyle)) {
                throw new Error('进度条 barStyle 必须是 a、b、c、d 或 e。');
            }
            result.barStyle = custom.barStyle;
            continue;
        }
        if (!hex(custom[name])) throw new Error(`HUD 色彩 ${name} 必须使用 #RRGGBB`);
        result[name] = custom[name];
    }
    if (Object.hasOwn(custom, 'gradient')) {
        const gradient = custom.gradient;
        if (gradient !== null && (!Number.isFinite(gradient?.angle) ||
            !(gradient.middle > 0 && gradient.middle < 1) ||
            !Array.isArray(gradient.stops) || gradient.stops.length !== 3 || !gradient.stops.every(hex))) {
            throw new Error('HUD 渐变需要角度 angle、0 到 1 之间的 middle 和三种颜色 stops；设为 null 可关闭');
        }
        result.gradient = gradient;
    }
    return result;
}

export function themeCatalog() {
    const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
    return JSON.parse(html.match(/<script id="palette-data" type="application\/json">([^<]+)<\/script>/)[1]).themes;
}

export function themePreset(name, mode = 'dark') {
    const match = /^([A-E][1-4])([a-e])?$/i.exec(name ?? '');
    const entry = match && themeCatalog()[match[1].toUpperCase()];
    if (!entry || !['dark', 'light'].includes(mode)) {
        throw new Error('请指定有效主题编号和底色。用 theme list 查看主题，用 dark 或 light 指定底色。');
    }
    const bg = entry.fixedBg || (mode === 'dark' ? '#1b1d21' : '#f7f3ea');
    return validateTheme({
        ...entry[mode], barStyle: match[2]?.toLowerCase() ?? 'b',
        gradient: entry.exportGradient || { angle: 90, middle: 0.5, stops: [bg, bg, bg] },
    });
}

export async function saveTheme(custom, env = process.env) {
    const value = validateTheme(custom);
    const path = themePath(env);
    const parent = dirname(path);
    await mkdir(parent, { recursive: true, mode: 0o700 });
    const stage = await mkdtemp(join(parent, '.theme-'));
    try {
        const file = join(stage, 'theme.json');
        await writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
        await rename(file, path);
    } finally {
        await rm(stage, { recursive: true, force: true });
    }
    return path;
}

export function rgb(hexColor) {
    return [1, 3, 5].map(offset => parseInt(hexColor.slice(offset, offset + 2), 16));
}

// Keep role hues recognizable across brand palettes. Test against every gradient stop.
export function branchPalette(theme) {
    const luminance = channels => channels.reduce((total, value, i) => {
        const v = value / 255;
        return total + [0.2126,0.7152,0.0722][i] * (v <= 0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4);
    },0);
    const backgrounds = theme.gradient.stops.map(stop=>luminance(rgb(stop)));
    const contrast = channels => {
        const l = luminance(channels);
        return Math.min(...backgrounds.map(b=>(Math.max(l,b)+0.05)/(Math.min(l,b)+0.05)));
    };
    const dark = contrast([255,255,255]) > contrast([0,0,0]);
    const mix = (a,b,f) => a.map((v,i)=>Math.round(v*(1-f)+b[i]*f));
    const accessible = (base,accent) => {
        const source = mix(rgb(base),rgb(accent),0.22);
        const end = Array(3).fill(dark?255:0);
        let value = source;
        for (let i=1;i<=20 && contrast(value)<4.5;i++) value = mix(source,end,i/20);
        return '#'+value.map(c=>c.toString(16).padStart(2,'0')).join('');
    };
    const hues = dark ? ['#62e1e9','#c7a4ff','#86b8ff','#7edda5'] : ['#006b77','#6941a5','#254da0','#127146'];
    return [...hues.map((h,i)=>accessible(h,[theme.context,theme.project,theme.git,theme.context][i])),
        ...[theme.warning,theme.critical,theme.label].map(x=>accessible(x,x)),
        dark ? accessible('#ff73ee','#ff73ee') : accessible('#a00082','#a00082')];
}
