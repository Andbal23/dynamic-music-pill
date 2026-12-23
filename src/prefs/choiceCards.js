// A settings row whose options are pictures instead of a drop-down list.
import { gettext as _ } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

import {
    BLACK, WHITE, accentColor, animate, createPicture, createText, drawAlbumArt, drawBars, drawWallpaper, fillRounded, roundedPath,
    showText,
} from './drawing.js';

const RING = 4;
const CARD_HEIGHT = 84;
const CARD_MIN_WIDTH = 50;
const PILL_COLOR = [0.24, 0.13, 0.2];

// choices: [{ value, label, draw(cr, width, height, seconds) }]
export function createCardRow({ title, subtitle, choices, getValue, setValue, animated = false }) {
    const row = new Adw.PreferencesRow({ title, activatable: false, focusable: false });
    const box = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL, spacing: 2, margin_top: 12, margin_bottom: 12, margin_start: 12, margin_end: 12,
    });
    box.append(new Gtk.Label({ label: title, xalign: 0, wrap: true }));
    box.append(new Gtk.Label({ label: subtitle, xalign: 0, wrap: true, css_classes: ['dim-label', 'caption'] }));

    const cards = new Gtk.Box({ spacing: 6, homogeneous: true, margin_top: 8 });
    const buttons = new Map();
    let first = null;
    for (const { value, label, draw } of choices) {
        const picture = createPicture({
            width: CARD_MIN_WIDTH,
            height: CARD_HEIGHT,
            draw: (cr, width, height) => {
                cr.save();
                roundedPath(cr, RING, RING, width - RING * 2, height - RING * 2, 8);
                cr.clip();
                cr.translate(RING, RING);
                draw(cr, width - RING * 2, height - RING * 2, picture.seconds);
                cr.restore();
                if (!button.active) return;
                roundedPath(cr, 1.5, 1.5, width - 3, height - 3, 9.5);
                cr.setSourceRGB(...accentColor());
                cr.setLineWidth(3);
                cr.stroke();
            },
        });
        picture.seconds = 1;
        if (animated) {
            animate(picture, seconds => {
                picture.seconds = seconds;
                picture.queue_draw();
            });
        }
        const content = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 6 });
        const caption = new Gtk.Label({ label, wrap: true, wrap_mode: Pango.WrapMode.WORD_CHAR, justify: Gtk.Justification.CENTER });
        content.append(picture);
        content.append(caption);

        const button = new Gtk.ToggleButton({ child: content, group: first, css_classes: ['flat', 'music-pill-card'] });
        button.update_property([Gtk.AccessibleProperty.LABEL], [label]);
        first ??= button;
        button.connect('toggled', () => {
            caption.set_css_classes(button.active ? ['accent'] : []);
            picture.queue_draw();
            if (button.active && getValue() !== value) setValue(value);
        });
        buttons.set(value, button);
        cards.append(button);
    }
    box.append(cards);
    row.set_child(box);

    row.sync = () => {
        const button = buttons.get(getValue());
        if (button) button.active = true;
    };
    row.redraw = () => {
        for (const button of buttons.values()) button.child.get_first_child().queue_draw();
    };
    row.sync();
    return row;
}

export function createIntCardRow(settings, { key, ...options }) {
    const row = createCardRow({
        ...options,
        getValue: () => settings.get_int(key),
        setValue: value => settings.set_int(key, value),
    });
    settings.connect(`changed::${key}`, row.sync);
    return row;
}

// A pill with two lines of text, where the line being configured is bright and the other is only a stub
function drawLinePill(text, isTop) {
    return (cr, width, height) => {
        const pillHeight = 40;
        const y = (height - pillHeight) / 2;
        drawWallpaper(cr, 0, 0, width, height, 8);
        fillRounded(cr, 5, y, width - 10, pillHeight, 11, PILL_COLOR);
        drawAlbumArt(cr, 11, y + 8, 24, 6);
        const x = 41;
        const space = width - x - 11;
        const textY = y + (isTop ? 6 : 19);
        fillRounded(cr, x, isTop ? y + 26 : y + 10, space * 0.55, 4, 2, WHITE, 0.25);
        if (text) showText(cr, createText(cr, text, { px: 11, weight: Pango.Weight.BOLD, width: space }), x, textY, WHITE);
    };
}

