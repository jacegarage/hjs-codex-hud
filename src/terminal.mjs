import { deflateSync } from 'node:zlib';
import { rgb } from './theme.mjs';

const ESC = '\x1b';
const TILE_WIDTH = 16;
const TILE_HEIGHT = 32;
const BLOCK_CELL_WIDTH = 32;
const BLOCK_CELL_HEIGHT = 64;
// Use the gallery's six staggered rows with enough height to read in a terminal.
const SHADE_ROW_HEIGHT = 8;
const SHADE_ROWS = 6;
const SHADE_DOT_WIDTH = 5;
const SHADE_DOT_HEIGHT = 6;
const BLOCK_HEIGHT = SHADE_ROWS * SHADE_ROW_HEIGHT;
const BLOCK_TOP = (BLOCK_CELL_HEIGHT - BLOCK_HEIGHT) / 2;
const IMAGE_IDS = [825401, 825402, 825403, 825404, 825405];
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function safeText(value) {
    if (typeof value !== 'string' && typeof value !== 'number') return '';
    return String(value).replace(/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu, ' ');
}

export function* terminalCells(text) {
    for (const { segment } of graphemes.segment(text)) {
        const head = segment.codePointAt(0);
        if (/^[\p{Mark}\u200b\u200c\u200d\ufeff]$/u.test(segment)) {
            yield [segment, 0];
        } else if (/\p{Emoji_Presentation}|\uFE0F/u.test(segment) ||
            head >= 0x1100 && (head <= 0x115f || head >= 0x2e80 && head <= 0xa4cf ||
            head >= 0xac00 && head <= 0xd7a3 || head >= 0xf900 && head <= 0xfaff ||
            head >= 0xfe10 && head <= 0xfe6f || head >= 0xff01 && head <= 0xff60 ||
            head >= 0xffe0 && head <= 0xffe6 || head >= 0x20000 && head <= 0x3fffd)) {
            yield [segment, 2];
        } else {
            yield [segment, 1];
        }
    }
}

export function textWidth(text) {
    let total = 0;
    for (const [, width] of terminalCells(text)) total += width;
    return total;
}

export function meterText(run) {
    // A shade character can collapse to a solid tint in terminal UIs.
    // Braille dots keep style A's staggered pattern on the ANSI path.
    return run.meter === 'a' ? run.text.replaceAll('░', '⢕') : run.text;
}

function visibleRun(run, ansi) {
    if (!ansi || !run.color && !run.bold) return run.text;
    const text = meterText(run);
    const commands = [];
    if (run.bold) commands.push('1');
    if (run.color) commands.push('38;2;' + rgb(run.color).join(';'));
    return `${ESC}[${commands.join(';')}m${text}${ESC}[0m`;
}

function kitty(keys, data = '') {
    return `${ESC}_G${keys};${data}${ESC}\\`;
}

function placeImage(buffer, { id, width, height, columns, rows, depth, channels }) {
    const chunks = deflateSync(buffer).toString('base64').match(/.{1,4096}/g);
    const header = `a=T,t=d,f=${channels * 8},o=z,s=${width},v=${height},c=${columns},r=${rows},i=${id},z=${depth},C=1,q=2`;
    return chunks.map((chunk, index) =>
        kitty(`${index ? '' : header + ','}m=${Number(index + 1 < chunks.length)}`, chunk)).join('');
}

function linear(value) {
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function encoded(value) {
    return value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
}

// Convert the palette's sRGB colors to Display P3 for Ghostty's macOS image layer.
function imageColor(color) {
    const [r, g, b] = color.map(value => linear(value / 255));
    return [
        0.82246 * r + 0.17754 * g, 0.03319 * r + 0.96681 * g,
        0.01708 * r + 0.07240 * g + 0.91052 * b,
    ].map(value => Math.round(255 * encoded(value)));
}

function gradientImage(gradient, columns, rows) {
    const width = Math.min(columns * 2, 320);
    const height = Math.max(1, Math.min(160, Math.round(width * rows * 2 / columns)));
    const buffer = Buffer.alloc(width * height * 3);
    const stops = gradient.stops.map(color => imageColor(rgb(color)));
    const angle = gradient.angle * Math.PI / 180;
    const dx = Math.sin(angle) * columns;
    const dy = -Math.cos(angle) * rows * 2;
    const span = Math.abs(dx) + Math.abs(dy);

    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const t = 0.5 + (dx * ((x + 0.5) / width - 0.5) + dy * ((y + 0.5) / height - 0.5)) / span;
            const part = t < gradient.middle ? 0 : 1;
            const mix = part ? (t - gradient.middle) / (1 - gradient.middle) : t / gradient.middle;
            const start = stops[part];
            const end = stops[part + 1];
            for (let channel = 0; channel < 3; channel += 1) {
                buffer[(y * width + x) * 3 + channel] =
                    Math.round(start[channel] + (end[channel] - start[channel]) * mix);
            }
        }
    }
    return placeImage(buffer, { id: IMAGE_IDS[0], width, height, columns, rows, depth: -2, channels: 3 });
}

