import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {appendFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';

import {fileURLToPath} from 'node:url';
import {createHudReader} from '../src/view-model.mjs';
import {gitForSession, hudKey, bindWorktree} from '../src/host.mjs';
import {RolloutReader} from '../src/rollout.mjs';
import {renderHud} from '../src/render.mjs';
import {E4B} from '../src/theme.mjs';

test('分屏 HUD 按会话切换分支和变更，回收后恢复启动目录', async t => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'hud-wt-')));
    t.after(() => rmSync(root, {recursive: true, force: true}));
    const repo = join(root, 'project'), a = join(root, '任务 A'), b = join(root, 'task-b');
    mkdirSync(repo);
    const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'core.hooksPath=/dev/null',
        '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], {encoding:'utf8'}).trim();
    git('init', '-q', '-b', 'display');
    writeFileSync(join(repo, 'tracked'), 'base');
    git('add', 'tracked');
    git('commit', '-qm', 'base', '--no-gpg-sign');
    const head = git('rev-parse', 'HEAD');
    git('worktree', 'add', '-q', '-b', 'feature/a', a);
    git('worktree', 'add', '-q', '-b', 'feature/b', b);
    writeFileSync(join(repo, 'tracked'), 'changed');
    writeFileSync(join(a, 'new'), 'untracked');
    writeFileSync(join(b, 'other'), 'staged');
    git('-C', b, 'add', 'other');
    const log = join(root, 'session.jsonl');
    const add = (type, payload) => appendFileSync(log, JSON.stringify({type, payload}) + '\n');
    add('session_meta', {id:'one', cwd:repo});
    const reader = new RolloutReader(log);
    let time = 0;
    const read = createHudReader({clock: () => time});
    const frame = async () => {
        time += 6000;
        return renderHud(await read(reader.read()), {columns:110, theme:E4B, ansi:false}).split('\n')[0];
    };
    const cli = (name, args, cwd, input, env) => execFileSync(process.execPath, [
        fileURLToPath(new URL('../bin/' + name + '.mjs', import.meta.url)), ...args,
    ], { cwd, encoding:'utf8', input, env: { ...process.env, NO_COLOR:'1', XDG_CONFIG_HOME:root,
        HJS_AGENT_HUD_THEME:undefined, ...env } });
    const ag = () => cli('aghud', ['status', '--plain'], repo,
        JSON.stringify({cwd:repo, vcs:{type:'git'}}), {HJS_HUD_SESSION:'two'});
    const cx = () => cli('cxhud', ['_footer'], repo, JSON.stringify({
        jsonrpc:'2.0', id:1, method:'resources/read', params:{
            uri:'ui://hjs-agent-hud/footer', _meta:{'com.openai/codex-statusline-state':{
                thread:{id:'one', workspace:{cwd:repo}},
            }},
        },
    })+'\n', {});
    assert.match(await frame(), /git:\(display !1\)/);
    await assert.rejects(bindWorktree(repo, hudKey('one')));
    cli('cxhud', ['bind'], a, '', {CODEX_THREAD_ID:'one'});
    cli('aghud', ['bind'], b, '', {HJS_HUD_SESSION:'two'});
    assert.match(await frame(), /git:\(feature\/a \?1\)/);
    assert.match(await frame(), /独立目录 \(worktree\)/);
    assert.match(cx(), /feature\/a \?1/);
    assert.match(ag(), /git:\(feature\/b \+1\)/);
    assert.deepEqual(await gitForSession({cwd:repo, key:hudKey('two')}), {branch:'feature/b', counts:{'+':1}, worktree:b});
    assert.deepEqual(await gitForSession({cwd:repo, id:'unrelated'}), {branch:'display', counts:{'!':1}});
    assert.deepEqual(await gitForSession({cwd:b}), {branch:'feature/b', counts:{'+':1}, worktree:b});
    git('worktree', 'remove', '--force', a);
    assert.match(await frame(), /git:\(display !1\)/);
    assert.match(cx(), /display !1/);
    assert.match(ag(), /git:\(feature\/b \+1\)/);
    add('response_item', {type:'function_call', name:'exec_command', call_id:'2',
        arguments:JSON.stringify({workdir:b})});
    assert.match(await frame(), /git:\(feature\/b \+1\)/);
    git('worktree', 'remove', '--force', b);
    assert.match(await frame(), /git:\(display !1\)/);
    assert.match(ag(), /git:\(display !1\)/);
    git('worktree', 'add', '-q', '--detach', a);
    assert.equal((await gitForSession({cwd:a})).branch, '@' + head.slice(0,8));
    assert.equal(await gitForSession({cwd:root}), undefined);
    assert.match(await frame(), /git:\(display !1\)/);
});

