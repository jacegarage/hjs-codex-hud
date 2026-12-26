import { safeText, terminalCells, textWidth } from './terminal.mjs';
import { BAR_STYLES, branchPalette } from './theme.mjs';

function run(text, color, bold = false) {
    text = safeText(text);
    return { text, width: textWidth(text), color, bold };
}

function widthOf(runs) {
    return runs.reduce((sum, item) => sum + item.width, 0);
}

function wrapGroup(runs, columns) {
    if (widthOf(runs) <= columns) return [runs];

    const rows = [];
    let row = [];
    let width = 0;
    for (const item of runs) {
        if (item.meter && item.width <= columns) {
            if (row.length && width + item.width > columns) {
                rows.push(row);
                row = [];
                width = 0;
            }
            row.push(item);
            width += item.width;
            continue;
        }
        let part = '';
        let partWidth = 0;
        for (const [cell, cellWidth] of terminalCells(item.text)) {
            if (width + partWidth + cellWidth > columns) {
                if (part) row.push({ ...item, text: part, width: partWidth, meter: false });
                if (row.length) rows.push(row);
                row = [];
                part = '';
                partWidth = 0;
                width = 0;
            }
            if (!row.length && !part && cell === ' ') continue;
            part += cell;
            partWidth += cellWidth;
        }
        if (part) row.push({ ...item, text: part, width: partWidth, meter: false });
        width += partWidth;
    }
    if (row.length) rows.push(row);
    return rows;
}

function wrapRow(groups, columns, separator) {
    const rows = [];
    let row = [];
    let width = 0;
    for (const group of groups.filter(part => part.length)) {
        const chunks = wrapGroup(group, columns);
        for (const chunk of chunks) {
            const chunkWidth = widthOf(chunk);
            if (width && width + separator.width + chunkWidth > columns) {
                rows.push(row);
                width = 0;
                row = [];
            }
            if (width) {
                row.push(separator);
                width += separator.width;
            }
            row.push(...chunk);
            width += chunkWidth;
        }
    }
    if (row.length) rows.push(row);
    return rows;
}

function formatNumber(value) {
    if (!Number.isFinite(value)) return '';
    if (value >= 1_000_000) return (value / 1_000_000).toFixed(1) + 'M';
    if (value >= 1_000) return (value / 1_000).toFixed(1) + 'k';
    return String(value);
}

function formatBytes(value) {
    if (value >= 2 ** 30) return Math.round(value / 2 ** 30) + ' GB';
    return Math.round(value / 2 ** 20) + ' MB';
}

function elapsed(ms) {
    const seconds = Math.max(0, Math.floor(ms / 1000));
    if (seconds < 60) return seconds + 's';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return minutes + 'm';
    const hours = Math.floor(minutes / 60);
    return hours + 'h ' + minutes % 60 + 'm';
}

const beijing = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function dateTime(date) {
    return Number.isFinite(+date) ? beijing.format(date) + ' CST (UTC+8)' : '—';
}

function meter(value, width, color, style) {
    const filled = Math.round(Math.max(0, Math.min(100, value)) * width / 100);
    const [full, empty] = BAR_STYLES[style];
    return { ...run(full.repeat(filled) + empty.repeat(width - filled), color), meter: style === 'a' || style === 'b' ? style : false };
}

function statusPart(value, label, theme) {
    if (!safeText(value)) return [];
    return [run(label + value, theme.label)];
}

/**
 * @param {import('./view-model.mjs').HudViewModel} vm
 * @param {{columns: number, theme: object, now?: Date, compact?: boolean}} options
 */
