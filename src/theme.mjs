import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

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

export function loadTheme(env = process.env) {
    const path = env.HJS_CODEX_HUD_THEME ?? join(env.XDG_CONFIG_HOME || join(homedir(), '.config'),
        'hjs-codex-hud', 'theme.json');
    let custom;
    try {
        custom = JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
        if (!env.HJS_CODEX_HUD_THEME && error.code === 'ENOENT') return E4B;
        throw new Error(`无法读取 HUD 主题 ${path}`, { cause: error });
    }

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

export function rgb(hexColor) {
    return [1, 3, 5].map(offset => parseInt(hexColor.slice(offset, offset + 2), 16));
}
