import { taskView, workspaceStatus, flowStatus, remoteStatus } from './branches.mjs';

// Synthetic history shared by both CLI previews and the offline gallery.
export const scenarios = {
    active: ['开发中', '任务和集成指向同一提交。这里显示文件变化，M2 是两项修改，A1 是一项新增。'],
    ready: ['刚创建', '没有文件变化，也没有独立提交。短号标出共用基线。'],
    ongoing: ['提交后继续修改', '有 2 项修改还未提交。另有 1 笔提交可以交回集成分支。'],
    returned: ['已交回', 'worktree 已回收。集成分支比主线多 2 笔提交，等待交付。'],
    advanced: ['已交回，集成有新提交', '任务已交回。集成比任务多 1 笔提交，可能来自自动快照或其他任务。无需再次交回。'],
    delivered: ['已交付', '三行的提交号相同。远端缓存只反映上次获取的记录，不代表实时查询。'],
    conflict: ['冲突与分叉', '先解决任务工作区的冲突，再核对双方独有的提交。分叉本身不代表文件冲突。'],
    behind: ['集成有新提交', '集成分支已包含任务提交，另有 1 笔新提交。任务工作区仍在。'],
    empty: ['未绑定任务', '没有绑定本会话的任务，省略交回关系。缺少远端记录时无法判断是否一致。'],
    single: ['单分支视图', '新仓库默认只显示当前分支和文件改动。'],
    isolated: ['单分支视图 · 独立目录', '会话在独立目录中修改文件，日常目录的工作文件与暂存区保持独立。'],
};

export function demoGit(scene='active', now=new Date(2026,0,7,12,25)) {
    if (scene==='isolated') return {branch:'fix/search',counts:{'!':2},worktree:'demo'};
    if (scene==='single') return {branch:'main', counts:{}};
    const tip = (id, minutes, subject) => ({id, time:now.getTime()-minutes*60000, subject});
    const base = tip('17f0ba35',58,'chore(theme): 调整深色主题对比度');
    const next = tip('643d5c28',24,'增加键盘导航');
    const latest = tip('a31bcf92',7,'fix(search): 修复搜索框焦点丢失');
    const fork = tip('7a3e2f90',12,'补充空结果提示');
    const advanced = scene==='advanced';
    const done = scene==='delivered', saved = done || scene==='returned' || advanced;
    const conflict = scene==='conflict', behind = scene==='behind', empty = scene==='empty';
    const same = scene==='active' || scene==='ready';
    const task = empty ? undefined : {name:'jace/fix/search', ...(behind || same ? next : latest),
        state:saved ? '已回收' : workspaceStatus({counts:conflict ? {U:1} : behind ? {} : {'!':2}})};
    const development = {name:'jace/dev', state:'—',
        ...(advanced ? tip('b82ea065',3,'chore(runtime): 自动采集配置快照') : conflict ? fork : empty ? base : saved || behind ? latest : next)};
    const stable = {name:'jace/main',state:'无改动',...(done ? latest : base)};
    const changes = {counts:conflict ? {U:1} : scene==='active' ? {M:2,A:1} :
        scene==='ongoing' ? {M:2} : {},names:['search.mjs','layout.mjs'],conflicts:['search.mjs']};
    const current = saved ? {...task,reclaimed:true} : empty ? undefined : {...taskView(task,development,changes),linked:true};
    return {branch:task?.name ?? stable.name, counts:{}, panel:{task:current,development,stable,
        back:empty ? '—' : flowStatus('交回',saved || behind || same ? 0 : 1,conflict || behind || advanced ? 1 : 0,saved),
        publish:flowStatus('交付',done || empty ? 0 : advanced ? 3 : saved || behind || conflict ? 2 : 1,0),
        cache:remoteStatus(stable.id,empty ? null : stable.id,conflict ? next.id : stable.id)}};
}
