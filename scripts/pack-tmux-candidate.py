#!/usr/bin/env python3
"""Package a verified tmux candidate with relocatable macOS runtime libraries."""
import argparse
import pathlib
import platform
import re
import shutil
import subprocess
import tarfile
import tempfile


ROOT = pathlib.Path(__file__).resolve().parent.parent
COMMIT = re.search(r"TMUX_KITTY_COMMIT = '([a-f0-9]{40})'", (ROOT / 'src/tmux-setup.mjs').read_text()).group(1)


def output(*args):
    return subprocess.check_output(args, text=True).strip()


def run(*args):
    subprocess.run(args, check=True)


def dependencies(binary):
    return [line.strip().split(' (compatibility version', 1)[0]
            for line in output('/usr/bin/otool', '-L', str(binary)).splitlines()[1:]]


def system_library(path):
    return path.startswith(('/usr/lib/', '/System/Library/'))


def bundle(source_binary, source, destination):
    if output('git', '-C', str(source), 'rev-parse', 'HEAD') != COMMIT:
        raise SystemExit('Unexpected tmux source commit')
    arch = platform.machine()
    if arch not in ('arm64', 'x86_64') or output('/usr/bin/lipo', '-archs', str(source_binary)) != arch:
        raise SystemExit('Unexpected macOS binary architecture')
    prefixes = {name: pathlib.Path(output('brew', '--prefix', name))
                for name in ('libevent', 'ncurses', 'utf8proc', 'jemalloc')}
    destination.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='hud-tmux-bundle-') as temporary:
        stage = pathlib.Path(temporary)
        libraries = stage / 'lib'
        licenses = stage / 'LICENSES'
        libraries.mkdir()
        licenses.mkdir()
        main = stage / 'tmux'
        shutil.copy2(source_binary, main)
        copied = {}

        def add_library(reference):
            if not reference.startswith('/'):
                raise RuntimeError('Unexpected external library reference: ' + reference)
            original = pathlib.Path(reference).resolve()
            if not any(original.is_relative_to(prefix.resolve()) for prefix in prefixes.values()):
                raise RuntimeError('Unexpected external library: ' + str(original))
            name = pathlib.Path(reference).name
            dest = libraries / name
            if name in copied:
                if copied[name] != original:
                    raise RuntimeError('Conflicting library name: ' + name)
                return name
            copied[name] = original
            shutil.copy2(original, dest)
            dest.chmod(0o755)
            references = dependencies(dest)
            # A dylib lists its own install name first.
            run('/usr/bin/install_name_tool', '-id', '@loader_path/' + name, str(dest))
            for dependency in references[1:]:
                if not system_library(dependency):
                    related = add_library(dependency)
                    run('/usr/bin/install_name_tool', '-change', dependency, '@loader_path/' + related, str(dest))
            run('/usr/bin/codesign', '--force', '--sign', '-', str(dest))
            return name

        for dependency in dependencies(main):
            if not system_library(dependency):
                name = add_library(dependency)
                run('/usr/bin/install_name_tool', '-change', dependency, '@loader_path/lib/' + name, str(main))
        main.chmod(0o755)
        run('/usr/bin/codesign', '--force', '--sign', '-', str(main))
        shutil.copytree(prefixes['ncurses'] / 'share' / 'terminfo', stage / 'terminfo', symlinks=False)
        shutil.copy2(source / 'COPYING', licenses / 'tmux-COPYING')
        for name, prefix in prefixes.items():
            for item in prefix.iterdir():
                if item.is_file() and re.match(r'^(licen[cs]e|copying|notice)', item.name, re.I):
                    shutil.copy2(item, licenses / (name + '-' + item.name))
        (stage / 'SOURCE.txt').write_text(f'tmux upstream: https://github.com/tmux/tmux/pull/5615\ncommit: {COMMIT}\narchitecture: {arch}\n' + '\n'.join(output('brew', 'list', '--versions', name) for name in prefixes) + '\n')
        for binary in [main, *libraries.iterdir()]:
            assert all(system_library(dep) or dep.startswith('@loader_path/') for dep in dependencies(binary)), binary
        print(output(str(main), '-V'))
        socket = stage / 'probe.socket'
        try:
            run(str(main), '-S', str(socket), '-f', '/dev/null', 'new-session', '-d', '/bin/sleep', '5', ';', 'set-option', '-s', 'extended-keys-format', 'kitty')
        finally:
            subprocess.run([str(main), '-S', str(socket), 'kill-server'], check=False)
        archive = destination / f'hjs-tmux-kitty-macos-{arch}-{COMMIT[:8]}.tar.gz'
        with tarfile.open(archive, 'w:gz') as tar:
            for item in sorted(stage.iterdir()):
                if item.name != 'probe.socket':
                    tar.add(item, arcname=item.name)
        print(archive)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('binary', type=pathlib.Path)
    parser.add_argument('source', type=pathlib.Path)
    parser.add_argument('destination', type=pathlib.Path)
    arguments = parser.parse_args()
    bundle(arguments.binary.resolve(), arguments.source.resolve(), arguments.destination.resolve())
