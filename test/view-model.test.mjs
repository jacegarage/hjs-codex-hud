import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { antigravitySession } from '../src/antigravity.mjs';
import { footerData, footerTree } from '../src/codex-footer.mjs';
import { createHudReader, toViewModel } from '../src/view-model.mjs';
import { buildRows } from '../src/layout.mjs';
import { renderHud } from '../src/render.mjs';
import { E4B } from '../src/theme.mjs';
import { accountQuota } from '../src/system.mjs';

const facts = { git: { branch: 'feature/ui', counts: { '!': 2 } },
    memory: { used: 2 ** 30, total: 2 ** 31, percent: 50 } };

test('equivalent snapshots from both adapters produce identical layouts and terminal frames', () => {
    const codex = footerData({ thread: {
        model: { display_name: 'Demo', reasoning_level: 'high' },
        workspace: { cwd: '/project' }, agent: { state: 'ready' },
        usage: { context: { used_percentage: 40 }, total: { total_input_tokens: 80, output_tokens: 20 } },
    }, account: { rate_limits: [{ limit_id: 'codex', primary_limit: { window_minutes: 300, used_percent: 25 } }] } });
    const agy = antigravitySession({ model: { display_name: 'Demo', effort: 'high' }, cwd: '/project',
        agent_state: 'ready', context_window: { remaining_percentage: 60, total_input_tokens: 80, total_output_tokens: 20 },
        quota: { 'gemini-5h': { remaining_fraction: 0.75 } } });
    const a = toViewModel(codex, facts);
    const b = toViewModel(agy, facts);
    assert.deepEqual(a.usage, b.usage);
    assert.deepEqual(a.workspace, b.workspace);
    for (const columns of [32, 80, 105, 160]) {
        const opts = { columns, theme: E4B, ansi: true };
        assert.deepEqual(buildRows(a, opts), buildRows(b, opts));
        assert.equal(renderHud(a, opts), renderHud(b, opts));
        assert.deepEqual(footerTree(a, E4B, columns), footerTree(b, E4B, columns));
    }
});

test('preserves real zeroes, hides unknown values and derives progress only once', () => {
    const vm = toViewModel({ context: 0, cost: -1, tokens: { input_tokens: 80, cached_input_tokens: 0 },
        steps: [{ status: 'completed' }, { status: 'in_progress', step: 'Check' }],
        windows: new Map([[300, { used: NaN }]]), secret: 'do not copy' });
    assert.equal(vm.usage.context, 0);
    assert.equal(vm.usage.cost, undefined);
    assert.equal(vm.usage.cacheHit, 0);
    assert.equal(vm.usage.tokens.total, undefined);
    assert.equal(vm.usage.quotas.size, 0);
    assert.equal(toViewModel({ tokens: { input_tokens: 1 } }).usage.cacheHit, undefined);
    assert.deepEqual(vm.activity.progress, { done: 1, total: 2, current: 'Check' });
    assert.doesNotMatch(JSON.stringify(vm), /do not copy/);
});

test('shares in-flight reads, refreshes by metric and invalidates on session or path change', async () => {
    let time = 0, gitCalls = 0, memoryCalls = 0;
    const read = createHudReader({
        root: '/launch', clock: () => time,
        git: query => {
            assert.equal(query.cwd, '/launch');
            return { ...facts.git, branch: query.id + '-' + ++gitCalls, worktree: query.treeHints[0].path };
        },
        memory: () => { memoryCalls++; return facts.memory; },
    });
    const data = { cwd: '/project', id: 'one' };
    const [first, second] = await Promise.all([read(data), read(data)]);
    assert.deepEqual(first, second);
    assert.equal(first.workspace.worktree, data.cwd);
    assert.equal(first.workspace.git.branch, 'one-1');
    time = 1600;
    assert.equal((await read({ ...data, context: 90 })).usage.context, 90);
    assert.deepEqual([gitCalls, memoryCalls], [1, 2]);
    time = 3100;
    assert.equal((await read(data)).workspace.git.branch, 'one-2');
    assert.equal((await read({ ...data, id: 'two' })).workspace.git.branch, 'two-3');
    assert.equal((await read({ ...data, cwd: '/other' })).workspace.git.branch, 'one-4');
    assert.equal((await read({ ...data, gitEnabled: false })).workspace.git, undefined);
    assert.equal(gitCalls, 4);
});

test('a failed probe cannot retain old Git state or suppress independent metrics', async () => {
    let time = 0;
    const read = createHudReader({ clock: () => time, memory: () => facts.memory,
        git: () => { if (time === 3000) throw Error('removed'); return facts.git; },
        title: async () => { throw Error('unavailable'); } });
    const data = { id: 'one', cwd: '/project', title: 'from adapter' };
    assert.equal((await read(data)).workspace.git.branch, facts.git.branch);
    time = 3000;
    const vm = await read(data);
    assert.equal(vm.workspace.git, undefined);
    assert.equal(vm.system.memory.percent, 50);
    assert.equal(vm.session.title, data.title);
    time = 6000;
    assert.deepEqual((await read(data)).workspace.git, facts.git);
});

