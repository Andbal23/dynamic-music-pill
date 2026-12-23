// Top bar support on multiple monitors.
// GNOME Shell only has a panel on the primary monitor. For the other monitors we
// reuse the panel of another extension (Dash to Panel, Multi Monitor Bar, ...)
// and, when there is none, we create our own bar.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const BOXES = { 1: '_leftBox', 2: '_centerBox', 3: '_rightBox' };
// Simple Desktop's own panels use the same names without the underscore
const _getBox = (panel, target) => panel[BOXES[target]] ?? panel[BOXES[target].slice(1)];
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
        if (actor._simpleTaskbarPanelBox === 'dock') return;
        if (actor !== Main.panel && [1, 2, 3].every(target => _getBox(actor, target))) {
            const index = actor.monitorIndex ?? actor.get_parent()._simpleTaskbarMonitorIndex ?? Main.layoutManager.findIndexForActor(actor);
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
    // A vertical main panel is as tall as the monitor, so use its thickness
    entry.bar.set_size(monitor.width, Math.min(Main.panel.width, Main.panel.height));
    entry.box.x_align = ALIGN[target];
    return entry.box;
}

// Dash to Panel adds its own panel to the main monitor when it is set to keep the GNOME top bar
function _getDashToPanelBox(target) {
    const own = global.dashToPanel?.panels?.find(p =>
        p.isStandalone && p.monitor?.index === Main.layoutManager.primaryIndex);
    return own?.panel ? _getBox(own.panel, target) : null;
}

// mode: 0 = main monitor only, 1 = all monitors, 2 = secondary monitors only
export function getPanelContainers(target, mode, preferDashToPanel = false) {
    const mainBox = (preferDashToPanel && _getDashToPanelBox(target)) || Main.panel[BOXES[target]];
    const monitors = Main.layoutManager.monitors;
    if (mode === 0 || monitors.length < 2) return [mainBox];

    const panels = _findPanels();
    const secondary = [];
    for (let index = 0; index < monitors.length; index++) {
        const panel = panels.get(index);
        if (panel === Main.panel) continue;
        const box = panel ? _getBox(panel, target) : _getOwnBar(index, target);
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