export function buildRows(vm, { columns, theme, now = new Date(), compact = false }) {
    const { agent, session, workspace, usage, activity, system } = vm;
    const { memory, config } = system;
    const { git } = workspace;
    const barWidth = columns >= 100 ? 10 : columns >= 60 ? 6 : 4;
    const separator = run(' │ ', theme.label);
    const dot = run(' · ', theme.label);
    const field = (label, value, color = theme.gitBranch) => [run(label + ' ', theme.label), run(value, color)];
    const rows = [];

    function add(...groups) {
        rows.push(...wrapRow(groups, columns, separator));
    }

    const effort = agent.effort ? ' ' + safeText(agent.effort) : '';
    const name = (safeText(agent.model) || safeText(agent.name) || 'Agent') + effort;
    const model = [run('[' + name + ']', theme.model, true)];
    const project = safeText(workspace.project);
    const projectGit = project ? [run(project, theme.project)] : [];
    const observed = git?.panel;
    const inPanel = observed && [observed.development?.name,observed.stable?.name,
        observed.task?.reclaimed ? undefined : observed.task?.name].includes(git.branch);
    if (git?.branch && (!inPanel || (workspace.worktree && !observed?.task?.linked))) {
        const changes = ['U', '!', '+', '-', '?'].filter(key => git.counts?.[key]).map(key => key + git.counts[key]);
        projectGit.push(
            { ...run(project ? ' git:(' : 'git:(', theme.git), gitLabel: true },
            run([git.branch, ...changes].join(' '), theme.gitBranch),
            run(')', theme.git),
        );
    }
    if (workspace.worktree && !git?.panel?.task?.linked) {
        projectGit.push(run(' · 独立目录 (worktree)',theme.context,true));
    }
    if (git?.notice) projectGit.push(run(' · '+git.notice,theme.warning,true));
    const cc = activity.claude;
    const segments = (lines, color) => (lines ?? []).flatMap(line =>
        line.split(' │ ').map(part=>[run(part,part.startsWith('⚠') ? theme.warning : color)]));
    const heading = [model, projectGit,...segments(cc?.identity,theme.label)];
    if (session.startup && workspace.hostname) heading.push([run(workspace.hostname, theme.label)]);
    const title = compact ? '' : safeText(session.title).trim();
    if (title) {
        const titled = [...heading, [run(title, theme.project)]];
        const inline = wrapRow(titled, columns, separator);
        if (inline.length === 1) {
            rows.push(inline[0]);
        } else {
            add(...heading);
            add([run(title, theme.project)]);
        }
    } else {
        add(...heading);
    }

    if (git?.panel) rows.push(...branchRows(git.panel,columns,theme,now,compact));
    const headerEnd = rows.length;
    const details = [
        activity.confirmation && '待确认', session.status, activity.mode,
        activity.tasks && '后台 ' + activity.tasks,
        activity.subagents && '子代理 ' + activity.subagents,
        activity.queued && '排队 ' + activity.queued,
        activity.artifacts && '产物 ' + activity.artifacts,
        !compact && Number.isFinite(usage.cost) && '估算 $' + usage.cost.toFixed(2),
    ].filter(Boolean).join(' · ');
    const status = [
        statusPart(details, '', theme),
        statusPart(session.approval, '审批 ', theme),
        statusPart(session.sandbox, '沙箱 ', theme),
        statusPart(session.reviewer, '', theme),
    ].filter(part => part.length);
    const statusRuns = status.flatMap((part, index) => index ? [dot, ...part] : part);
    add(
        statusRuns,
        session.startedAt ? [run('⏱️ ', theme.label), run(elapsed(now - session.startedAt), theme.gitBranch)] : [],
        session.plan ? [run(session.plan, theme.project)] : [],
    );

    const stateEnd = rows.length;
    const usageColor = value => value >= 90 ? theme.critical : value >= 75 ? theme.usageWarning : theme.usage;
    function progress(label, percent, color, width, suffix = '') {
        if (!Number.isFinite(percent)) return [];
        return [run(label + ' ', color), meter(percent, width, color, theme.barStyle), run(' ' + Math.round(percent) + '%' + suffix, color)];
    }

    const contextColor = usage.context >= 85 ? theme.critical : usage.context >= 70 ? theme.warning : theme.context;
    const quotas = [[300, '5 小时额度'], [10080, '周额度']].map(([minutes, label]) => {
        const quota = usage.quotas?.get(minutes);
        if (!quota) return [];
        const reset = quota.reset ? '（重置 ' + dateTime(quota.reset) + '）' : '';
        return progress(label, quota.used, usageColor(quota.used), barWidth, reset);
    });
    add(session.startup && !Number.isFinite(usage.context) ? field('上下文', '—', theme.context)
        : progress('上下文', usage.context, contextColor, barWidth),
        ...quotas, session.startup && !usage.quotas.size ? field('额度', '—', theme.label) : []);

    const metersEnd = rows.length;
    if (!compact && Number.isFinite(usage.cacheHit)) add(field('缓存命中', usage.cacheHit.toFixed(1) + '%', theme.context));

    if (memory && Number.isFinite(memory.percent)) {
        const [percent, color] = [memory.percent, usageColor(memory.percent)];
        const ram = [run('内存 ', theme.label), meter(percent, Math.min(6, barWidth), color, theme.barStyle),
            run(' ' + percent + '% (' + formatBytes(memory.used) + '/' + formatBytes(memory.total) + ')', color)];
        // Keep a second quota timestamp without adding another row for memory.
        const last = rows.at(-1);
        if (!compact && metersEnd - stateEnd > (cc ? 0 : 1) && rows.length === metersEnd &&
            widthOf(last) + separator.width + widthOf(ram) <= columns) {
            last.push(separator, ...ram);
        } else {
            add(ram);
        }
    }

    if (cc) {
        for (const group of segments(cc.hit,theme.context)) {
            const last = rows.at(-1);
            if (rows.length>stateEnd && widthOf(last)+separator.width+widthOf(group)<=columns)
                last.push(separator,...group);
            else add(group);
        }
        const [filled,empty] = BAR_STYLES[theme.barStyle] ?? BAR_STYLES.e;
        add(...segments(cc.quota.map(text=>text.replaceAll('█',filled).replaceAll('░',empty)),theme.usage));
    }

    add(...[[config.instructions, 'AGENTS.md'], [config.mcp, 'MCP'], [config.hooks, '钩子']]
        .filter(([count]) => Number.isFinite(count) && count > 0)
        .map(([count, name]) => [run(count, theme.gitBranch), run(' ' + name, theme.label)]));

    add(
        ...activity.activeTools.map(name => [run('◐ ' + safeText(name), theme.label)]),
        ...activity.completedTools.map(([name, count]) => [run('✓ ' + safeText(name) + ' ×' + count, theme.label)]),
    );

    const progressInfo = activity.progress;
    if (progressInfo) {
        const { done, total, current } = progressInfo;
        add(field('待办', done + '/' + total + (current ? ' ' + safeText(current) : ''), theme.context));
    }

    add(
        session.startedAt ? field('开始', dateTime(session.startedAt)) : [],
        session.lastReplyAt ? field('上次回复', elapsed(now - session.lastReplyAt) + ' 前') : [],
    );

    const tokens = usage.tokens;
    if (tokens || cc?.read || cc?.write) {
        const entries = [
            ['Token', tokens?.total, theme.project],
            ['输入', tokens?.input, theme.gitBranch],
            ['缓存', tokens?.cached, theme.gitBranch],
            ['输出', tokens?.output, theme.gitBranch],
        ];
        const groups = entries.filter(([, value]) => Number.isFinite(value))
            .map(([label, value, color]) => field(label, formatNumber(value), color));
        if (cc && (cc.read || cc.write)) {
            const parts = [['新输入',cc.fresh],['缓存读',cc.read],['写',cc.write]]
                .filter(([,n])=>Number.isFinite(n)).map(([key,n])=>key+' '+formatNumber(n));
            groups.push([run('本轮',theme.label),run(parts.join(' · '),theme.context)]);
        }
        add(...groups,...segments(cc?.cache,theme.label));
    } else if (cc) {
        add(...segments(cc.cache,theme.label));
    }

    if (session.startup && !tokens) add(field('Token', '—', theme.label));

    if (usage.compactions > 0) add(field('压缩次数', String(usage.compactions)));
    if (cc) {
        add(...segments(cc.cost,theme.gitBranch),...segments(cc.time,theme.label));
        add(...segments(cc.environment,theme.label),...segments(cc.activity,theme.project));
    }
    if (!compact) return rows;

    // A three-line surface keeps heading, state and usage first. Additional
    // groups are admitted whole, only when they fit without another wrap.
    const header = git?.panel ? rows[headerEnd-1] : rows.slice(0, headerEnd).find(line => line.some(item => item.gitLabel))
        ?? rows[0];
    const state = stateEnd > headerEnd ? rows[headerEnd] : [];
    if (git?.panel) {
        // The footer has three rows. Keep the model even when the branch summary fills one.
        const identity = [model, project ? [run(project, theme.project)] : [], statusRuns];
        const packed = wrapRow(identity, columns, separator);
        state.splice(0,state.length,...(packed[0] ?? []));
    }
    const meterRows = rows.slice(stateEnd, metersEnd);
    const primary = meterRows.shift() ?? [];
    const extra = [...meterRows];
    if (git?.panel) {
        const refs = [['开发',git.panel.task],['集成',git.panel.development],['主线',git.panel.stable]]
            .filter(([,ref])=>ref?.id).map(([role,ref])=>role+' '+ref.id.slice(0,8));
        if (refs.length) extra.push([run(refs.join(' · '),theme.gitBranch)]);
    }
    extra.push(...rows.slice(metersEnd));
    if (Number.isFinite(usage.used)) extra.push([run('上下文 ' + usage.used + ' tokens', theme.label)]);
    if (Number.isFinite(usage.cost)) extra.push([run('估算 $' + usage.cost.toFixed(2), theme.label)]);
    if (agent.provider) extra.push([run(agent.provider, theme.label)]);
    for (const group of extra) {
        for (const line of [state, primary, header]) {
            if (widthOf(line) + (line.length ? separator.width : 0) + widthOf(group) > columns) continue;
            if (line.length) line.push(separator);
            line.push(...group);
            break;
        }
    }
    return [header, state, primary].filter(line => line.length);
}