test('Antigravity isolates conversations on a shared terminal without sending raw IDs', async () => {
    const first = antigravitySession({ conversation_id: 'conversation-a', cwd: '/project' });
    const second = antigravitySession({ conversation_id: 'conversation-b', cwd: '/project' });
    assert.doesNotMatch(JSON.stringify(first), /conversation-a/);
    let count = 0;
    const read = createHudReader({ root: '/project', key: 'terminal', clock: () => 1,
        git: () => ({ branch: 'task-' + ++count }), memory: () => undefined });
    assert.equal((await read(first)).workspace.git.branch, 'task-1');
    assert.equal((await read(second)).workspace.git.branch, 'task-2');
});

test('a slow configuration result stays with its own reader scope', async () => {
    const first = Promise.withResolvers();
    const read = createHudReader({ config: cwd => cwd === '/a' ? first.promise : { hooks: 2 },
        git: () => undefined, memory: () => undefined });
    assert.deepEqual((await read({ cwd: '/a' })).system.config, {});
    await read({ cwd: '/b' });
    first.resolve({ hooks: 1 });
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual((await read({ cwd: '/b' })).system.config, { hooks: 2 });
});

test('only the reader calls common probes and the view has no host imports', () => {
    for (const file of ['bin/cxhud', 'bin/aghud', 'src/watch', 'src/status-pane', 'src/agy-pane', 'src/claude-pane', 'bin/cchud', 'src/codex-footer',
        'src/layout', 'src/render', 'src/pane']) {
        const code = readFileSync(new URL('../' + file + '.mjs', import.meta.url), 'utf8');
        assert.doesNotMatch(code, /gitForSession|gitForProject|memoryForHost/);
        if (['src/layout', 'src/render'].includes(file)) {
            assert.doesNotMatch(code, /from ['"].*\/(host|rollout|antigravity|codex-footer)\.mjs/);
        }
    }
});

test('time since last reply survives projection and compact headers retain the Git line', () => {
    const now = new Date(100000);
    const vm = toViewModel({ model: 'model high', cwd: '/repo', lastReply: new Date(82000) }, facts);
    assert.match(renderHud(vm, { now, theme: E4B, columns: 100, ansi: false }), /上次回复 18s 前/);
    const lines = buildRows(vm, { now, theme: E4B, columns: 16, compact: true });
    assert.match(lines[0].map(run => run.text).join(''), /git:\(/);
    assert.ok(lines.length <= 3);
});


test('startup shows local measurements and configured model without borrowing session usage', async () => {
    const probe = Promise.withResolvers();
    const read = createHudReader({ config: (_cwd, data) => data.startup ? probe.promise : {},
        git: () => facts.git, memory: () => facts.memory });
    const data = { host: 'Codex', cwd: '/project', hostname: 'test-mac', startup: true };
    const options = { theme: E4B, columns: 120, ansi: false };
    const first = await read(data);
    assert.match(renderHud(first, options), /project git:\(feature\/ui !2\)/);
    assert.match(renderHud(first, options), /test-mac/);
    assert.match(renderHud(first, options), /上下文 —/);
    assert.match(renderHud(first, options), /Token —/);
    assert.match(renderHud(first, options), /额度 —/);
    probe.resolve({ hooks: 2, startup: { model: 'configured-model', effort: 'high',
        windows: new Map([[10080, { used: 12 }]]) } });
    await new Promise(resolve => setImmediate(resolve));
    const ready = await read(data);
    assert.match(renderHud(ready, options), /configured-model high/);
    assert.match(renderHud(ready, options), /周额度.*12%/);
    assert.deepEqual(ready.system.config, { hooks: 2 });
    const live = await read({ host: 'Codex', cwd: '/project', id: 'fresh', model: 'actual-model',
        turn: 'running', context: 0, tokens: { total_tokens: 0 } });
    assert.match(renderHud(live, options), /actual-model/);
    assert.doesNotMatch(renderHud(live, options), /configured-model|配置预览|12%|Token —/);
    assert.equal(live.usage.context, 0);
});

test('account quota uses the Codex bucket and excludes expired and malformed limits', () => {
    const now = 1_000_000;
    const result = { rateLimits: { primary: { windowDurationMins: 300, usedPercent: 99 } },
        rateLimitsByLimitId: { codex: {
            primary: { windowDurationMins: 300, usedPercent: 5, resetsAt: 900 },
            secondary: { windowDurationMins: 10080, usedPercent: 0, resetsAt: 1100 },
        } } };
    assert.deepEqual(accountQuota(result, now), new Map([[10080, { used: 0, reset: new Date(1_100_000) }]]));
    assert.equal(accountQuota({ rateLimits: { primary: { windowDurationMins: 300, usedPercent: 101 } } }, now).size, 0);
    assert.equal(accountQuota(undefined, now).size, 0);
});
