import { toViewModel } from './view-model.mjs';

// A stable preview with invented project and session information.
export function demoSession() {
    const now = new Date(2026, 0, 7, 12, 25);
    return {
        now,
        data: toViewModel({
            cwd: '/example/atlas',
            title: '为示例项目整理会话状态和进度条',
            model: 'gpt-5.1',
            effort: 'medium',
            turn: 'idle',
            approval: 'on-request',
            sandbox: 'workspace-write',
            reviewer: 'auto_review',
            planLabel: 'ChatGPT Plus',
            context: 32,
            windows: new Map([[10080, { used: 41, reset: new Date(2026, 0, 10, 21, 50) }]]),
            completedTools: [['读取项目文档', 4]],
            started: new Date(2026, 0, 7, 12, 1),
            lastReply: new Date(now.getTime() - 18_000),
            tokens: { total_tokens: 38_600, input_tokens: 31_000, cached_input_tokens: 27_000, output_tokens: 7_600 },
        }, {
            git: { branch: 'main', counts: {} },
            memory: { percent: 54, used: 17 * 2 ** 30, total: 32 * 2 ** 30 },
            config: { instructions: 2, mcp: 4 },
        }),
    };
}
