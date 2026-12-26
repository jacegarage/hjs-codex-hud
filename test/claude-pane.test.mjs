import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claudeArgs, claudeReader, extrasEnabled } from '../src/claude-pane.mjs';
import { reviveStatus } from '../src/status-pane.mjs';
import { createHudReader } from '../src/view-model.mjs';
import { renderHud } from '../src/render.mjs';
import { E4B } from '../src/theme.mjs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('ccx 参数隔离、会话转发与内嵌回退',()=>{
    const args=['--resume','sample value'];
    for (const dir of [undefined,'/tmp/session']) {
        const [flag,settings,...rest]=claudeArgs("/a b/it's/cchud.mjs",dir,args,true);
        assert.equal(flag,'--settings');
        assert.deepEqual(rest,args);
        const config=JSON.parse(settings);
        assert.deepEqual(Object.keys(config),['statusLine']);
        assert.ok(config.statusLine.command.includes('--extras'));
        assert.ok(config.statusLine.command.includes(dir ? '/tmp/session/hud.sock' : "'status'"));
    }
});
test('仅在已启用 HJS 扩展时转发专属信息',async t=>{
    const dir=await mkdtemp(join(tmpdir(),'ccx-'));
    t.after(()=>rm(dir,{recursive:true,force:true}));
    assert.equal(await extrasEnabled(dir),false);
    const file=join(dir,'settings.json');
    await writeFile(file,JSON.stringify({statusLine:{command:"'node' '/tmp/cchud.mjs' status --extras"}}));
    assert.equal(await extrasEnabled(dir),true);
    await writeFile(file,'{');
    await assert.rejects(extrasEnabled(dir));
});
test('单次宿主上报后，本机探针随时间更新，费用保持上报值，面板超出有提示',async()=>{
    let clock=0;
    const read=claudeReader(createHudReader({clock:()=>clock,
        git:async()=>({branch:clock?'updated':'before',counts:{}}),
        memory:async()=>({percent:clock?52:50,used:1024,total:2048})}));
    const data=reviveStatus({windows:[[300,{used:12,reset:'2030-01-01T00:00:00Z'}]],
        started:'2026-01-01T00:00:00Z',cwd:'/sample',cost:1.2,host:'Claude Code',observedAt:Date.now()-65000,
        claude:{time:['上次回复: 0s 前'],quota:[],hit:[],cache:[],environment:[],activity:[],cost:[]}});
    const before=await read(data);
    clock=3500;
    const after=await read(data);
    assert.equal(after.workspace.git.branch,'updated');
    assert.equal(before.workspace.git.branch,'before');
    assert.equal(after.system.memory.percent,52);
    assert.equal(after.usage.cost,before.usage.cost);
    assert.ok(after.usage.quotas.get(300).reset instanceof Date);
    assert.match(after.activity.claude.time[0],/1m 前/);
    const display=renderHud(after,{columns:80,rows:3,theme:E4B,ansi:false});
    assert.equal(display.split('\n').length,3);
    assert.match(display,/另 \d+ 行/);
});
