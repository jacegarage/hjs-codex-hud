// A stable preview with invented project and session information.
export function demoSession() {
    const now = new Date(2026, 0, 7, 12, 25);
    return {
        now,
        data: {
            cwd: '/example/atlas',
            title: '为示例项目整理会话状态和进度条',
            model: 'gpt-5.1',
            effort: 'medium',
            git: { branch: 'main', counts: {} },
            turn: 'idle',
            approval: 'on-request',
            sandbox: 'workspace-write',
            reviewer: 'auto_review',
            planLabel: 'ChatGPT Plus',
            context: 32,
            windows: new Map([[10080, { used: 41, reset: new Date(2026, 0, 10, 21, 50) }]]),
            cacheHit: 87.1,
            memory: { percent: 54, used: 17 * 2 ** 30, total: 32 * 2 ** 30 },
            config: { instructions: 2, mcp: 4 },
            completedTools: [['读取项目文档', 4]],
            started: new Date(2026, 0, 7, 12, 1),
            lastReply: new Date(now.getTime() - 18_000),
            tokens: { total_tokens: 38_600, input_tokens: 31_000, cached_input_tokens: 27_000, output_tokens: 7_600 },
        },
    };
}

// Sample follows the statusLine protocol. The CLI adapter handles previews and live input alike.
export function demoAntigravity() {
    return {
        model: { display_name: 'Gemini', effort: 'high' },
        conversation_title: '核对新版本的发布清单',
        cwd: '/example/atlas', plan_tier: 'Pro', cycle_mode: 'plan',
        context_window: { used_percentage: 31, total_input_tokens: 12800, total_output_tokens: 3400 },
        agent_state: 'tool_use', sandbox: { enabled: true }, task_count: 2,
        subagents: [{ status: 'running' }], artifact_count: 3,
        quota: {
            'gemini-5h': { remaining_fraction: 0.75, reset_in_seconds: 5400 },
            'gemini-weekly': { remaining_fraction: 0.90, reset_in_seconds: 172800 },
        },
    };
}