function fitText(value, limit) {
    const text = safeText(value);
    if (textWidth(text) <= limit) return text;
    if (limit < 1) return '';
    let result = '', width = 0;
    for (const [part, size] of terminalCells(text)) {
        if (width + size >= limit) break;
        result += part;
        width += size;
    }
    return result + '…';
}

// Each row owns its status. Relationships live on a separate line, never on a branch.
export function branchRows(panel, columns, theme, now, compact = false) {
    const {task, development, stable, publish, cache} = panel;
    const back = task?.detail && panel.back === '= 同步' ? '无新提交' : panel.back;
    const colors = branchPalette(theme);
    theme = {...theme, warning:colors[4],critical:colors[5],label:colors[6]};
    const ink = s => /^!|分叉$/.test(s) ? theme.critical : /^(↑|↓|开发中|未提交|\?)/.test(s) ? theme.warning :
        /^(✓|=|无改动|与主线一致)/.test(s) ? colors[3] : theme.label;
    const origin = task?.linked ? '独立 worktree' : task?.reclaimed ? 'worktree 已回收' : '';
    const originInk = task?.reclaimed ? colors[7] : colors[0];
    const entries = [['开发',task],['集成',development],['主线',stable]];
    const rows = [];
    if (compact) {
        const label = task?.name || '无任务';
        const tail = (task ? (task.reclaimed ? '' : ' │ '+task.state)+' │ 开发→集成 '+back : '')+' │ 集成→主线 '+publish;
        const prefix = origin ? origin+' ' : '';
        const name = fitText(label, Math.max(0,columns-textWidth(tail)-textWidth(prefix)));
        let summary = name ? tail : tail.slice(3);
        const room = columns-textWidth(prefix+name);
        if (task?.reclaimed && back.startsWith('✓ 已交回 · ') && textWidth(summary)>room) {
            const delta = back.slice('✓ 已交回 · '.length);
            summary = [summary,back+' │ '+publish,back,'已交回 '+delta,delta]
                .find(candidate=>textWidth(candidate)<=room) || '已交回';
        }
        return [[{...run(fitText(prefix,columns),originInk,true),gitLabel:true},run(name,colors[0]),run(fitText(summary,columns-textWidth(prefix+name)),theme.label)]];
    }
    const pad = (s,n) => s+' '.repeat(Math.max(0,n-textWidth(s)));
    const maxName = Math.max(...entries.map(([,x])=>textWidth(x?.name||'—')));
    const stateSize = Math.min(Math.max(6,columns-16),Math.max(...entries.map(([,x])=>textWidth(x?.state||'未绑定'))));
    const nameSize = Math.min(maxName, Math.max(5, Math.floor(columns*0.32)), Math.max(1,columns-stateSize-10));
    const stampFor = item => {
        if (!item?.id || item.detail) return '';
        const date = new Date(item.time);
        return date.toDateString() === now.toDateString() ? date.toTimeString().slice(0,5) :
            date.toLocaleString('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).slice(date.getFullYear()===now.getFullYear()?5:0);
    };
    const stampSize = Math.max(5,...entries.map(([,item])=>textWidth(stampFor(item))));
    for (const [i,[role,item]] of entries.entries()) {
        const state = item?.codes && textWidth(item.state)>stateSize ?
            '开发中 '+item.total+'项' : item?.state || '未绑定';
        let name = item?.name || '—';
        if (textWidth(name)>nameSize) name = name.replace(/^[^/]+\//,'');
        if (textWidth(name)>nameSize && nameSize>10) name = fitText(name,nameSize-6)+fitText(name.slice(-6),6);
        const line = [run(role+' ',colors[i],true),run(pad(fitText(name,nameSize),nameSize),colors[i]),
            run(' │ ',theme.label),run(pad(fitText(state,stateSize),stateSize),ink(state))];
        const available = columns-widthOf(line)-3;
        const lead = available >= stampSize+9 ? stampSize : available >= 14 ? 5 : 0;
        if (item?.base && available >= 8) {
            line.push(run(' │ ',theme.label));
            if (lead) line.push(run(' '.repeat(lead-4)+'基于 ',theme.label));
            line.push(run(item.id.slice(0,8),colors[i]));
            const suffix = '（'+item.base+'）';
            if (textWidth(suffix)<=columns-widthOf(line)) line.push(run(suffix,theme.label));
        } else if (item?.detail) {
            const left = columns-widthOf(line);
            const gap = item.codes && left < textWidth(item.codes)+3 ? ' ' : ' │ ';
            const room = left-textWidth(gap);
            let detail = item.detail;
            if (item.codes && room < textWidth(item.codes)+8) {
                detail = room >= textWidth(item.codes) ? item.codes : item.total+'项';
            }
            if (room>=3 && (!item.codes || room>=textWidth(detail) || detail===item.detail)) {
                line.push(run(gap,theme.label),run(fitText(detail,room),theme.label));
            }
        } else if (item?.id && available>=8) {
            line.push(run(' │ ',theme.label));
            if (lead) line.push(run(pad(stampFor(item).slice(-lead),lead)+' ',theme.label));
            line.push(run(item.id.slice(0,8),colors[i]));
            const room = columns-widthOf(line)-1;
            if (room>0) line.push(run(' '+fitText(item.subject,room),theme.label));
        }
        rows.push(...wrapGroup(line,columns));
    }
    const links = [...(task ? [['开发→集成',back]] : []),['集成→主线',publish],['远端缓存',cache]];
    const groups = links.map(([title,value])=>[run(title+' ',theme.label),run(value,ink(value),true)]);
    if (origin) groups.unshift([run(origin,originInk,true)]);
    rows.push(...wrapRow(groups,columns,run(' │ ',theme.label)));
    return rows;
}
