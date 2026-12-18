import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';

const PLAN_NAMES = {
    free: 'Free', go: 'Go', plus: 'Plus', pro: 'Pro', prolite: 'prolite', promax: 'promax',
    business: 'Business', team: 'Business', enterprise: 'Enterprise', ent26: 'Enterprise',
    self_serve_business_usage_based: 'Business', self_serve_business_prolite: 'Business Premium',
    enterprise_cbp_usage_based: 'Enterprise', enterprise_cbp_automation: 'Enterprise (Automation)',
    edu: 'Edu', edu_plus: 'Edu Plus', edu_pro: 'Edu Pro',
};

const BUFFER_SIZE = 128 * 1024;
const MAX_RECORD = 4 * 1024 * 1024;
const MAX_PENDING_TOOLS = 256;
// Codex's context indicator reserves this portion of the model window.
const CONTEXT_RESERVE = 12_000;

export function jsonRecord(line) {
    try {
        return JSON.parse(line);
    } catch {
        return undefined;
    }
}

function date(value) {
    if (typeof value !== 'string') return undefined;
    const stamp = new Date(value);
    return Number.isFinite(stamp.getTime()) ? stamp : undefined;
}

function planSteps(value) {
    if (!Array.isArray(value)) return [];
    return value.filter(item => typeof item?.step === 'string'
        && ['pending', 'in_progress', 'completed'].includes(item.status));
}

function limitWindow(raw) {
    if (!Number.isFinite(raw?.used_percent) || !Number.isFinite(raw.window_minutes)) return undefined;
    const reset = Number.isFinite(raw.resets_at) ? new Date(raw.resets_at * 1000) : undefined;
    return {
        minutes: raw.window_minutes,
        used: Math.min(100, Math.max(0, raw.used_percent)),
        reset: Number.isFinite(reset?.getTime()) ? reset : undefined,
    };
}

export function isRootSession(meta) {
    if (meta?.type !== 'session_meta' || !meta.payload) return false;
    const { source } = meta.payload;
    return source !== 'subagent' && !(source && typeof source === 'object' && Object.hasOwn(source, 'subagent'));
}

class Session {
    constructor() {
        this.meta = {};
        this.context = {};
        this.limits = new Map();
        this.pendingTools = new Map();
        this.completedTools = new Map();
        this.steps = [];
        this.turn = 'idle';
        this.compactions = 0;
    }

    add(record) {
        const event = record?.payload;
        if (!event || typeof event !== 'object') return;
        const stamp = date(record.timestamp);
        switch (record.type) {
            case 'session_meta':
                if (!this.started) this.started = stamp;
                this.meta = event;
                break;
            case 'turn_context':
                if (event.cwd && event.cwd !== (this.context.cwd ?? this.meta.cwd)) this.treeHints = undefined;
                this.context = event;
                break;
            case 'compacted':
                this.compactions += 1;
                break;
            case 'event_msg':
                this.addEvent(event);
                break;
            case 'response_item':
                this.addResponse(event, stamp);
                break;
        }
    }

    addEvent(event) {
        switch (event.type) {
            case 'task_started':
            case 'turn_started':
                this.turn = 'running';
                this.turnId = event.turn_id;
                if (Number.isFinite(event.model_context_window)) this.contextWindow = event.model_context_window;
                break;
            case 'task_complete':
            case 'turn_complete':
            case 'turn_aborted':
                if (!this.turnId || !event.turn_id || this.turnId === event.turn_id) {
                    this.turn = event.type === 'turn_aborted' ? 'interrupted' : 'idle';
                    this.pendingTools.clear();
                }
                break;
            case 'exec_command_begin':
                this.rememberTree(event.cwd);
                break;
            case 'token_count':
                if (event.info && typeof event.info === 'object') this.tokenInfo = event.info;
                this.addLimits(event.rate_limits);
                break;
            case 'plan_update':
                this.steps = planSteps(event.plan ?? event.steps);
                break;
        }
    }

    addLimits(rate) {
        if (!rate || typeof rate !== 'object') return;
        const scope = /spark/i.test([rate.limit_id, rate.limit_name].filter(Boolean).join(' ')) ? 'spark' : 'default';
        const previous = this.limits.get(scope) ?? { windows: new Map() };
        const windows = [limitWindow(rate.primary), limitWindow(rate.secondary)].filter(Boolean);
        if (windows.length) previous.windows = new Map(windows.map(window => [window.minutes, window]));
        if (typeof rate.plan_type === 'string') previous.plan = rate.plan_type;
        this.limits.set(scope, previous);
    }

    // Keep only directory hints from this session. Git validates them before use.
    rememberTree(path) {
        if (typeof path !== 'string' || !path.startsWith('/') || /[\0\r\n]/.test(path)) return;
        if (path === (this.context.cwd ?? this.meta.cwd)) return;
        this.treeHints = [{ path }, ...(this.treeHints ?? []).filter(h => h.path !== path)].slice(0, 12);
    }