test('会话分支、交回记录、分叉和多种终端宽度', async t => {
    const {branchRows} = await import('../src/layout.mjs');
    const root = realpathSync(mkdtempSync(join(tmpdir(),'hud-flow-')));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    const repo = join(root,'repo'), tree = join(root,'task');
    mkdirSync(repo);
    const git = (...args)=>execFileSync('git',['-C',repo,'-c','core.hooksPath=/dev/null','-c','user.name=Test',
        '-c','user.email=test@example.invalid', ...args],{encoding:'utf8'}).trim();
    git('init','-q','-b','demo/main');
    git('commit','--allow-empty','-qm','基础提交','--no-gpg-sign');
    git('branch','demo/dev');
    const view = async () => gitForSession({cwd:repo,id:'views'});
    assert.equal((await view()).panel,undefined);
    git('config','--local','hjs.hudView','auto');
    assert.equal((await view()).panel.development.name,'demo/dev');
    git('branch','demo/develop');
    assert.equal((await view()).notice,'多组候选分支');
    git('config','--local','hjs.hudView','demo/feat demo/develop demo/main');
    const custom = (await view()).panel;
    assert.equal(custom.task.state,'本地无此分支');
    assert.equal(custom.development.name,'demo/develop');
    assert.equal(custom.back,'缺少提交，无法比较');
    git('config','--local','hjs.hudView','@ team/integration team/master');
    assert.equal((await view()).panel.stable.state,'本地无此分支');
    git('config','--local','hjs.hudView','@ dev dev');
    assert.equal((await view()).notice,'hudView 格式错误');
    git('config','--local','hjs.hudPrefix','demo');
    git('config','--local','hjs.hudView','single');
    assert.equal((await view()).panel,undefined);
    git('config','--local','--unset','hjs.hudView');
    const read = async id=>(await gitForSession({cwd:repo,id})).panel;
    const initial = await read('empty');
    assert.equal(initial.back,'—');
    git('switch','-q','-c','demo/fix/in-place');
    assert.equal((await read('empty')).task,undefined);
    git('switch','-q','demo/main');
    assert.equal(initial.development.state,'—');
    assert.equal(initial.stable.state,'无改动');
    const devTree = join(root,'development');
    git('worktree','add','-q',devTree,'demo/dev');
    writeFileSync(join(devTree,'draft'),'example');
    assert.equal((await read('empty')).development.state,'未提交 1 项');
    git('-C',devTree,'clean','-f','--','draft');
    assert.equal((await read('empty')).development.state,'无改动');
    git('worktree','remove',devTree);
    git('worktree','add','-q','-b','demo/fix/demo-测试-123456',tree);
    await bindWorktree(tree,hudKey('active'));
    assert.equal((await read('active')).task.state,'已就绪');
    assert.equal((await read('active')).task.linked,true);
    writeFileSync(join(tree,'draft'),'example');
    assert.equal((await read('active')).task.detail,'??1 · draft');
    git('-C',tree,'add','draft');
    assert.equal((await read('active')).task.detail,'A1 · draft');
    git('-C',tree,'commit','--allow-empty','-qm','恢复音量控制 📌','--no-gpg-sign');
    assert.equal((await read('active')).back,'↑1 待交回');
    assert.equal((await read('other')).task,undefined);
    const head = git('-C',tree,'rev-parse','HEAD');
    git('branch','-f','demo/dev',head);
    git('worktree','remove',tree);
    writeFileSync(join(repo,'.git','hjs-hud-last-'+hudKey('active')),JSON.stringify({head,branch:'demo/fix/demo-测试-123456'}));
    const panel = await read('active');
    assert.equal(panel.task.reclaimed,true);
    assert.equal(panel.back,'✓ 已交回');
    git('worktree','add','-q',devTree,'demo/dev');
    for (const n of [1,2]) {
        git('-C',devTree,'commit','--allow-empty','-qm','自动采集 '+n,'--no-gpg-sign');
        const later = await read('active');
        assert.equal(later.task.id,head);
        assert.equal(later.back,'✓ 已交回 · 集成新增 '+n);
        assert.equal(later.publish,'↑'+(n+1)+' 待交付');
    }
    git('worktree','remove',devTree);
    const missing = join(repo,'.git','hjs-hud-last-'+hudKey('missing'));
    for (const receipt of [{branch:'demo/dev',head},{branch:'demo/fix/x',head:'f'.repeat(40)}]) {
        writeFileSync(missing,JSON.stringify(receipt));
        assert.ok(!(await read('missing')).task?.reclaimed);
    }
    assert.equal(panel.publish,'↑1 待交付');
    assert.equal(panel.cache,'无远端记录');
    for (const cols of [32,48,64,80,96,120,160]) {
        const rows = branchRows(panel,cols,E4B,new Date());
        assert.ok(rows.every(r=>r.reduce((n,x)=>n+x.width,0)<=cols));
        const text = rows.map(r=>r.map(x=>x.text).join('')).join('\n');
        assert.match(text,/已回收/);
        if (cols>=96) assert.match(text,/恢复音量控制/);
    }
    git('commit','--allow-empty','-qm','其他工作','--no-gpg-sign');
    assert.match((await read('active')).publish,/分叉/);
});