function capsuleImage(tiles, color, id) {
    const width = tiles.length * TILE_WIDTH;
    const height = TILE_HEIGHT;
    const buffer = Buffer.alloc(width * height * 4);
    const [r, g, b] = imageColor(rgb(color));

    for (let tile = 0; tile < tiles.length; tile += 1) {
        for (let y = 13; y < 22; y += 1) {
            const left = 1.2 + (21.5 - y) * 0.4;
            const right = left + 10.5;
            for (let x = Math.floor(left); x < right; x += 1) {
                const outer = Math.min(x + 1, right) - Math.max(x, left);
                const inner = tiles[tile] === '▱' && y > 13 && y < 21
                    ? Math.max(0, Math.min(x + 1, right - 1.5) - Math.max(x, left + 1.5)) : 0;
                const offset = (y * width + tile * TILE_WIDTH + x) * 4;
                buffer[offset] = r;
                buffer[offset + 1] = g;
                buffer[offset + 2] = b;
                buffer[offset + 3] = Math.round((outer - inner) * 255);
            }
        }
    }
    return placeImage(buffer, { id, width, height, columns: tiles.length, rows: 1, depth: -1, channels: 4 });
}

function blockImage(tiles, color, id) {
    const width = tiles.length * BLOCK_CELL_WIDTH;
    const buffer = Buffer.alloc(width * BLOCK_CELL_HEIGHT * 4);
    const [r, g, b] = imageColor(rgb(color));
    const dotPitch = BLOCK_CELL_WIDTH / 2;

    for (let y = 0; y < BLOCK_HEIGHT; y += 1) {
        const shadeRow = Math.floor(y / SHADE_ROW_HEIGHT);
        const dotStart = shadeRow % 2 === 0 ? 11 : 3;
        const isDotRow = y % SHADE_ROW_HEIGHT < SHADE_DOT_HEIGHT;
        for (let x = 0; x < width; x += 1) {
            const filled = tiles[Math.floor(x / BLOCK_CELL_WIDTH)] === '█';
            const dotX = x % dotPitch - dotStart;
            const dot = isDotRow && dotX >= 0 && dotX < SHADE_DOT_WIDTH;
            if (!filled && !dot) continue;
            const offset = ((y + BLOCK_TOP) * width + x) * 4;
            buffer[offset] = r;
            buffer[offset + 1] = g;
            buffer[offset + 2] = b;
            buffer[offset + 3] = 255;
        }
    }
    return placeImage(buffer, {
        id, width, height: BLOCK_CELL_HEIGHT, columns: tiles.length, rows: 1, depth: -1, channels: 4,
    });
}

export function clearGraphics() {
    return IMAGE_IDS.map(id => kitty(`a=d,d=I,i=${id},q=2`)).join('');
}

export function supportsGraphics(env = process.env, stdout = process.stdout) {
    return process.platform === 'darwin' && stdout.isTTY && !env.TMUX && env.TERM_PROGRAM === 'ghostty'
        && env.NO_COLOR === undefined && env.HJS_AGENT_HUD_GRAPHICS !== '0';
}

export function paint(lines, { theme, columns, rows, graphics = false, inlineImages = false, ansi = true }) {
    const rasters = [];
    let imageId = 1;
    const text = lines.map((line, y) => {
        let x = 0;
        return line.map(run => {
            const width = run.width ?? textWidth(run.text);
            const id = IMAGE_IDS[imageId];
            let output = visibleRun(run, ansi);
            if ((graphics && y < rows || inlineImages) && run.meter && id && x + width <= columns) {
                const renderMeter = run.meter === 'a' ? blockImage : capsuleImage;
                const raster = renderMeter(run.text, run.color, id);
                if (!inlineImages) rasters.push(`${ESC}[${y + 1};${x + 1}H` + raster);
                imageId += 1;
                output = (inlineImages ? raster : '') + ' '.repeat(width);
            }
            x += width;
            return output;
        }).join('');
    }).join('\n');

    if (!graphics) return text;

    const background = theme.gradient ? gradientImage(theme.gradient, columns, rows) : '';
    return clearGraphics() + background + rasters.join('') + ESC + '[H' + text;
}
