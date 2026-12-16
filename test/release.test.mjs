import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('release uses GitHub asset URLs for both packages and no registry publishing', () => {
    const pkg = JSON.parse(read('package.json'));
    const plugin = JSON.parse(read('.codex-plugin/plugin.json'));
    assert.equal(pkg.private, true);
    assert.equal(pkg.publishConfig, undefined);
    assert.equal(plugin.version, pkg.version);
    const docs = read('README.md');
    for (const id of ['codex', 'antigravity']) {
        const file = 'hjs-' + id + '-hud-' + pkg.version + '.tgz';
        assert.ok(docs.includes('https://github.com/jacegarage/hjs-codex-hud/releases/download/v' +
            pkg.version + '-hubery/' + file));
    }
    assert.doesNotMatch(docs, /npm (?:install|i) (?:-g )?hjs-(?:codex|antigravity)-hud/);
    for (const name of readdirSync(new URL('../.github/workflows/', import.meta.url))) {
        assert.doesNotMatch(read('.github/workflows/' + name), /npm\s+(?:publish|login|whoami|view)\b|registry\.npmjs\.org/);
    }
});
