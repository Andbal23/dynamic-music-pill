// Top bar support on multiple monitors.
// GNOME Shell only has a panel on the primary monitor. For the other monitors we
// reuse the panel of another extension (Dash to Panel, Multi Monitor Bar, ...)
// and, when there is none, we create our own bar.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const BOXES = { 1: '_leftBox', 2: '_centerBox', 3: '_rightBox' };
const ALIGN = {
    1: Clutter.ActorAlign.START,
    2: Clutter.ActorAlign.CENTER,
    3: Clutter.ActorAlign.END,
};

const _ownBars = new Map(); // monitor index -> { bar, box }

// Returns Map(monitor index -> panel) with every panel that already exists
function _findPanels() {
    const panels = new Map();
    let mainIndex = Main.layoutManager.primaryIndex;

    const dtp = global.dashToPanel?.panels;
    if (dtp?.length) {
        for (const p of dtp) {
            const index = p.monitor?.index;
            if (index === undefined) continue;
            if (!p.isStandalone) mainIndex = index;
            else if (p.panel) panels.set(index, p.panel);
        }
    }
    panels.set(mainIndex, Main.panel);

    const visit = (actor, depth) => {
        if (actor !== Main.panel && actor._leftBox && actor._centerBox && actor._rightBox) {
            const index = actor.monitorIndex ?? Main.layoutManager.findIndexForActor(actor);
            if (index >= 0 && !panels.has(index) && actor.visible)
                panels.set(index, actor);
            return;
        }
        if (depth < 3)
            actor.get_children().forEach(child => visit(child, depth + 1));
    };
    Main.layoutManager.uiGroup.get_children().forEach(actor => visit(actor, 1));

    return panels;
}

function _destroyOwnBar(index) {
    const entry = _ownBars.get(index);
    if (!entry) return;
    _ownBars.delete(index);
    // Detach the pills first, so they are not destroyed together with the bar
    entry.box.get_children().forEach(child => entry.box.remove_child(child));
    Main.layoutManager.removeChrome(entry.bar);
    entry.bar.destroy();
}

function _getOwnBar(index, target) {
    const monitor = Main.layoutManager.monitors[index];
    if (!monitor) return null;

    let entry = _ownBars.get(index);
    if (!entry) {
        const bar = new St.Widget({
            name: 'panel',
            reactive: true,
            layout_manager: new Clutter.BinLayout(),
        });
        const box = new St.BoxLayout({ x_expand: true, y_expand: true });
        bar.add_child(box);
        Main.layoutManager.addChrome(bar, { affectsStruts: true, trackFullscreen: true });
        entry = { bar, box };
        _ownBars.set(index, entry);
    }

    entry.bar.set_position(monitor.x, monitor.y);
    entry.bar.set_size(monitor.width, Main.panel.height);
    entry.box.x_align = ALIGN[target];
    return entry.box;
}

// mode: 0 = main monitor only, 1 = all monitors, 2 = secondary monitors only
export function getPanelContainers(target, mode) {
    const mainBox = Main.panel[BOXES[target]];
    const monitors = Main.layoutManager.monitors;
    if (mode === 0 || monitors.length < 2) return [mainBox];

    const panels = _findPanels();
    const secondary = [];
    for (let index = 0; index < monitors.length; index++) {
        const panel = panels.get(index);
        if (panel === Main.panel) continue;
        const box = panel ? panel[BOXES[target]] : _getOwnBar(index, target);
        if (box) secondary.push(box);
    }

    if (mode === 2 && secondary.length > 0) return secondary;
    return [mainBox, ...secondary];
}

// Remove the bars that are no longer in use
export function pruneOwnBars(containers = []) {
    for (const [index, entry] of [..._ownBars]) {
        if (!containers.includes(entry.box))
            _destroyOwnBar(index);
    }
}
