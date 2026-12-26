import { lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";

async function current(path) {
    try {
        if (!(await lstat(path)).isFile()) throw new Error('settings.json 不是普通文件，已保留。');
        return await readFile(path, 'utf8');
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
}

export async function configureStatus(action, entry, home = homedir(), { claude = false, replace = false, extras = false } = {}) {
    const folder = claude ? (process.env.CLAUDE_CONFIG_DIR || join(home, ".claude")) : join(home, '.gemini', 'antigravity-cli');
    const file = join(folder, 'settings.json');
    const original = await current(file);
    let config;
    try {
        config = JSON.parse(original ?? '{}');
        if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error();
    } catch {
        throw new Error('无法解析 settings.json，已保留原文件。');
    }
    // Preserve a stable path across Homebrew upgrades when it points to this Node.
    const brew = '/opt/homebrew/bin/node';
    let node = process.execPath;
    try {
        if (realpathSync(brew) === node) node = brew;
    } catch { /* Other installations use the current executable. */ }
    const override = join(folder,'claude-hud.json');
    const supplement = JSON.stringify({
        lineLayout:'expanded', showSeparators:false, gitStatus:{enabled:false},
        elementOrder:['project','addedDirs','usage','cost','promptCache','cacheHitRate','environment',
            'tools','skills','mcp','agents','todos','sessionTime'],
        display:{showModel:false,showProject:false,showSessionName:false,showDuration:false,showMemoryUsage:false},
    },null,2)+'\n';
    const enhanced = claude && (action === 'uninstall' ? config.statusLine?.command?.endsWith(' status --extras') : extras);
    const status = {
        type: 'command', command: [node, entry].map(quote).join(' ') + ' status' + (enhanced ? ' --extras' : ''),
        ...(claude ? {} : { enabled: true, stack_with_default: false }),
    };
    const exists = Object.hasOwn(config, 'statusLine');
    const backup = join(folder, 'cchud.previous.json');
    const replacing = exists && !isDeepStrictEqual(config.statusLine, status);
    if (replacing && !(claude && replace && action === 'install')) {
        throw new Error('检测到其他或已修改的 statusLine。已保留，请先检查 settings.json。');
    }
    if (action === 'install') {
        if (exists && !replacing) return '已启用，无需修改。';
        if (claude && await current(backup) !== undefined) throw Error('存在旧备份，请先检查 cchud.previous.json。');
        if (enhanced) {
            if (await current(override) !== undefined) throw Error('已有 claude-hud.json，已保留。');
            if (!await current(join(folder,'plugins','claude-hud','statusline.mjs'))) throw Error('未安装 Claude HUD，省略 --extras 可独立运行。');
        }
        if (replacing && config.statusLine?.command?.includes(quote(entry))) throw Error('请先运行 cchud uninstall。');
        config.statusLine = status;
    } else if (action === 'uninstall') {
        if (!exists) return '未配置，无需修改。';
        if (enhanced && await current(override) !== supplement) throw Error('补充配置已变动，请检查 claude-hud.json，未改动配置。');
        const saved = claude ? await current(backup) : undefined;
        if (saved !== undefined) config.statusLine = JSON.parse(saved);
        else delete config.statusLine;
    } else throw new Error('未知的配置操作。');
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const temp = await mkdtemp(join(folder, '.hud-'));
    const created = [];
    try {
        if (action === 'install') {
            if (replacing) {
                await writeFile(backup,JSON.stringify(JSON.parse(original).statusLine),{flag:'wx',mode:0o600});
                created.push(backup);
            }
            if (enhanced) {
                await writeFile(override,supplement,{flag:'wx',mode:0o600});
                created.push(override);
            }
        }
        const staged = join(temp, 'settings.json');
        await writeFile(staged, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
        if (await current(file) !== original) throw new Error('设置已被其他进程修改，请重试。');
        await rename(staged, file);
    } catch (error) {
        for (const path of created) await rm(path,{force:true});
        throw error;
    } finally {
        await rm(temp, { recursive: true, force: true });
    }
    if (claude) {
        if (action === 'uninstall') {
            if (enhanced) await rm(override);
            await rm(backup,{force:true});
        }
        return action === 'install' ? '已启用 Claude Code HUD，新开会话生效。' : '已撤销 Claude Code HUD 配置。';
    }
    return (action === 'install' ? '已启用' : '已移除') + ' Antigravity HUD，新开 agy 生效。';
}
