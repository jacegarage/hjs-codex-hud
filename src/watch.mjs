import { hostname } from 'node:os';
import { RolloutReader } from './rollout.mjs';
import { environmentForProject, findSessionFile, titleForSession, verifySessionFile } from './system.mjs';
import { createHudReader } from './view-model.mjs';
import { watchPane } from './pane.mjs';

export function watch(control, options) {
    const read = createHudReader({
        title: id => titleForSession(control.home, id),
        config: (cwd, data) => environmentForProject(control.codex, cwd, control.home, { startup: data.startup }),
    });
    let sessionFile;
    let reader;
    return watchPane(control, async () => {
        const detected = control.sessionId
            ? sessionFile ?? verifySessionFile(control.transcript, control.home, control.sessionId)
                ?? await findSessionFile(control.pid, control.home, control.sessionId)
            : await findSessionFile(control.pid, control.home);
        if (detected && sessionFile !== detected) {
            sessionFile = detected;
            reader = new RolloutReader(sessionFile);
        }
        if (reader) {
            try {
                const data = reader.read();
                return await read(data.model ? data : {
                    ...data, startup: true, cwd: data.cwd ?? control.cwd, hostname: hostname(),
                });
            } catch (error) {
                if (error.code !== 'ENOENT') throw error;
                reader = undefined;
                sessionFile = undefined;
            }
        }
        return read({ host: 'Codex', cwd: control.cwd, startup: true, hostname: hostname(),
            turn: '等待会话日志' });
    }, { host: 'Codex', ...options });
}
