// Build independent npm tarballs from one source tree. No install-time downloads.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('..', import.meta.url));
const { version, type, license, repository, engines, os } =
    JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const core = ['branches', 'branch-demo', 'cli', 'host', 'launcher', 'layout', 'pane', 'render', 'session-store', 'terminal', 'theme', 'tmux-setup', 'view-model'];
const targets = {
    claude: { command: 'cchud', label: 'Claude Code', modules: ['claude', 'claude-pane', 'status-pane', 'status-config'] },
    codex: { command: 'cxhud', label: 'Codex', modules: ['codex-footer', 'demo', 'plugin-session', 'rollout', 'system', 'watch'] },
    antigravity: { command: 'aghud', label: 'Antigravity', modules: ['agy-pane', 'status-pane', 'antigravity', 'status-config'] },
};
const [target = 'all', dir = 'dist'] = process.argv.slice(2);
if (target !== 'all' && !Object.hasOwn(targets, target)) throw new Error('Expected all, claude, codex or antigravity');
const out = resolve(dir);
mkdirSync(out, { recursive: true });
const sums = [];
for (const [id, { command, label, modules }] of Object.entries(targets)) {
    if (target !== 'all' && target !== id) continue;
    const stage = mkdtempSync(join(tmpdir(), 'hjs-package-'));
    try {
        const entry = 'bin/' + command + '.mjs';
        const pkg = {
            name: 'hjs-' + id + '-hud', version, description: 'HJS Agent HUD for ' + label + ' CLI on macOS',
            type, license, repository, bin: { [command]: entry }, engines, os, private: true,
        };
        if (id === 'claude') pkg.bin.ccx = 'bin/ccx.mjs';
        writeFileSync(join(stage, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
        const files = [...Object.values(pkg.bin), 'docs/index.html', 'LICENSE', 'README.md', 'CHANGELOG.md',
            ...[...core, ...modules].map(name => 'src/' + name + '.mjs')];
        for (const file of files) {
            mkdirSync(dirname(join(stage, file)), { recursive: true });
            copyFileSync(join(root, file), join(stage, file));
        }
        const name = execFileSync('npm', ['pack', '--silent', '--ignore-scripts', '--pack-destination', out],
            { cwd: stage, encoding: 'utf8' }).trim();
        if (name !== pkg.name + '-' + version + '.tgz') throw new Error('Unexpected package name');
        const digest = createHash('sha256').update(readFileSync(join(out, name))).digest('hex');
        sums.push(digest + '  ' + name);
        console.log(name);
    } finally {
        rmSync(stage, { recursive: true, force: true });
    }
}
writeFileSync(join(out, target === 'all' ? 'SHA256SUMS.txt' : target + '.sha256'), sums.join('\n') + '\n');
