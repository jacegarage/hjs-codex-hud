import { RolloutReader } from './rollout.mjs';
import { environmentForProject, findSessionFile, titleForSession, verifySessionFile } from './system.mjs';
import { createHudReader } from './view-model.mjs';
import { watchPane } from './pane.mjs';

export function watch(control, options) {
    const read = createHudReader({
        title: id => titleForSession(control.home, id),
        config: cwd => environmentForProject(control.codex, cwd, control.home),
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
                return await read(reader.read());
            } catch (error) {
                if (error.code !== 'ENOENT') throw error;
                reader = undefined;
                sessionFile = undefined;
            }
        }
    }, { host: 'Codex', ...options });
}
