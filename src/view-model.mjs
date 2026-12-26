import { gitForSession, memoryForHost } from './host.mjs';

/**
 * The rendering contract. Missing measurements stay undefined, including
 * counters whose absence cannot be distinguished from an unsupported metric.
 * @typedef {{branch: string, counts: Record<string, number>}} GitStatus
 * @typedef {{used: number, total: number, percent: number}} Memory
 * @typedef {{used: number, reset?: Date}} Quota
 * @typedef {{input?: number, output?: number, cached?: number, total?: number}} Tokens
 * @typedef {{instructions?: number, mcp?: number, hooks?: number}} ProjectConfig
 * @typedef {{git?: GitStatus & {worktree?: string}, memory?: Memory, config?: ProjectConfig,
 *   title?: string}} Measurements
 * @typedef {object} AdapterSnapshot
 * @property {string} [host]
 * @property {boolean} [startup]
 * @property {string} [hostname]
 * @property {string} [id]
 * @property {string} [cwd]
 * @property {Array<{path: string}>} [treeHints]
 * @property {boolean} [gitEnabled]
 * @property {string} [model]
 * @property {string} [effort]
 * @property {string} [provider]
 * @property {string} [title]
 * @property {string} [turn]
 * @property {Date} [started]
 * @property {Date} [lastReply]
 * @property {string} [approval]
 * @property {string} [sandbox]
 * @property {string} [reviewer]
 * @property {string} [planLabel]
 * @property {number} [context]
 * @property {number} [used]
 * @property {number} [cost]
 * @property {number} [compactions]
 * @property {Map<number, Quota>} [windows]
 * @property {{input_tokens?: number, output_tokens?: number, cached_input_tokens?: number, total_tokens?: number}} [tokens]
 * @property {string[]} [activeTools]
 * @property {Array<[string,number]>} [completedTools]
 * @property {Array<{step: string, status: string}>} [steps]
 * @property {number} [tasks]
 * @property {number} [subagents]
 * @property {number} [queued]
 * @property {number} [artifacts]
 * @property {string} [mode]
 * @property {boolean} [confirmation]
 *
 * @typedef {object} HudViewModel
 * @property {{name?: string, model?: string, effort?: string, provider?: string}} agent
 * @property {{id?: string, title?: string, status?: string, startup?: boolean, startedAt?: Date, lastReplyAt?: Date,
 *   approval?: string, reviewer?: string, sandbox?: string, plan?: string}} session
 * @property {{cwd?: string, project?: string, hostname?: string, worktree?: string, git?: GitStatus}} workspace
 * @property {{context?: number, used?: number, quotas: Map<number, Quota>, tokens?: Tokens,
 *   cacheHit?: number, cost?: number, compactions?: number}} usage
 * @property {{memory?: Memory, config: ProjectConfig}} system
 * @property {{activeTools: string[], completedTools: Array<[string,number]>, tasks?: number,
 *   subagents?: number, queued?: number, artifacts?: number, confirmation?: boolean,
 *   mode?: string, progress?: {done: number, total: number, current?: string}}} activity
 */

const number = n => Number.isFinite(n) && n >= 0 ? n : undefined;
const percent = n => n <= 100 ? number(n) : undefined;
const date = d => d instanceof Date && Number.isFinite(+d) ? d : undefined;

function normalizeTokens(raw) {
    const input = number(raw?.input_tokens);
    const output = number(raw?.output_tokens);
    const cached = number(raw?.cached_input_tokens);
    const total = number(raw?.total_tokens) ?? (input !== undefined && output !== undefined ? input + output : undefined);
    if ([input, output, cached, total].some(n => n !== undefined)) return { input, output, cached, total };
}

/** Pure projection of a host adapter snapshot and optional local measurements.
 * @param {AdapterSnapshot} data
 * @param {Measurements} [measurements]
 * @returns {HudViewModel}
 */
