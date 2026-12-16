// Antigravity CLI statusLine schema: https://antigravity.google/docs/cli/statusline/
import { safeText } from './terminal.mjs';

const states = new Map([
    ['idle', '待命'], ['working', '执行中'], ['thinking', '思考中'], ['tool_use', '使用工具'],
    ['reviewing', '审阅中'], ['authenticating', '认证中'], ['initializing', '初始化'], ['error', '出错'],
]);
const modes = new Map([['plan', '规划'], ['auto', '自动'], ['accept-edits', '接受编辑']]);
const text = v => typeof v === 'string' ? safeText(v).trim().slice(0, 512) : '';
const valid = (v, max = Number.MAX_SAFE_INTEGER) => Number.isFinite(v) && v >= 0 && v <= max;
const count = v => Number.isSafeInteger(v) && v > 0;

function readLimits(quota, now) {
    const windows = new Map();
    for (const [key, minutes] of [['gemini-5h', 300], ['gemini-weekly', 10080]]) {
        const q = quota?.[key];
        // An absolute amount has no denominator. Never interpret it as a fraction.
        if (!q || q.disabled || !valid(q.remaining_fraction, 1)) continue;
        const abs = typeof q.reset_time === 'string' ? Date.parse(q.reset_time) : NaN;
        const reset = Number.isFinite(abs) ? new Date(abs) :
            valid(q.reset_in_seconds, 366 * 86400) ? new Date(+now + q.reset_in_seconds * 1000) : undefined;
        if (reset && reset <= now) continue;
        windows.set(minutes, { used: 100 * (1 - q.remaining_fraction), reset });
    }
    return windows;
}

function readTokens(ctx) {
    const input = ctx.total_input_tokens, output = ctx.total_output_tokens;
    // Cumulative conversation counts must not be mixed with single-turn cache counters.
    if (valid(input) && valid(output)) return { input_tokens: input, output_tokens: output };
}

export function antigravitySession(payload, now = new Date()) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('无效的状态栏对象');
    const ctx = payload.context_window ?? {};
    const model = text(payload.model?.display_name) || text(payload.model?.id);
    const effort = text(payload.model?.effort);
    const activity = [];
    if (payload.tool_confirmation_pending) activity.push('待确认');
    const state = text(payload.agent_state);
    activity.push(states.get(state) ?? state, modes.get(payload.cycle_mode) ?? text(payload.cycle_mode));
    if (count(payload.task_count)) activity.push('后台 ' + payload.task_count);
    if (Array.isArray(payload.subagents)) {
        const n = payload.subagents.filter(item => item?.status === 'running').length;
        if (n) activity.push('子代理 ' + n);
    }
    if (count(payload.pending_input_count)) activity.push('排队 ' + payload.pending_input_count);
    if (count(payload.artifact_count)) activity.push('产物 ' + payload.artifact_count);
    if (valid(payload.cost?.total_usd)) activity.push('估算 $' + payload.cost.total_usd.toFixed(2));
    return {
        host: 'Antigravity', model,
        effort: model.toLowerCase().includes(effort.toLowerCase()) ? '' : effort,
        cwd: text(payload.workspace?.current_dir) || text(payload.cwd),
        title: text(payload.conversation_title),
        planLabel: text(payload.plan_tier),
        turn: activity.filter(Boolean).join(' · '),
        sandbox: typeof payload.sandbox?.enabled === 'boolean' ? (payload.sandbox.enabled ? '开' : '关') : '',
        context: valid(ctx.used_percentage, 100) ? ctx.used_percentage :
            valid(ctx.remaining_percentage, 100) ? 100 - ctx.remaining_percentage : undefined,
        windows: readLimits(payload.quota, now),
        tokens: readTokens(ctx),
    };
}

export async function readStatus(stream) {
    const chunks = [];
    let size = 0;
    for await (const chunk of stream) {
        const bytes = Buffer.from(chunk);
        size += bytes.length;
        if (size > 1024 * 1024) throw new Error('状态栏输入过大');
        chunks.push(bytes);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

// Sample follows the statusLine protocol. The CLI adapter handles previews and live input alike.
export function demoAntigravity() {
    return {
        model: { display_name: 'Gemini', effort: 'high' },
        conversation_title: '核对新版本的发布清单',
        cwd: '/example/atlas', plan_tier: 'Pro', cycle_mode: 'plan',
        context_window: { used_percentage: 31, total_input_tokens: 12800, total_output_tokens: 3400 },
        agent_state: 'tool_use', sandbox: { enabled: true }, task_count: 2,
        subagents: [{ status: 'running' }], artifact_count: 3,
        quota: {
            'gemini-5h': { remaining_fraction: 0.75, reset_in_seconds: 5400 },
            'gemini-weekly': { remaining_fraction: 0.90, reset_in_seconds: 172800 },
        },
    };
}
