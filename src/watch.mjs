import { RolloutReader } from './rollout.mjs';
import { environmentForProject, findSessionFile, titleForSession, verifySessionFile } from './system.mjs';
import { gitForSession, memoryForHost } from './host.mjs';
import { watchPane } from './pane.mjs';

class HostData {
    config = {};

    async read(data, control) {
        const now = Date.now();
        if (this.cwd !== data.cwd) {
            this.cwd = data.cwd;
            this.config = {};
            this.configAt = 0;
            this.gitAt = 0;
        }
        if (this.id !== data.id) {
            this.id = data.id;
            this.title = undefined;
            this.titleAt = 0;
            this.gitAt = 0;
        }
        if (data.cwd && !this.pending && now >= (this.configAt ?? 0)) {
            const cwd = data.cwd;
            this.configAt = now + 60_000;
            this.pending = environmentForProject(control.codex, cwd, control.home).then(config => {
                if (this.cwd === cwd) this.config = config;
            }).catch(() => {}).finally(() => {
                this.pending = undefined;
            });
        }
        if (now >= (this.gitAt ?? 0)) {
            this.gitAt = now + 5000;
            this.git = await gitForSession(data);
        }
        if (now >= (this.titleAt ?? 0)) {
            this.titleAt = now + 5000;
            this.title = await titleForSession(control.home, data.id);
        }
        return { ...data, title: this.title, git: this.git, config: this.config, memory: await memoryForHost() };
    }
}

export function watch(control, options) {
    const probes = new HostData();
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
                return await probes.read(reader.read(), control);
            } catch (error) {
                if (error.code !== 'ENOENT') throw error;
                reader = undefined;
                sessionFile = undefined;
            }
        }
    }, { host: 'Codex', ...options });
}