export function toViewModel(data, { git, memory, config = {}, title } = {}) {
    const tokens = normalizeTokens(data.tokens);
    const cacheHit = tokens?.input > 0 && tokens.cached !== undefined
        ? Math.min(100, 100 * tokens.cached / tokens.input) : undefined;
    const quotas = new Map();
    for (const [minutes, window] of data.windows ?? []) {
        const used = percent(window?.used);
        if (used !== undefined) quotas.set(minutes, { used, reset: date(window.reset) });
    }
    const steps = data.steps ?? [];
    const progress = steps.length ? {
        done: steps.filter(step => step.status === 'completed').length,
        total: steps.length,
        current: steps.find(step => step.status === 'in_progress')?.step,
    } : undefined;
    const cwd = data.cwd;
    return {
        agent: { name: data.host, model: data.model, effort: data.effort, provider: data.provider },
        session: {
            id: data.id, title: title ?? data.title, status: data.turn, startup: data.startup,
            startedAt: date(data.started), lastReplyAt: date(data.lastReply),
            approval: data.approval, reviewer: data.reviewer, sandbox: data.sandbox, plan: data.planLabel,
        },
        workspace: {
            cwd, hostname: data.hostname, project: typeof cwd === 'string' ? cwd.replace(/\/+$/, '').split('/').pop() : undefined,
            worktree: git?.worktree, git: git?.branch ? { branch: git.branch, ...(git.notice ? {notice:git.notice} : {}), counts: { ...git.counts }, ...(git.panel ? {panel:git.panel} : {}) } : undefined,
        },
        usage: {
            context: percent(data.context), used: number(data.used), quotas, tokens, cacheHit,
            cost: number(data.cost), compactions: number(data.compactions),
        },
        system: { memory, config },
        activity: {
            activeTools: data.activeTools ?? [], completedTools: data.completedTools ?? [], progress,
            tasks: number(data.tasks), subagents: number(data.subagents), queued: number(data.queued),
            artifacts: number(data.artifacts), confirmation: data.confirmation, mode: data.mode,
        },
    };
}

// One cache per reader, never per process or per repository. The host decides
// when to ask for a frame. No timer or background service is needed here.
const ttl = { git: 3000, memory: 1500, title: 5000, config: 60_000 };

function cached(cache, name, now, probe) {
    const old = cache.get(name);
    if (old && (old.pending || now < old.until)) return old;
    const slot = { value: old?.value, until: now + ttl[name] };
    slot.pending = Promise.resolve().then(probe).catch(() => undefined).then(value => {
        slot.value = value;
        slot.pending = undefined;
        return value;
    });
    cache.set(name, slot);
    return slot;
}

/**
 * root is the trusted launch directory for stdin, socket and MCP adapters.
 * Their reported paths are hints only. A local rollout supplies its own cwd.
 * @returns {(data: AdapterSnapshot) => Promise<HudViewModel>}
 */
export function createHudReader({
    root, key, title, config, git = gitForSession, memory = memoryForHost,
    clock = () => performance.now(),
} = {}) {
    let scope, cache;
    return async data => {
        const cwd = root ?? data.cwd;
        const treeHints = root ? [{ path: data.cwd }] : data.treeHints;
        const query = { cwd, id: data.id, key, treeHints };
        const identity = JSON.stringify([data.host, data.id, cwd, data.cwd, treeHints, data.gitEnabled, data.startup]);
        if (identity !== scope) {
            scope = identity;
            cache = new Map();
        }
        const now = clock();
        const read = (name, probe) => {
            const slot = cached(cache, name, now, probe);
            return slot.pending ?? slot.value;
        };
        // Configuration discovery can take longer than an entire frame.
        // A late result only updates its original cache slot.
        const settings = config && cwd ? cached(cache, 'config', now, () => config(cwd, data)) : undefined;
        const [status, ram, label] = await Promise.all([
            cwd && data.gitEnabled !== false ? read('git', () => git(query)) : undefined,
            read('memory', memory),
            title && data.id ? read('title', () => title(data.id)) : undefined,
        ]);
        const { startup, ...counts } = settings?.value ?? {};
        const snapshot = data.startup ? { ...startup, ...data,
            model: data.model ?? startup?.model, effort: data.effort ?? startup?.effort,
            approval: data.approval ?? startup?.approval, sandbox: data.sandbox ?? startup?.sandbox,
            reviewer: data.reviewer ?? startup?.reviewer, provider: data.provider ?? startup?.provider,
            windows: data.windows?.size ? data.windows : startup?.windows,
            turn: data.turn === 'running' ? 'running · 配置预览' : '等待会话数据 · 配置预览',
        } : data;
        return toViewModel(snapshot, { git: status, memory: ram, title: label, config: counts });
    };
}