test('所有预设的三分支文字与背景保持对比，短号紧随时间', async ()=>{
    const {themePreset,themeCatalog,branchPalette,rgb}=await import('../src/theme.mjs');
    const {branchRows}=await import('../src/layout.mjs');
    const lum = hex => rgb(hex).reduce((t,v,i)=>t+[.2126,.7152,.0722][i]*(v<11?v/3294.6:((v/255+.055)/1.055)**2.4),0);
    for(const name of Object.keys(themeCatalog())) for(const mode of ['light','dark']){
        const theme=themePreset(name,mode);
        const palette=branchPalette(theme);
        assert.ok(!palette.slice(0,7).includes(palette[7]));
        assert.equal(new Set(palette.slice(0,3)).size,3);
        for(const fg of palette) for(const bg of theme.gradient.stops){
            const [lo,hi]=[lum(fg),lum(bg)].sort((a,b)=>a-b);
            assert.ok((hi+.05)/(lo+.05)>=4.5,name+mode+fg+bg);
        }
        const task={name:'demo/fix/audio',state:'干净',id:'12345678abcdef',time:Date.now(),subject:'fix(audio): 恢复音量控制'};
        const text=branchRows({task,back:'—',publish:'—',cache:'—'},120,theme,new Date())[0].map(r=>r.text).join('');
        assert.match(text,/\d\d:\d\d 12345678 fix\(audio\): 恢复音量控制/);
    }
});

test('保留任意原始提交标题，只有列宽不足才截断', async ()=>{
    const {branchRows} = await import('../src/layout.mjs');
    for (const subject of ['chore(runtime): 同步规则','fix!: change API','note: 原始标题','调整显示','Feat: Keep Case']) {
        const task = {name:'demo/fix/search',state:'无改动',id:'12345678',time:Date.now(),subject};
        const line = branchRows({task,back:'—',publish:'—',cache:'—'},120,E4B,new Date())[0];
        assert.ok(line.map(r=>r.text).join('').endsWith(subject));
    }
});

test('冲突只计冲突项，双向分叉、回执和缓存分别核对',async()=>{
    const {workspaceStatus,flowStatus,remoteStatus}=await import('../src/branches.mjs');
    assert.equal(workspaceStatus({counts:{U:2,'?':3}}),'! 冲突 2');
    assert.equal(flowStatus('交回',0,3,false),'↓3 落后');
    assert.equal(flowStatus('交回',0,12,true),'✓ 已交回 · 集成新增 12');
    assert.equal(flowStatus('交回',1,2,true),'↑1 ↓2 分叉');
    assert.equal(flowStatus('交回',1,0,true),'↑1 待交回');
    assert.equal(flowStatus('交付',0,3),'↓3 落后');
    assert.equal(remoteStatus('a','b',null),'! 与主线不同');
    assert.equal(remoteStatus('a','b','a'),'! 两条远端记录不同');
    assert.equal(remoteStatus('a','a','a'),'与主线一致');
    assert.equal(remoteStatus('a','a',undefined),'与主线一致');
    assert.equal(remoteStatus('a','a',null),'缺镜像记录');
    assert.equal(remoteStatus('a',false,null),'缓存读取失败');
});

test('离线预览的场景、配色与终端布局同步',()=>{
    execFileSync(process.execPath,['scripts/preview.mjs','--check']);
});

