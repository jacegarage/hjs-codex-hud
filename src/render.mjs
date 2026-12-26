import { buildRows } from './layout.mjs';
import { paint, textWidth } from './terminal.mjs';

// Only the independent pane owns the terminal. An embedded status line cannot move the cursor.
export function renderHud(vm, { columns, rows, theme, now, ansi, graphics = false, embedded = false, inlineImages = false }) {
    const lines = buildRows(vm, { columns, theme, now });
    const visible = rows ? lines.slice(0, rows) : lines;
    if (rows && lines.length > rows && vm.activity.claude) {
        const count = lines.length-rows+1;
        const short = '另 '+count+' 行';
        const full = short+' · 放大窗格或用 claude 查看内嵌详情';
        const text = textWidth(full)<=columns ? full : short;
        visible[rows-1] = [{text,width:textWidth(text),color:theme.warning}];
    }
    return paint(visible, { columns, rows, theme, graphics: !embedded && graphics, inlineImages: embedded && inlineImages && ansi, ansi });
}
