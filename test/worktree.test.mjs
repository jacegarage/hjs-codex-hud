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