export function createTopLineRow(settings) {
    const labels = [_('Title'), _('Album'), _('Title \u2022 Album')];
    return createIntCardRow(settings, {
        key: 'pill-top-line',
        title: _('First Line of Text'),
        subtitle: _('Shows the title when the player reports no album'),
        choices: labels.map((label, value) => ({ value, label, draw: drawLinePill(label, true) })),
    });
}

// "Nothing" is the show-artist switch, the other cards are pill-bottom-line
export function createBottomLineRow(settings) {
    const NOTHING = -1;
    const labels = [_('Artist'), _('Album'), _('Artist \u2022 Album')];
    const choices = labels.map((label, value) => ({ value, label, draw: drawLinePill(label, false) }));
    choices.push({ value: NOTHING, label: _('Nothing'), draw: drawLinePill('', false) });
    const row = createCardRow({
        title: _('Second Line of Text'),
        subtitle: _('Shows the artist when the player reports no album'),
        choices,
        getValue: () => settings.get_boolean('show-artist') ? settings.get_int('pill-bottom-line') : NOTHING,
        setValue: value => {
            if (value !== NOTHING) settings.set_int('pill-bottom-line', value);
            settings.set_boolean('show-artist', value !== NOTHING);
        },
    });
    settings.connect('changed::show-artist', row.sync);
    settings.connect('changed::pill-bottom-line', row.sync);
    return row;
}

// A small screen with a top bar and a dock. target is where the pill is, null for a screen without it.
function drawScreen(cr, x, y, width, height, target) {
    const bar = 8;
    const dockWidth = width * 0.62;
    const dockX = x + (width - dockWidth) / 2;
    const dockY = y + height - 13;
    drawWallpaper(cr, x, y, width, height, 6);
    fillRounded(cr, x, y, width, bar, 3, BLACK, 0.7);
    fillRounded(cr, dockX, dockY, dockWidth, 10, 4, BLACK, 0.5);

    const pillWidth = width * 0.27;
    const pillX = [dockX + (dockWidth - pillWidth) / 2, x + 3, x + (width - pillWidth) / 2, x + width - pillWidth - 3][target];
    for (let i = 0; i < 6; i++) {
        const tileX = dockX + 3 + i * (dockWidth - 6) / 6;
        if (target !== 0 || tileX + 5 < pillX || tileX > pillX + pillWidth)
            fillRounded(cr, tileX, dockY + 2.5, 5, 5, 1.5, WHITE, 0.45);
    }
    if (target !== null) fillRounded(cr, pillX, target === 0 ? dockY + 1.5 : y + 1, pillWidth, target === 0 ? 7 : 6, 3, accentColor());
}

export function createTargetRow(settings) {
    const labels = [_('Dock'), _('Panel: Left Box'), _('Panel: Center Box'), _('Panel: Right Box')];
    return createIntCardRow(settings, {
        key: 'target-container',
        title: _('Container Target'),
        subtitle: _('Select which UI element should host the music pill'),
        choices: labels.map((label, value) => ({ value, label, draw: (cr, w, h) => drawScreen(cr, 0, 0, w, h, value) })),
    });
}

// The GNOME top bar and Dash to Panel on one screen
export function createPanelHostRow(settings) {
    const labels = [_('GNOME Top Bar'), 'Dash to Panel'];
    const draw = value => (cr, width, height) => {
        const target = settings.get_int('target-container');
        const pillWidth = width * 0.24;
        const pillX = [3, 3, (width - pillWidth) / 2, width - pillWidth - 3][target];
        drawWallpaper(cr, 0, 0, width, height, 6);
        fillRounded(cr, 0, 0, width, 9, 0, BLACK, 0.7);
        fillRounded(cr, 0, height - 13, width, 13, 0, BLACK, 0.7);
        for (let i = 0; i < 4; i++) {
            const tileX = width * 0.3 + i * 10;
            if (value === 0 || tileX + 6 < pillX || tileX > pillX + pillWidth)
                fillRounded(cr, tileX, height - 9.5, 6, 6, 1.5, WHITE, 0.45);
        }
        fillRounded(cr, pillX, value ? height - 11 : 1, pillWidth, value ? 9 : 7, 4, accentColor());
    };
    const row = createIntCardRow(settings, {
        key: 'panel-host',
        title: _('Panel to Use'),
        subtitle: _('When Dash to Panel keeps the GNOME top bar on the same monitor'),
        choices: labels.map((label, value) => ({ value, label, draw: draw(value) })),
    });
    const sync = () => {
        row.visible = settings.get_int('target-container') > 0;
        row.redraw();
    };
    settings.connect('changed::target-container', sync);
    sync();
    return row;
}

