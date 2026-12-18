// Codex 0.177.3 status line provider: tools/list advertises a UI resource.
// resources/read supplies a fresh snapshot for the displayed thread on each call.
import { createInterface } from 'node:readline';
import { buildRows } from './layout.mjs';
import { loadTheme } from './theme.mjs';
import { gitForSession, memoryForHost } from './host.mjs';
import { version } from './cli.mjs';
import { meterText, safeText, textWidth } from './terminal.mjs';

const uri = 'ui://hjs-agent-hud/footer';
const tool = {
    name: 'hud', title: 'HJS Agent HUD', description: 'Display this thread’s usage and activity in the Codex footer.',
    inputSchema: { type: 'object', properties: {} },
    _meta: { 'openai/ui': { entrypoints: [{ type: 'statusline', resourceUri: uri }] } },
};
const resource = { uri, name: 'HJS Agent HUD', mimeType: 'application/json' };
const label = value => typeof value === 'string' ? safeText(value).slice(0, 160) : '';

export function footerData({ account, thread = {} }, now = new Date()) {
    const { model, usage, workspace, agent, approval, permissions } = thread;
    const windows = new Map();
    const limits = Array.isArray(account?.rate_limits) ? account.rate_limits : [];
    const limit = limits.find(item => item?.limit_id === 'codex') ?? (limits.length === 1 ? limits[0] : undefined);
    for (const item of [limit?.primary_limit, limit?.secondary_limit]) {
        if (![300, 10080].includes(item?.window_minutes) || !Number.isFinite(item.used_percent)) continue;
        const reset = Number.isFinite(item.resets_at) ? new Date(item.resets_at * 1000) : undefined;
        if (reset && (!Number.isFinite(+reset) || reset <= now)) continue;
        windows.set(item.window_minutes, { used: item.used_percent, reset });
    }
    const total = usage?.total;
    const input = total?.total_input_tokens, output = total?.output_tokens, cached = total?.cache_read_input_tokens;
    return {
        host: 'Codex', model: label(model?.display_name) || label(model?.id), effort: [label(model?.reasoning_level), label(model?.service_tier_display_name || model?.service_tier)].filter(Boolean).join(' '),
        provider: label(model?.provider), cost: usage?.cost?.total_cost_usd, used: usage?.context?.used_tokens,
        cwd: label(workspace?.cwd), title: label(thread.name), turn: label(agent?.state),
        approval: label(approval?.policy), sandbox: label(permissions?.display_name),
        context: usage?.context?.used_percentage, windows,
        tokens: Number.isFinite(input) && Number.isFinite(output)
            ? { input_tokens: input, output_tokens: output, cached_input_tokens: cached } : undefined,
        cacheHit: input > 0 && Number.isFinite(cached) ? 100 * cached / input : undefined,
    };
}

export function footerTree(data, theme, columns = 105) {
    // The CLI footer clips after three physical rows. Keep the model, activity
    // and usage ahead of auxiliary fields, filling spare space without wrapping.
    const rows = value => buildRows(value, { theme, columns });
    const headings = rows({ model: data.model, host: 'Codex', effort: data.effort, cwd: data.cwd, git: data.git });
    const header = headings.find(line => line.some(run => run.text.includes('git:('))) ?? headings[0];
    const [, state = []] = rows({ turn: data.turn, approval: data.approval, sandbox: data.sandbox });
    const [, ...meters] = rows({ context: data.context, windows: data.windows });
    const [, ...extra] = rows({ memory: data.memory, tokens: data.tokens });
    const field = text => [{ text, color: theme.label }];
    if (Number.isFinite(data.used)) extra.push(field('上下文 ' + data.used + ' tokens'));
    if (Number.isFinite(data.cost) && data.cost >= 0) extra.push(field('估算 $' + data.cost.toFixed(2)));
    if (data.provider) extra.push(field(data.provider));
    const usage = meters.shift() ?? [];
    const slots = [header, state, usage];
    const width = row => row.reduce((n, r) => n + textWidth(r.text), 0);
    for (const extraRow of [...meters, ...extra]) {
        for (const target of [state, usage, header]) {
            if (width(target) + (target.length ? 3 : 0) + width(extraRow) > columns) continue;
            if (target.length) target.push({ text: ' │ ', color: theme.label });
            target.push(...extraRow);
            break;
        }
    }
    const children = slots.filter(row => row.length).map(row => ({
        type: 'text', props: { preserveWhitespace: true, maxLines: 1 },
        children: row.map(run => ({
            type: 'text', props: { color: run.color, weight: run.bold ? 'bold' : 'normal', preserveWhitespace: true },
            children: [meterText(run)],
        })),
    }));
    return { type: 'col', props: { gap: 0 }, children };
}

export async function respond(method, params = {}) {
    switch (method) {
        case 'initialize': return {
            protocolVersion: '2025-06-18', serverInfo: { name: 'hjs_agent_hud', version },
            capabilities: { resources: {}, tools: {} },
        };
        case 'ping': return {};
        case 'tools/list': return { tools: [tool] };
        case 'tools/call':
            if (params.name !== tool.name) break;
            return { content: [{ type: 'text', text: 'HJS Agent HUD · ' + uri }] };
        case 'resources/list': return { resources: [resource] };
        case 'resources/templates/list': return { resourceTemplates: [] };
        case 'resources/read': {
            if (params.uri !== uri) break;
            const snapshot = params._meta?.['com.openai/codex-statusline-state'] ?? {};
            const data = footerData(snapshot);
            [data.memory, data.git] = await Promise.all([
                memoryForHost(), data.cwd ? gitForSession({
                    cwd: process.cwd(), id: snapshot.thread?.id, treeHints: [{ path: data.cwd }],
                }) : undefined,
            ]);
            const text = JSON.stringify(footerTree(data, loadTheme()));
            return { contents: [{ uri, mimeType: resource.mimeType, text }] };
        }
        default: throw Object.assign(new Error(), { code: -32601 });
    }
    throw Object.assign(new Error(), { code: -32602 });
}

export async function serve() {
    for await (const line of createInterface({ input: process.stdin })) {
        const reply = { jsonrpc: '2.0', id: null };
        try {
            const request = JSON.parse(line);
            if (!request || typeof request.method !== 'string') throw Object.assign(new Error(), { code: -32600 });
            if (!Object.hasOwn(request, 'id')) continue;
            reply.id = request.id;
            reply.result = await respond(request.method, request.params);
        } catch (error) {
            const code = error instanceof SyntaxError ? -32700 : Number.isInteger(error.code) ? error.code : -32603;
            reply.error = { code, message: 'HUD request failed' };
        }
        process.stdout.write(JSON.stringify(reply) + '\n');
    }
}

export function footerArgs(entry) {
    return ['--enable', 'tui_extensions_statusline',
        '-c', 'mcp_servers.hjs_agent_hud.command=' + JSON.stringify(process.execPath),
        '-c', 'mcp_servers.hjs_agent_hud.args=' + JSON.stringify([entry, '_footer']),
        '-c', 'tui.status_line_provider={server="hjs_agent_hud",tool="hud"}'];
}
