// File counts and commit distances describe different things. Never infer one from the other.
export function workspaceStatus(info) {
    if (!info) return '? 未核实';
    const n = Object.values(info.counts).reduce((x,y)=>x+y,0);
    if (info.counts.U) return '! 冲突 ' + info.counts.U + ' 项';
    return n ? '未提交 ' + n + ' 项' : '无改动';
}

export function flowStatus(phase, a, b, returned = false) {
    const [from,to] = phase === '交回' ? ['任务','开发'] : ['开发','主线'];
    if (![a,b].every(n=>Number.isSafeInteger(n) && n>=0)) return '? 未核实';
    if (a && b) return '! 分叉 '+from+'独有 '+a+' · '+to+'独有 '+b;
    if (a) return '待'+phase+' '+a+' 笔';
    if (phase === '交回' && returned) return '✓ 已交回';
    return b ? to+'领先 '+b+' 笔' : '= 同一提交';
}

export function remoteStatus(stable, remote, mirror) {
    if (!stable) return '? 未核实';
    if (remote && mirror && remote !== mirror) return '! 两条远端记录不同';
    if ([remote,mirror].some(id => id && id !== stable)) return '! 与主线不同';
    return remote && mirror ? '与主线一致' : '? 未核实';
}