    addResponse(event, stamp) {
        if (event.type === 'message' && event.role === 'assistant' && stamp) this.lastReply = stamp;
        if (typeof event.call_id !== 'string') return;

        if (['function_call', 'custom_tool_call'].includes(event.type) && typeof event.name === 'string') {
            if (event.name === 'exec_command') {
                this.rememberTree(jsonRecord(event.arguments)?.workdir);
            }
            this.pendingTools.set(event.call_id, event.name);
            if (this.pendingTools.size > MAX_PENDING_TOOLS) this.pendingTools.delete(this.pendingTools.keys().next().value);
            if (event.name === 'update_plan') {
                const args = jsonRecord(event.arguments ?? event.input);
                if (Array.isArray(args?.plan)) this.steps = planSteps(args.plan);
            }
        }

        if (['function_call_output', 'custom_tool_call_output'].includes(event.type)) {
            const name = this.pendingTools.get(event.call_id);
            if (!name) return;
            this.pendingTools.delete(event.call_id);
            this.completedTools.set(name, (this.completedTools.get(name) ?? 0) + 1);
        }
    }

    summary() {
        const model = this.context.model;
        const scoped = /spark/i.test(model ?? '') ? this.limits.get('spark') : undefined;
        const baseline = this.limits.get('default');
        const limit = scoped?.windows.size ? scoped : baseline;
        const plan = limit?.plan ?? baseline?.plan;
        const total = this.tokenInfo?.total_token_usage;
        const used = this.tokenInfo?.last_token_usage?.total_tokens;
        const size = this.tokenInfo?.model_context_window ?? this.contextWindow;
        const context = Number.isFinite(used) && Number.isFinite(size) && size > 0
            ? Math.round(100 * Math.max(0, Math.min(1, size > CONTEXT_RESERVE
                ? (used - CONTEXT_RESERVE) / (size - CONTEXT_RESERVE)
                : used / size)))
            : undefined;
        return {
            id: this.meta.id,
            treeHints: this.treeHints,
            cwd: this.context.cwd ?? this.meta.cwd,
            model,
            effort: this.context.effort ?? this.context.reasoning_effort,
            approval: this.context.approval_policy,
            sandbox: this.context.sandbox_policy?.type ?? this.context.sandbox_policy,
            reviewer: this.context.approvals_reviewer,
            turn: this.turn,
            started: this.started,
            lastReply: this.lastReply,
            windows: limit?.windows ?? new Map(),
            host: 'Codex',
            plan,
            planLabel: plan ? 'ChatGPT ' + (Object.hasOwn(PLAN_NAMES, plan) ? PLAN_NAMES[plan] : plan) : undefined,
            context,
            cacheHit: Number.isFinite(total?.input_tokens) && total.input_tokens > 0
                ? 100 * Math.max(0, Math.min(1, (total.cached_input_tokens ?? 0) / total.input_tokens)) : undefined,
            tokens: total,
            activeTools: [...this.pendingTools.values()].slice(-2),
            completedTools: [...this.completedTools].sort((a, b) => b[1] - a[1]).slice(0, 4),
            steps: this.steps,
            compactions: this.compactions,
        };
    }
}

export class RolloutReader {
    #buffer = Buffer.alloc(BUFFER_SIZE);
    #identity;
    #state;
    #offset;
    #decoder;
    #pending;
    #dropping;

    constructor(file) {
        this.file = file;
    }

    #reset(identity) {
        this.#identity = identity;
        this.#state = new Session();
        this.#offset = 0;
        this.#decoder = new StringDecoder('utf8');
        this.#pending = '';
        this.#dropping = false;
    }

    #consume(text) {
        const lines = text.split('\n');
        const last = lines.pop();
        for (const line of lines) {
            if (!this.#dropping && this.#pending.length + line.length <= MAX_RECORD) {
                this.#state.add(jsonRecord(this.#pending + line));
            }
            this.#pending = '';
            this.#dropping = false;
        }
        if (!this.#dropping) {
            if (this.#pending.length + last.length <= MAX_RECORD) {
                this.#pending += last;
            } else {
                this.#pending = '';
                this.#dropping = true;
            }
        }
    }

    read() {
        const fd = openSync(this.file, 'r');
        try {
            const stats = fstatSync(fd);
            if (!stats.isFile()) throw new Error('会话日志必须是普通文件');
            const identity = `${stats.dev}:${stats.ino}`;
            if (identity !== this.#identity || stats.size < this.#offset) this.#reset(identity);
            // Read the finite snapshot seen at the start. A writer may append during this pass.
            while (this.#offset < stats.size) {
                const count = readSync(fd, this.#buffer, 0,
                    Math.min(this.#buffer.length, stats.size - this.#offset), this.#offset);
                if (count === 0) break;
                this.#offset += count;
                this.#consume(this.#decoder.write(this.#buffer.subarray(0, count)));
            }
            return this.#state.summary();
        } finally {
            closeSync(fd);
        }
    }
}
