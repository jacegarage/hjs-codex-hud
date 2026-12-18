import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configureStatus } from '../src/status-config.mjs';
import { footerArgs, footerData, footerTree, respond } from '../src/codex-footer.mjs';
import { toViewModel } from '../src/view-model.mjs';
import { renderHud } from '../src/render.mjs';
import { demoSession } from '../src/demo.mjs';
import { E4B, loadTheme, paneEnvironment, saveTheme, themePreset } from '../src/theme.mjs';
import { antigravitySession, demoAntigravity } from '../src/antigravity.mjs';

async function temp(t) {
    const home = await mkdtemp(join(tmpdir(), 'hjs hud-'));
    t.after(() => rm(home, { recursive: true, force: true }));
    return home;
}

test('identical layout and colors, same four raster payloads without cursor moves in agy', () => {
    const { now, data: example } = demoSession();
    const data = toViewModel(antigravitySession(demoAntigravity(), now), { memory: example.system.memory });
    for (const barStyle of ['a', 'b']) {
        const options = { theme: { ...E4B, barStyle }, columns: 120, rows: 12, now, ansi: true };
        const inline = { ...options, embedded: true };
        assert.equal(renderHud(data, inline), renderHud(data, options));
        const raw = renderHud(data, { ...inline, inlineImages: true });
        const pane = renderHud(data, { ...options, graphics: true });
        const images = str => str.match(/\x1b_Ga=T,t=d,f=32[^\x1b]+/g);
        assert.equal(images(raw).length, 4);
        assert.deepEqual(images(raw), images(pane));
        assert.doesNotMatch(raw, /\x1b\[[0-9;]*[HJ]|\x1b_Ga=d/);
        assert.doesNotMatch(renderHud(data, { ...inline, inlineImages: true, ansi: false }), /\x1b/);
    }
});

test('Codex status provider maps a single thread, limits lines and never echoes the snapshot', async () => {
    const { tools: [tool] } = await respond('tools/list');
    const uri = tool._meta['openai/ui'].entrypoints[0].resourceUri;
    const payload = { thread: { id: 'secret-id', model: { display_name: 'model A', provider: 'test-provider', service_tier_display_name: 'fast' },
        usage: { context: { used_percentage: 45, used_tokens: 203 }, cost: { total_cost_usd: 0.23 } }, agent: { state: 'ready' } },
        account: { rate_limits: [{ limit_id: 'codex', primary_limit: { used_percent: 27, window_minutes: 300 } }] } };
    const tree = footerTree(toViewModel(footerData(payload)), { ...E4B, barStyle: 'a' });
    assert.equal(tree.children.length, 3);
    const text = JSON.stringify(tree);
    for (const key of ['model A', 'ready', '45%', '27%', '⢕', 'fast', 'test-provider', '203 tokens', '$0.23']) assert.ok(text.includes(key));
    assert.ok(!text.includes('secret-id'));
    const lookup = async () => (await respond('resources/read', {
        uri, _meta: { 'com.openai/codex-statusline-state': payload },
    })).contents[0].text;
    assert.match(await lookup(), /model A/);
    payload.thread = { model: { display_name: 'model B' } };
    assert.doesNotMatch(await lookup(), /model A|45%|secret-id/);
    await assert.rejects(respond('resources/read', { uri: 'file:///not-allowed' }));
    assert.ok(footerArgs('/tmp/path with spaces').includes('tui_extensions_statusline'));
});

test('installer is explicit and idempotent and refuses modified status lines or malformed JSON', async t => {
    const home = await temp(t);
    const entry = join(home, "a'b", 'aghud.mjs');
    const file = join(home, '.gemini/antigravity-cli/settings.json');
    const read = async () => JSON.parse(await readFile(file, 'utf8'));
    const change = action => configureStatus(action, entry, home);
    await change('install');
    const settings = { ...await read(), model: 'untouched' };
    await writeFile(file, JSON.stringify(settings));
    await change('install');
    assert.deepEqual(await read(), settings);
    await change('uninstall');
    assert.deepEqual(await read(), { model: 'untouched' });
    for (const content of ['{"statusLine":{"command":"mine"}}', '{"invalid":']) {
        await writeFile(file, content);
        await assert.rejects(change('install'));
        await assert.rejects(change('uninstall'));
        assert.equal(await readFile(file, 'utf8'), content);
    }
});

test('pane theme defaults to shared theme and can be set independently', async t => {
    const env = { XDG_CONFIG_HOME: await temp(t) };
    await saveTheme(themePreset('A3a'), env);
    assert.deepEqual(loadTheme(env), loadTheme(paneEnvironment(env)));
    await saveTheme(themePreset('B4b'), paneEnvironment(env, true));
    assert.equal(loadTheme(env).barStyle, 'a');
    assert.equal(loadTheme(paneEnvironment(env)).barStyle, 'b');
});
