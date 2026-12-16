import { buildRows } from './layout.mjs';
import { paint } from './terminal.mjs';

// Only the independent pane owns the terminal. An embedded status line cannot move the cursor.
export function renderHud(data, { columns, rows, theme, now, ansi, graphics = false, embedded = false }) {
    const lines = buildRows(data, { columns, theme, now, embedded });
    const visible = rows ? lines.slice(0, rows) : lines;
    return paint(visible, { columns, rows, theme, graphics: !embedded && graphics, ansi });
}
