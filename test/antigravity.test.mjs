import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readStatus } from '../src/status-pane.mjs';
import { antigravitySession } from '../src/antigravity.mjs';
import { demoAntigravity } from '../src/antigravity.mjs';
import { toViewModel } from '../src/view-model.mjs';
import { renderHud } from '../src/render.mjs';
import { textWidth } from '../src/terminal.mjs';
import { E4B } from '../src/theme.mjs';

const now = new Date(2026, 0, 7, 12, 25);
const entry = fileURLToPath(new URL('../bin/aghud.mjs', import.meta.url));
function cli(args, input = '', extra = {}) {
    const env = { ...process.env, ...extra };
    delete env.HJS_AGENT_HUD_THEME;
    env.XDG_CONFIG_HOME = fileURLToPath(new URL('./fixtures/empty', import.meta.url));
    if (!Object.hasOwn(extra, 'NO_COLOR')) delete env.NO_COLOR;
    const r = spawnSync(process.execPath, [entry, ...args], { input, env, encoding: 'utf8', timeout: 5000 });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    return r.stdout;
}

test('converts remaining quota into usage, with explicit reset units', () => {
    const data = antigravitySession(demoAntigravity(), now);
    assert.equal(data.windows.get(300).used, 25);
    assert.equal(data.windows.get(300).reset - now, 5400000);
    assert.equal(Math.round(data.windows.get(10080).used), 10);
    assert.equal(data.context, 31);
    assert.equal(data.planLabel, 'Pro');
    assert.equal(data.subagents, 1);
    assert.match(renderHud(toViewModel(data), { columns: 100, theme: E4B, ansi: false }), /子代理 1/);
    assert.equal(data.tokens.input_tokens, 12800);
});

test('unknown, disabled, invalid or expired quota is absent, zero is real', () => {
    for (const q of [{ remaining_amount: 1 }, { remaining_fraction: -1 }, { remaining_fraction: 2 },
        { remaining_fraction: 0.1, reset_time: now.toISOString() }, { remaining_fraction: 1, disabled: true }]) {
        assert.equal(antigravitySession({ quota: { 'gemini-5h': q, other: { remaining_fraction: 1 } } }, now).windows.size, 0);
    }
    const data = antigravitySession({ quota: { 'gemini-weekly': { remaining_fraction: 0 } },
        context_window: { remaining_percentage: 100, total_input_tokens: 30, current_usage: { output_tokens: 2 } } });
    assert.equal(data.windows.get(10080).used, 100);
    assert.equal(data.context, 0);
    assert.equal(data.tokens, undefined);
});

test('embedded output respects width and does not own or clear the screen', () => {
    const input = { ...demoAntigravity(), conversation_title: '🧑‍💻检查'.repeat(50), model: { id: '模型'.repeat(80) } };
    const data = antigravitySession(input, now);
    const vm = toViewModel(data, { git: { branch: '任务'.repeat(120) } });
    for (const columns of [12, 32, 60, 80, 100, 140]) {
        const s = renderHud(vm, { columns, theme: E4B, now, embedded: true, graphics: true, ansi: false });
        assert.doesNotMatch(s, /\x1b|ChatGPT/);
        assert.ok(s.split('\n').every(line => textWidth(line) <= columns));
    }
});

test('command uses shared theme, optional color and four branch rows alongside the five session rows', () => {
    const colored = cli(['preview', '--columns', '120']);
    assert.match(colored, /\x1b\[/);
    const plain = cli(['preview', '--columns', '120', '--plain']);
    assert.equal(colored.replace(/\x1b\[[0-9;]*m/g, ''), plain);
    const rows = plain.trim().split('\n');
    assert.equal(rows.length, 9);
    assert.match(rows[1], /开发 .*M2 A1/);
    assert.match(rows[2], /集成 .*—/);
    assert.match(rows[3], /主线 .*chore\(theme\):/);
    assert.match(rows[4], /开发→集成 .*集成→主线 .*远端缓存/);
    assert.match(plain, /Token 16.2k/);
    assert.doesNotMatch(plain, /\x1b|ChatGPT/);
});

test('CLI input never echoes private fields, control sequences or fake counters', () => {
    const raw = JSON.stringify({ email: 'secret', transcript_path: 'secret', conversation_title: '\n\x1b[2J',
        sandbox: { enabled: false }, terminal_width: 44, tool_confirmation_pending: true, agent_state: 'idle' });
    const s = cli(['status'], raw, { NO_COLOR: '1' });
    assert.match(s, /待确认 · 待命 · 沙箱 关/);
    assert.doesNotMatch(s, /secret|\x1b|上下文|额度|Token|Codex/);
    assert.ok(s.split('\n').every(line => textWidth(line) <= 44));
});

test('malformed and oversized messages fail closed without dumping input', async () => {
    for (const raw of ['{"secret":', 'null', '[]']) assert.equal(cli(['status'], raw), '[Antigravity] HUD 暂不可用\n');
    await assert.rejects(readStatus(Readable.from([Buffer.alloc(1024 * 1024), 'x'])), /过大/);
});
