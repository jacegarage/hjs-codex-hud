import { safeText, terminalCells, textWidth } from './terminal.mjs';
import { BAR_STYLES } from './theme.mjs';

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

const two = n => String(n).padStart(2, '0');

function dateTime(date) {
    return `${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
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

function fit(text, width) {
    if (width <= 0) return '';
    if (textWidth(text) <= width) return text;
    let result = '';
    for (const [cell, size] of terminalCells(text)) {
        if (size >= width) break;
        result += cell;
        width -= size;
    }
    return result + '…';
}

export function buildRows(session, { columns, theme, now = new Date(), embedded = false }) {
    const { git, memory, config = {} } = session;
    const barWidth = columns >= 100 ? 10 : columns >= 60 ? 6 : 4;
    const separator = run(' │ ', theme.label);
    const dot = run(' · ', theme.label);
    const field = (label, value, color = theme.gitBranch) => [run(label + ' ', theme.label), run(value, color)];
    const rows = [];

    function add(...groups) {
        rows.push(...wrapRow(groups, columns, separator));
    }

    const effort = session.effort ? ' ' + safeText(session.effort) : '';
    const name = (safeText(session.model) || safeText(session.host) || 'Agent') + effort;
    const model = [run('[' + (embedded ? fit(name, columns - 2) : name) + ']', theme.model, true)];
    const project = safeText(session.cwd).replace(/\/+$/, '').split('/').pop();
    const projectGit = project ? [run(project, theme.project)] : [];
    if (git?.branch) {
        const changes = ['!', '+', '-', '?'].filter(key => git.counts?.[key]).map(key => key + git.counts[key]);
        projectGit.push(
            run(project ? ' git:(' : 'git:(', theme.git),
            run([git.branch, ...changes].join(' '), theme.gitBranch),
            run(')', theme.git),
        );
    }
    const heading = [model, projectGit];
    let title = safeText(session.title).trim();
    if (embedded) {
        // Keep the input area usable even with a long title or generated branch name.
        const room = columns - widthOf(model) - separator.width;
        const projectWidth = Math.min(columns, Math.max(16, room));
        if (widthOf(projectGit) > projectWidth) {
            const short = fit(projectGit.map(r => r.text).join(''), projectWidth);
            projectGit.splice(0, projectGit.length, run(short, theme.project));
        }
        const free = room - widthOf(projectGit) - separator.width;
        title = free >= 10 ? fit(title, free) : '';
    }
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

    const status = [
        statusPart(embedded ? fit(safeText(session.turn), columns) : session.turn, '', theme),
        statusPart(session.approval, '审批 ', theme),
        statusPart(session.sandbox, '沙箱 ', theme),
        statusPart(session.reviewer, '', theme),
    ].filter(part => part.length);
    const statusRuns = status.flatMap((part, index) => index ? [dot, ...part] : part);
    add(
        statusRuns,
        session.started ? [run('⏱️ ', theme.label), run(elapsed(now - session.started), theme.gitBranch)] : [],
        session.planLabel ? [run(embedded ? fit(session.planLabel, columns) : session.planLabel, theme.project)] : [],
    );

    const usageColor = value => value >= 90 ? theme.critical : value >= 75 ? theme.usageWarning : theme.usage;
    function progress(label, percent, color, width, suffix = '') {
        if (!Number.isFinite(percent)) return [];
        return [run(label + ' ', color), meter(percent, width, color, theme.barStyle), run(' ' + Math.round(percent) + '%' + suffix, color)];
    }

    const contextColor = session.context >= 85 ? theme.critical : session.context >= 70 ? theme.warning : theme.context;
    const quotas = [[300, '5 小时额度'], [10080, '周额度']].map(([minutes, label]) => {
        const quota = session.windows?.get(minutes);
        if (!quota) return [];
        const reset = !quota.reset ? '' : embedded && columns < 110
            ? ' ↻' + elapsed(quota.reset - now) : '（重置 ' + dateTime(quota.reset) + '）';
        return progress(label, quota.used, usageColor(quota.used), barWidth, reset);
    });
    add(progress('上下文', session.context, contextColor, barWidth), ...quotas);

    if (Number.isFinite(session.cacheHit)) add(field('缓存命中', session.cacheHit.toFixed(1) + '%', theme.context));

    const resourceRows = [];
    if (memory && Number.isFinite(memory.percent)) {
        const [percent, color] = [memory.percent, usageColor(memory.percent)];
        resourceRows.push([run('内存 ', theme.label), meter(percent, Math.min(6, barWidth), color, theme.barStyle),
            run(' ' + percent + '% (' + formatBytes(memory.used) + '/' + formatBytes(memory.total) + ')', color)]);
    }

    if (!embedded) add(...resourceRows);

    add(...[[config.instructions, 'AGENTS.md'], [config.mcp, 'MCP'], [config.hooks, '钩子']]
        .filter(([count]) => Number.isFinite(count) && count > 0)
        .map(([count, name]) => [run(count, theme.gitBranch), run(' ' + name, theme.label)]));

    add(
        ...(session.activeTools ?? []).map(name => [run('◐ ' + safeText(name), theme.label)]),
        ...(session.completedTools ?? []).map(([name, count]) => [run('✓ ' + safeText(name) + ' ×' + count, theme.label)]),
    );

    const steps = session.steps ?? [];
    const currentStep = steps.find(step => step.status === 'in_progress');
    if (steps.length) {
        const done = steps.filter(step => step.status === 'completed').length;
        add(field('待办', done + '/' + steps.length + (currentStep ? ' ' + safeText(currentStep.step) : ''), theme.context));
    }

    add(
        session.started ? field('开始', session.started.getFullYear() + '-' + dateTime(session.started)) : [],
        session.lastReply ? field('上次回复', elapsed(now - session.lastReply) + ' 前') : [],
    );

    const tokens = session.tokens;
    if (tokens) {
        const entries = [
            ['Token', tokens.total_tokens ?? ((tokens.input_tokens ?? 0) + (tokens.output_tokens ?? 0)), theme.project],
            ['输入', tokens.input_tokens, theme.gitBranch],
            ['缓存', tokens.cached_input_tokens, theme.gitBranch],
            ['输出', tokens.output_tokens, theme.gitBranch],
        ];
        const groups = entries.filter(([, value]) => Number.isFinite(value))
            .map(([label, value, color]) => field(label, formatNumber(value), color));
        if (embedded) resourceRows.push(...groups);
        else add(...groups);
    }

    if (embedded) add(...resourceRows);
    if (session.compactions > 0) add(field('压缩次数', String(session.compactions)));
    return rows;
}
