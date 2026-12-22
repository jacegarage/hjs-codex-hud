#!/usr/bin/env python3
"""Reuse a published tmux candidate package that matches the pinned tmux commit.

usage: reuse-tmux-candidate.py <arm64|x86_64> <destination-directory>

Searches published (non-draft) GitHub releases for
hjs-tmux-kitty-macos-<arch>-<commit8>.tar.gz together with SHA256SUMS.txt,
downloads them with the gh CLI and accepts the package only when its SHA-256
matches the checksum listed in that release. Exits 0 after writing the verified
package to the destination; exits 1 when none is available, so the caller builds it.
"""
import hashlib
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
COMMIT = re.search(r"TMUX_KITTY_COMMIT = '([a-f0-9]{40})'", (ROOT / 'src/tmux-setup.mjs').read_text()).group(1)
ARCHES = ('arm64', 'x86_64')


def gh(*args):
    return subprocess.run(['gh', *args], check=True, capture_output=True, text=True).stdout


def digest(path):
    value = hashlib.sha256()
    with open(path, 'rb') as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b''):
            value.update(chunk)
    return value.hexdigest()


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in ARCHES:
        raise SystemExit('用法：reuse-tmux-candidate.py <arm64|x86_64> <目标目录>')
    arch, destination = sys.argv[1], pathlib.Path(sys.argv[2])
    name = f'hjs-tmux-kitty-macos-{arch}-{COMMIT[:8]}.tar.gz'
    tags = gh('release', 'list', '--limit', '100', '--json', 'tagName,isDraft',
              '--jq', '.[] | select(.isDraft | not) | .tagName').split()
    destination.mkdir(parents=True, exist_ok=True)
    stage = destination / '.download'
    for tag in tags:
        assets = gh('release', 'view', tag, '--json', 'assets', '--jq', '.assets[].name').split()
        if name not in assets or 'SHA256SUMS.txt' not in assets:
            continue
        shutil.rmtree(stage, ignore_errors=True)
        stage.mkdir()
        gh('release', 'download', tag, '--pattern', 'SHA256SUMS.txt', '--pattern', name, '--dir', str(stage))
        entries = {}
        for line in (stage / 'SHA256SUMS.txt').read_text().splitlines():
            parts = line.split()
            if len(parts) == 2:
                entries[parts[1]] = parts[0]
        if entries.get(name) != digest(stage / name):
            print(f'{tag} 中的 {name} SHA-256 不匹配，跳过', file=sys.stderr)
            continue
        shutil.move(str(stage / name), str(destination / name))
        shutil.rmtree(stage, ignore_errors=True)
        print(f'复用 {tag} 的 {name}，SHA-256 与该发布的 SHA256SUMS.txt 一致')
        return 0
    shutil.rmtree(stage, ignore_errors=True)
    print(f'没有可复用的 {name}', file=sys.stderr)
    return 1


if __name__ == '__main__':
    sys.exit(main())