test('Git 双列状态按路径计数，重命名取新名，冲突覆盖七种组合',async()=>{
    const {parseGitStatus}=await import('../src/host.mjs');
    const changes={counts:{},names:[],conflicts:[]};
    const fields=['## demo/dev','R  src/new.mjs','old.mjs','MM doc.md','?? dir/','A  a',' D b','C  to','from',' T file',
        ...['DD','AU','UD','UA','DU','AA','UU'].map(code=>code+' path/'+code)];
    parseGitStatus(fields.join('\0')+'\0',changes);
    assert.deepEqual(changes,{counts:{R:1,M:1,'??':1,A:1,D:1,C:1,T:1,U:7},names:['new.mjs','doc.md'],conflicts:['DD','AU']});
});

test('各阶段保留方向、列宽和两个汉字的角色，回收时保留开发角色',async()=>{
    const {branchRows}=await import('../src/layout.mjs');
    const {demoGit,scenarios}=await import('../src/branch-demo.mjs');
    for(const key of Object.keys(scenarios)){
        const {panel}=demoGit(key);
        if(!panel) continue;
        for(const width of [32,38,56,80,100,160]){
            const lines=branchRows(panel,width,E4B,new Date(2026,0,7,12,25));
            assert.ok(lines.every(line=>line.reduce((w,r)=>w+r.width,0)<=width));
            assert.deepEqual(lines.slice(0,3).map(row=>row[0].width),[5,5,5]);
            assert.equal(new Set(lines.slice(0,3).map(row=>row[1].width)).size,1);
            const out=lines.map(line=>line.map(x=>x.text).join('')).join('\n');
            const done = ['returned','advanced','delivered'].includes(key);
            assert.equal(out.includes('worktree'),key!=='empty');
            assert.equal(out.includes('worktree 已回收'),done);
            if(done) {
                assert.ok(lines[3][0].text.startsWith('worktree 已回收'));
                const small = branchRows(panel,width,E4B,new Date(),true)[0];
                assert.equal(lines[3][0].color,small[0].color);
                assert.notEqual(lines[3][0].color,lines[0][0].color);
                assert.ok(small[0].text.startsWith('worktree 已回收'));
                assert.ok(small.reduce((sum,r)=>sum+r.width,0)<=width);
            }
            if(key==='active') { assert.match(out,/无新提交/); assert.match(out.split('\n')[0],/M2 A1|3项/); }
            if(key==='conflict') assert.match(out,/↑1 ↓1 分叉/);
            if(key==='advanced') {
                assert.match(out,/✓ 已交回 · 集成新增 1/);
                assert.match(branchRows(panel,width,E4B,new Date(),true)[0].map(r=>r.text).join(''),/集成新增 1/);
            } else assert.doesNotMatch(out,/集成新增/);
            if(key==='returned') assert.match(out,/开发→集成 ✓ 已交回/);
            if(width>=100 && key==='ongoing') assert.match(out,/开发中 M2 .*fix\(search\):/);
        }
    }
});

test('自定义三行与自动识别仅使用同一前缀的本地分支', async t => {
    const cwd = realpathSync(mkdtempSync(join(tmpdir(),'hud-views-')));
    t.after(()=>rmSync(cwd,{recursive:true,force:true}));
    const git = (...args)=>execFileSync('git',['-C',cwd,'-c','core.hooksPath=/dev/null','-c','user.name=Test',
        '-c','user.email=test@example.invalid', ...args],{encoding:'utf8'}).trim();
    const read = () => gitForSession({cwd,id:'views'});
    git('init','-q','-b','team/master');
    git('commit','--allow-empty','-qm','基线','--no-gpg-sign');
    git('branch','other/dev');
    git('config','--local','hjs.hudView','auto');
    assert.equal((await read()).notice,'无匹配分支对');
    git('branch','team/develop');
    assert.equal((await read()).panel.development.name,'team/develop');
    git('branch','team/feat');
    git('branch','team/integration');
    git('branch','team/version');
    git('config','--local','hjs.hudView','team/feat team/integration team/version');
    const panel = (await read()).panel;
    assert.deepEqual([panel.task.name,panel.development.name,panel.stable.name],
        ['team/feat','team/integration','team/version']);
    assert.equal(panel.task.linked,undefined);
    assert.equal(panel.back,'= 同步');
    git('config','--local','hjs.hudView','@ team/integration team/master');
    const work = cwd+'-linked';
    git('worktree','add','-q',work,'team/feat');
    t.after(()=>rmSync(work,{recursive:true,force:true}));
    const active = await gitForSession({cwd:work,id:'views'});
    assert.equal(active.panel.task.linked,true);
    assert.equal(active.panel.task.name,'team/feat');
});
