// File counts and commit distances describe different things. Never infer one from the other.
export function workspaceStatus(info) {
    if (!info) return '目录状态读取失败';
    const n = Object.values(info.counts).reduce((x,y)=>x+y,0);
    if (info.counts.U) return '! 冲突 ' + info.counts.U;
    return n ? '未提交 ' + n + ' 项' : '无改动';
}

export function flowStatus(phase, a, b, returned = false) {

    if (![a,b].every(n=>Number.isSafeInteger(n) && n>=0)) return '提交计数无效';
    if (a && b) return '↑'+a+' ↓'+b+' 分叉';
    if (a) return '↑'+a+' 待'+phase;
    if (phase === '交回' && returned) return b ? '✓ 已交回 · 集成新增 '+b : '✓ 已交回';
    return b ? '↓'+b+' 落后' : '= 同步';
}

// Substitute file changes only when the two tips actually match, never from a short ID.
export function taskView(task, dev, {counts,names,conflicts}) {
    const same = Boolean(task.id && task.id === dev.id);
    const codes = ['M','A','D','R','C','T','??'].filter(k=>counts[k]).map(k=>k+counts[k]).join(' ');
    const files = counts.U ? conflicts : names;
    const total = counts.U || Object.values(counts).reduce((sum,n)=>sum+n,0);
    const preview = files.join('、') + (total>files.length ? ' 等 '+total+' 项' : '');
    if (counts.U) return {...task,state:'! 冲突 '+counts.U,detail:preview};
    if (same) return {...task,state:codes ? '开发中' : '已就绪', codes, total,
        base:codes ? undefined : dev.name, detail:codes ? codes+' · '+preview : '基于 '+task.id.slice(0,8)+'（'+dev.name+'）'};
    return codes ? {...task,state:'开发中 '+codes, codes, total} : task;
}

export function remoteStatus(stable, remote, mirror) {
    if (remote === false || mirror === false) return '缓存读取失败';
    if (!stable) return '主线提交不可读';
    if (remote && mirror && remote !== mirror) return '! 两条远端记录不同';
    if ([remote,mirror].some(id => id && id !== stable)) return '! 与主线不同';
    if (!remote && !mirror) return '无远端记录';
    if (!remote) return '缺主线远端记录';
    return mirror === null ? '缺镜像记录' : '与主线一致';
}
