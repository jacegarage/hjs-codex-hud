import assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { toViewModel } from '../src/view-model.mjs';
import { demoSession } from '../src/demo.mjs';
import { buildRows } from '../src/layout.mjs';
import { RolloutReader } from '../src/rollout.mjs';
import { rootRolloutFromOpenFiles, titleForSession, verifySessionFile } from '../src/system.mjs';
import { chooseSession, newControlDirectory } from '../src/session-store.mjs';
import { paint, textWidth } from '../src/terminal.mjs';
import { E4B, loadTheme, saveTheme, themeCatalog, themePreset } from '../src/theme.mjs';

const at = '2026-01-07T12:01:00Z';
const entry = (type, payload) => JSON.stringify({ type, timestamp: at, payload }) + '\n';
const event = (type, fields) => entry('event_msg', { type, ...fields });
const response = (type, fields) => entry('response_item', { type, ...fields });

async function temp(t) {
    const directory = await mkdtemp(join(tmpdir(), 'hjs-codex-test-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    return realpath(directory);
}

test('absolute times share the Beijing year, seconds and offset at midnight', () => {
    const { data, now } = demoSession();
    data.session.startedAt = new Date('2025-12-31T16:00:01Z');
    data.usage.quotas.get(10080).reset = new Date('2025-12-31T15:59:59Z');
    const lines = buildRows(data, { columns: 180, theme: E4B, now });
    const text = paint(lines, { theme: E4B, ansi: false });
    assert.ok(text.includes('开始 2026-01-01 00:00:01 CST (UTC+8)'));
    assert.ok(text.includes('重置 2025-12-31 23:59:59 CST (UTC+8)'));
});

test('renders a clean first-run preview with the reference grouping', () => {
    const { data, now } = demoSession();
    const lines = buildRows(data, { columns: 118, theme: E4B, now });
    assert.equal(lines.length, 9);
    const display = paint(lines, { theme: E4B, ansi: false });
    assert.match(display, /上下文 ▰{3}▱{7} 32% │ 周额度 ▰{4}▱{6} 41%/);
    assert.match(display, /\n内存 ▰{3}▱{3} 54% \(17 GB\/32 GB\)\n/);
    assert.match(display, /Token 38\.6k │ 输入 31\.0k │ 缓存 27\.0k │ 输出 7\.6k/);
    assert.doesNotMatch(display, /\x1b/);
});

test('wraps CJK and emoji titles without truncating or moving them below status', () => {
    const { data, now } = demoSession();
    data.session.title = '这是一个必须全部显示的标题👩‍💻'.repeat(7);
    for (const columns of [48, 64, 80, 120, 190]) {
        const layout = buildRows(data, { columns, theme: E4B, now });
        const lines = paint(layout, { theme: E4B, ansi: false }).split('\n');
        assert.ok(lines.every(line => textWidth(line) <= columns));
        const statusIndex = lines.findIndex(line => line.startsWith('idle'));
        assert.ok(lines.slice(0, statusIndex).join('').includes(data.session.title));
        assert.ok(lines.some(line => line.includes('41%')));
    }
});

test('terminal text cannot inject ANSI or start an extra output row', () => {
    const { data, now } = demoSession();
    data.session.title = '安全\x1b[2J\n标题';
    data.activity.completedTools = [['action\x1b_Gbad', 4]];
    const output = paint(buildRows(data, { columns: 118, theme: E4B, now }), { theme: E4B, ansi: false });
    assert.doesNotMatch(output, /\x1b/);
    assert.match(output, /安全 \[2J 标题/);
});

test('Kitty output has a background and three transparent capsule overlays', () => {
    const { data, now } = demoSession();
    const lines = buildRows(data, { columns: 120, theme: E4B, now });
    const result = paint(lines, { theme: E4B, columns: 120, rows: 12, graphics: true });
    const placements = [...result.matchAll(/\x1b_Ga=T,([^;]+);([^\x1b]+)\x1b\\/g)];
    assert.equal(placements.length, 4);
    assert.match(placements[0][1], /c=120,r=12,i=825401,z=-2/);
    assert.match(placements[1][1], /c=10,r=1,i=825402,z=-1/);
    assert.match(placements[3][1], /c=6,r=1,i=825404,z=-1/);
    const pixels = inflateSync(Buffer.from(placements[1][2], 'base64'));
    assert.equal(pixels.length, 10 * 16 * 32 * 4);
    function alpha(tile, x, y) {
        return pixels[(y * 160 + tile * 16 + x) * 4 + 3];
    }
    assert.equal(alpha(0, 8, 17), 255);
    assert.equal(alpha(4, 8, 17), 0);
    assert.equal(alpha(0, 15, 17), 0);
    assert.doesNotMatch(result, /▰|▱/);
    assert.match(result, /32%/);
});

test('B4a centers a taller block with the gallery dots for every meter', () => {
    const theme = themePreset('B4a');
    const { data, now } = demoSession();
    const lines = buildRows(data, { columns: 120, theme, now });
    const result = paint(lines, { theme, columns: 120, rows: 12, graphics: true });
    const placements = [...result.matchAll(/\x1b_Ga=T,([^;]+);([^\x1b]+)\x1b\\/g)];
    assert.equal(placements.length, 4);
    assert.match(placements[0][1], /f=24,.*i=825401,z=-2/);
    assert.match(placements[1][1], /f=32,.*c=10,r=1,i=825402,z=-1/);
    for (const [index, cells, filled] of [[1, 10, 3], [2, 10, 4], [3, 6, 3]]) {
        const width = cells * 32;
        const pixels = inflateSync(Buffer.from(placements[index][2], 'base64'));
        assert.equal(pixels.length, width * 64 * 4);
        const alpha = (cell, x, y) => pixels[(y * width + cell * 32 + x) * 4 + 3];
        const spans = (cell, x, limit) => Array.from({ length: limit }, (_, y) => alpha(cell, x, y))
            .flatMap((value, y, values) => value === 255 && values[y - 1] !== 255 ? [y] : []);
        assert.deepEqual(spans(filled - 1, 31, 64), [8]);
        assert.equal(alpha(filled - 1, 31, 55), 255);
        assert.equal(alpha(filled - 1, 31, 56), 0);
        assert.deepEqual(spans(filled, 11, 64), [8, 24, 40]);
        assert.deepEqual(spans(filled, 3, 64), [16, 32, 48]);
        assert.deepEqual(spans(filled, 27, 64), [8, 24, 40]);
        assert.deepEqual(spans(filled, 19, 64), [16, 32, 48]);
        assert.deepEqual(spans(filled, 8, 64), []);
    }
    assert.doesNotMatch(result, /█|░/);
    assert.match(paint(lines, { theme, ansi: false }), /上下文 █{3}░{7} 32%/);
});

test('rollout reading handles interleaved quotas, half-written records and truncation', async t => {
    const directory = await temp(t);
    const file = join(directory, 'session.jsonl');
    const base = entry('session_meta', { id: 'example', cwd: '/example' })
        + entry('turn_context', { model: 'gpt-5.1', approval_policy: 'on-request' })
        + event('task_started', { turn_id: 'turn', model_context_window: 100000 })
        + event('token_count', { info: { last_token_usage: { total_tokens: 40_160 }, total_token_usage: { input_tokens: 100, cached_input_tokens: 80 } },
            rate_limits: { plan_type: 'plus', primary: { window_minutes: 300, used_percent: 12 }, secondary: { window_minutes: 10080, used_percent: 41 } } })
        + event('token_count', { rate_limits: { limit_id: 'spark', primary: { window_minutes: 10080, used_percent: 1 } } })
        + response('function_call', { name: 'read_file', call_id: 'call' });
    const callOutput = response('function_call_output', { call_id: 'call', output: '合成工具结果' });
    await writeFile(file, base + callOutput.slice(0, 30));
    const reader = new RolloutReader(file);
    const first = reader.read();
    assert.equal(first.context, 32);
    assert.equal(first.plan, 'plus');
    assert.equal(toViewModel(first).usage.cacheHit, 80);
    assert.equal(first.windows.get(10080).used, 41);
    assert.deepEqual(first.activeTools, ['read_file']);
    await appendFile(file, callOutput.slice(30) + event('turn_aborted', { turn_id: 'turn' }));
    const second = reader.read();
    assert.equal(second.turn, 'interrupted');
    assert.deepEqual(second.completedTools, [['read_file', 1]]);
    await writeFile(file, entry('session_meta', { id: 'next' }));
    assert.equal(reader.read().id, 'next');
    assert.deepEqual(reader.read().completedTools, []);
});

test('session binding ignores read-only, subagent and outside-home rollout files', async t => {
    const directory = await temp(t);
    const sessions = join(directory, 'sessions');
    await mkdir(sessions);
    const root = join(sessions, 'rollout-root.jsonl');
    const subagent = join(sessions, 'rollout-subagent.jsonl');
    const outside = join(directory, 'rollout-outside.jsonl');
    const link = join(sessions, 'rollout-link.jsonl');
    await writeFile(root, entry('session_meta', { id: 'home' }) + event('task_started', {}));
    await writeFile(subagent, entry('session_meta', { id: 'sub', source: { subagent: {} } }));
    await writeFile(outside, entry('session_meta', { id: 'outside' }));
    await symlink(outside, link);
    const fields = (access, path) => '\nf9\0a' + access + '\0n' + path + '\0';
    const input = 'p123\0' + fields('r', root) + fields('w', subagent) + fields('u', link);
    assert.equal(rootRolloutFromOpenFiles(input, directory), undefined);
    assert.equal(rootRolloutFromOpenFiles(input + fields('w', root), directory), root);
    assert.equal(rootRolloutFromOpenFiles(input + fields('w', root), directory, 'different'), undefined);
    assert.equal(verifySessionFile(root, directory, 'home'), root);
    assert.equal(verifySessionFile(root, directory, 'sub'), undefined);
    assert.equal(verifySessionFile(subagent, directory, 'sub'), undefined);
    assert.equal(verifySessionFile(link, directory, 'outside'), undefined);
    await writeFile(join(directory, 'session_index.jsonl'), '{"id":"home","thread_name":"标题"}\n{"malformed"\n');
    assert.equal(await titleForSession(directory, 'home'), '标题');
});

test('custom theme accepts a palette override and an explicit plain background', async t => {
    const directory = await temp(t);
    const themeFile = join(directory, 'theme.json');
    await writeFile(themeFile, JSON.stringify({ model: '#ff0000', gradient: null }));
    const theme = loadTheme({ HJS_AGENT_HUD_THEME: themeFile });
    assert.equal(theme.model, '#ff0000');
    assert.equal(theme.context, E4B.context);
    assert.equal(theme.gradient, null);
    await writeFile(themeFile, JSON.stringify({ model: 'red' }));
    assert.throws(() => loadTheme({ HJS_AGENT_HUD_THEME: themeFile }), /#RRGGBB/);
});

test('manual terminal mode locates a live same-directory managed session', async t => {
    const cwd = await temp(t);
    const directory = await newControlDirectory();
    t.after(() => rm(directory, { recursive: true, force: true }));
    const state = { pid: process.pid, owner: process.pid, home: cwd, cwd };
    await writeFile(join(directory, 'session.json'), JSON.stringify(state), { mode: 0o600 });
    const control = { ...state, file: join(directory, 'session.json') };
    assert.deepEqual(await chooseSession(undefined, cwd), control);
    assert.deepEqual(await chooseSession(process.pid, cwd), control);
});

test('theme commands share the gallery and reject changes before replacing the live theme', async t => {
    const directory = await temp(t);
    const path = join(directory, 'theme.json');
    const env = { HJS_AGENT_HUD_THEME: path };
    for (const id of Object.keys(themeCatalog())) {
        for (const mode of ['light', 'dark']) assert.equal(themePreset(id + 'e', mode).barStyle, 'e');
    }
    assert.equal(await saveTheme(themePreset('B2b', 'light'), env), path);
    assert.equal(loadTheme(env).gradient.stops[0], '#f7f3ea');
    await assert.rejects(saveTheme({ barStyle: 'invalid' }, env));
    assert.equal(loadTheme(env).barStyle, 'b');
});