export function createMonitorsRow(settings) {
    const labels = [_('Main Monitor Only'), _('All Monitors'), _('Secondary Monitors Only')];
    const draw = value => (cr, width, height) => {
        const target = settings.get_int('target-container');
        cr.setSourceRGBA(...BLACK, 0.12);
        cr.paint();
        const main = width * 0.56;
        const second = width - main - 4;
        drawScreen(cr, 4, 6, main - 6, height - 12, value === 2 ? null : target);
        drawScreen(cr, main + 2, height * 0.24, second - 2, height * 0.76 - 6, value === 0 ? null : target);
    };
    const row = createIntCardRow(settings, {
        key: 'dock-monitors',
        title: _('Multiple Monitors'),
        subtitle: _('Which monitors show the pill (dock or top bar)'),
        choices: labels.map((label, value) => ({ value, label, draw: draw(value) })),
    });
    settings.connect('changed::target-container', row.redraw);
    return row;
}

export function createAlignmentRow(settings) {
    const labels = [_('Manual Index'), _('First (Start)'), _('Center'), _('Last (End)')];
    const ICONS = 4;
    const draw = value => (cr, width, height) => {
        const position = [Math.min(settings.get_int('dock-position'), ICONS), 0, ICONS / 2, ICONS][value];
        const gap = 3;
        const pillWidth = width * 0.32;
        const tile = Math.min(14, (width - 12 - pillWidth - gap * ICONS) / ICONS);
        const total = pillWidth + (tile + gap) * ICONS;
        const barHeight = tile + 10;
        const y = (height - barHeight) / 2;
        let x = (width - total) / 2;
        drawWallpaper(cr, 0, 0, width, height, 8);
        fillRounded(cr, x - 5, y, total + 10, barHeight, 6, BLACK, 0.5);
        for (let i = 0; i <= ICONS; i++) {
            const isPill = i === position;
            const itemWidth = isPill ? pillWidth : tile;
            fillRounded(cr, x, y + 5, itemWidth, tile, isPill ? tile / 2 : 3, isPill ? accentColor() : WHITE, isPill ? 1 : 0.45);
            x += itemWidth + gap;
        }
    };
    const row = createIntCardRow(settings, {
        key: 'position-mode',
        title: _('Alignment Preset'),
        subtitle: _('How the widget aligns relative to other items'),
        choices: labels.map((label, value) => ({ value, label, draw: draw(value) })),
    });
    settings.connect('changed::dock-position', row.redraw);
    return row;
}

export function createVisualizerRow(settings) {
    const labels = [_('Off (Disabled)'), _('Wave (Smooth)'), _('Beat (Jumpy)'), _('Real-Time (Cava needed)')];
    const draw = style => (cr, width, height, seconds) => {
        drawWallpaper(cr, 0, 0, width, height, 8);
        const bars = { style, bars: 5, barWidth: 4, height: 30, gap: 4 };
        const x = (width - 36) / 2;
        if (style) drawBars(cr, x, height / 2, bars, seconds, WHITE, 0.95);
        else fillRounded(cr, x, height / 2 - 1.5, 36, 3, 1.5, WHITE, 0.35);
    };
    return createIntCardRow(settings, {
        key: 'visualizer-style',
        title: _('Visualizer Animation'),
        subtitle: _('Select the style of the audio reaction bars'),
        animated: true,
        choices: labels.map((label, value) => ({ value, label, draw: draw(value) })),
    });
}
