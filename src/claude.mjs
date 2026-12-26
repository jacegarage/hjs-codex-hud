import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, basename, sep } from 'node:path';
import { safeText } from './terminal.mjs';

const label = value => typeof value === 'string' ? safeText(value).trim() : '';
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : undefined;

export function claudeData(input, now = Date.now()) {
    const c = input.context_window ?? {};
    const usage = c.current_usage;
    const windows = new Map();
    for (const [name, minutes] of [['five_hour',300], ['seven_day',10080]]) {
        const item = input.rate_limits?.[name];
        if (!Number.isFinite(item?.used_percentage)) continue;
        const reset = Number.isFinite(item.resets_at) ? new Date(item.resets_at * 1000) : undefined;
        if (!reset || +reset > now) windows.set(minutes, {used:item.used_percentage, reset});
    }
    const parts = [usage?.input_tokens, usage?.cache_creation_input_tokens, usage?.cache_read_input_tokens];
    const used = parts.every(n => count(n) !== undefined) ? parts.reduce((a,b)=>a+b) : undefined;
    const duration = count(input.cost?.total_duration_ms);
    return {
        host:'Claude Code', id:label(input.session_id), title:label(input.session_name),
        cwd:input.workspace?.current_dir || input.cwd, model:label(input.model?.display_name) || label(input.model?.id),
        effort:label(input.effort?.level), mode:label(input.output_style?.name),
        started:duration === undefined ? undefined : new Date(now-duration),
        cost:input.cost?.total_cost_usd, windows, used,
        context:c.used_percentage ?? (used !== undefined && c.context_window_size > 0 ? 100*used/c.context_window_size : undefined),
        tokens:{input_tokens:c.total_input_tokens, output_tokens:c.total_output_tokens},
    };
}

// Only inspect structured events from this session. Never print arguments, paths or message bodies.
export function activityFromTail(text) {
    const active = new Map(), done = new Map();
    let title, steps, lastReply;
    for (const line of text.split('\n')) {
        let event;
        try { event = JSON.parse(line); } catch { continue; }
        if (event?.isSidechain || !event) continue;
        if (event.type === 'custom-title') title = label(event.customTitle);
        if (event.type === 'assistant' && event.timestamp) lastReply = new Date(event.timestamp);
        const blocks = event.message?.content;
        if (!Array.isArray(blocks)) continue;
        for (const block of blocks) {
            if (block?.type === 'tool_use' && block.id) {
                const name = label(block.name).slice(0,48);
                if (!name) continue;
                active.set(block.id,name);
                if (name === 'TodoWrite' && Array.isArray(block.input?.todos))
                    steps = block.input.todos.map(item=>({status:item?.status}));
            } else if (block?.type === 'tool_result' && active.has(block.tool_use_id)) {
                const name = active.get(block.tool_use_id);
                active.delete(block.tool_use_id);
                if (!block.is_error) done.set(name,(done.get(name) ?? 0)+1);
            }
        }
    }
    const running = [...active.values()];
    return { title, lastReply, steps, subagents:running.filter(x=>['Agent','Task'].includes(x)).length,
        activeTools:running.slice(-4), completedTools:[...done].slice(-5) };
}

export async function sessionActivity(input, folder = process.env.CLAUDE_CONFIG_DIR || join(homedir(),'.claude')) {
    const path = input.transcript_path;
    if (!path || !input.session_id || basename(path) !== input.session_id+'.jsonl') return {};
    const root = await realpath(join(folder,'projects'));
    const file = await realpath(path);
    if (!file.startsWith(root+sep) || basename(file) !== basename(path)) return {};
    const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
        const stat = await handle.stat();
        if (!stat.isFile()) return {};
        const buffer = Buffer.alloc(Math.min(stat.size,512*1024));
        const {bytesRead} = await handle.read(buffer,0,buffer.length,stat.size-buffer.length);
        return activityFromTail(buffer.toString('utf8',0,bytesRead));
    } finally { await handle.close(); }
}

// Opt-in companion. Only run the user's installed Claude HUD launcher, never a command from stdin.
export async function claudeExtras(input, columns, folder = process.env.CLAUDE_CONFIG_DIR || join(homedir(),'.claude')) {
    const { execFile } = await import('node:child_process');
    const { stripVTControlCharacters } = await import('node:util');
    const entry = join(folder,'plugins','claude-hud','statusline.mjs');
    const env = {...process.env, COLUMNS:String(columns+4), CLAUDE_HUD_ALLOW_EXTRA_CMD:'0'};
    return new Promise(resolve=>{
        const child = execFile(process.execPath,[entry],{env,timeout:2500,maxBuffer:128*1024},(error,out)=>{
            if (error || !out.trim() || /\[claude-hud\].*(Error|failed)/i.test(out)) return resolve(null);
            const lines = out.split('\n').map(line=>{
                const text = safeText(stripVTControlCharacters(line)).trimEnd();
                // Preserve pace/warning emphasis without passing terminal escapes through.
                return /\x1b\[(?:1;)?(?:31|33|91|93)m/.test(line) ? '⚠ '+text : text;
            })
                .filter(line=>line.trim() && !/^[─━ -]+$/.test(line));
            resolve(lines.length ? lines : null);
        });
        child.stdin.on('error',()=>{});
        child.stdin.end(JSON.stringify({...input,session_name:undefined}));
    });
}

// The companion supplies display strings. Keep unfamiliar/localized fields visible.
export function claudeGroups(lines = [], current, totals) {
    const groups = {identity:[], quota:[], cost:[], cache:[], hit:[], time:[], environment:[], activity:[]};
    for (const raw of lines) {
        const line = label(raw).replace(/\s+[|│]\s+/gu,' │ ');
        if (!line) continue;
        if (/^(词元|Tokens?)\s+[\d.,]/i.test(line) && Number.isFinite(totals?.total) &&
            Number.isFinite(current?.cache_creation_input_tokens) && Number.isFinite(current?.cache_read_input_tokens)) continue;
        const key = /^(CC v|Claude Code v)/i.test(line) ? 'identity'
            : /^(费用|Cost|今日|Today)|[$¥]\d/.test(line) ? 'cost'
            : /^(缓存命中|Cache hit)/i.test(line) ? 'hit'
            : /^(缓存|Prompt cache|Cache )/i.test(line) ? 'cache'
            : /^(开始|上次回复|Started|Last response)/i.test(line) ? 'time'
            : /CLAUDE\.md|钩子|hooks|style:/.test(line) ? 'environment'
            : /[█░]|^(用量|本周|Usage|Weekly)/i.test(line) ? 'quota' : 'activity';
        groups[key].push(line);
    }
    groups.read = count(current?.cache_read_input_tokens);
    groups.write = count(current?.cache_creation_input_tokens);
    groups.fresh = count(current?.input_tokens);
    return groups;
}
