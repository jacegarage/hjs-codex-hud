#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { version } from '../src/cli.mjs';
import { launchClaude } from '../src/claude-pane.mjs';

const args = process.argv.slice(2);
if (args.length === 1 && ['--version','-V'].includes(args[0])) {
    console.log(version);
} else if (args.length === 1 && ['--help','-h'].includes(args[0])) {
    console.log('ccx [Claude Code 参数]  在独立窗格显示 HUD。无法分屏时回到内嵌。');
} else {
    try {
        process.exitCode = await launchClaude(fileURLToPath(new URL('./cchud.mjs',import.meta.url)),args);
    } catch (error) {
        console.error('ccx: '+error.message);
        process.exitCode = 1;
    }
}
