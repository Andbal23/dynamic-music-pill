// Live picture of the pill at the top of the settings pages. It follows the same size and text rules as uiMusicPill.js.
import { gettext as _ } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

import {
    BLACK, WHITE, animate, createPicture, createText, drawAlbumArt, drawBars, drawWallpaper, fillRounded, roundedPath, showText,
} from './drawing.js';

const HEIGHT = 156;
const MARGIN = 16;
const PT = 4 / 3;
const ART_COLOR = [0.55, 0.28, 0.36];
const DARK_TEXT = [0.11, 0.11, 0.12];
const SCROLL_SPEED = 28;
const SCROLL_GAP = 40;
const SCROLL_DELAY = 1.5;

const KEYS = [
    'target-container', 'panel-host', 'show-album-art', 'pill-top-line', 'pill-bottom-line', 'show-artist', 'inline-artist', 'hide-text',
    'scroll-text', 'scroll-on-hover-only', 'pill-dynamic-width', 'pill-width', 'pill-height', 'dock-art-size',
    'panel-pill-width', 'panel-pill-height', 'panel-art-size', 'edge-margin', 'border-radius', 'show-pill-border',
    'light-mode', 'use-custom-colors', 'custom-bg-color', 'custom-text-color', 'custom-vis-color', 'enable-transparency',
    'transparency-strength', 'transparency-art', 'transparency-text', 'transparency-vis', 'enable-shadow', 'shadow-opacity',
    'shadow-blur', 'visualizer-style', 'visualizer-bars', 'visualizer-bar-width', 'visualizer-height', 'visualizer-padding',
];

function parseRgb(text, fallback) {
    return [0, 1, 2].map(i => {
        const channel = parseInt(text.split(',')[i]);
        return (isNaN(channel) ? fallback : channel) / 255;
    });
}

export function readColors(settings) {
    if (settings.get_boolean('use-custom-colors')) {
        return {
            background: parseRgb(settings.get_string('custom-bg-color'), 40),
            text: parseRgb(settings.get_string('custom-text-color'), 255),
            bars: parseRgb(settings.get_string('custom-vis-color'), 255),
            outline: WHITE,
        };
    }
    if (settings.get_boolean('light-mode')) {
        return {
            background: ART_COLOR.map(c => 0.97 * 0.72 + c * 0.28),
            text: DARK_TEXT,
            bars: ART_COLOR.map(c => c * 0.55),
            outline: BLACK,
        };
    }
    return { background: ART_COLOR.map(c => c * 0.6), text: WHITE, bars: ART_COLOR.map(c => Math.min(1, c * 1.7)), outline: WHITE };
}

function readLines(settings, thin) {
    const title = _('A Song Title That Is Quite Long');
    const artist = _('Artist');
    const album = _('Album');
    const pick = (mode, base) => [base, album, `${base} • ${album}`][mode] ?? base;
    const top = pick(settings.get_int('pill-top-line'), title);
    const wanted = pick(settings.get_int('pill-bottom-line'), artist);
    const bottom = wanted === top ? artist : wanted;

    if (!settings.get_boolean('show-artist')) return { top, bottom: '', note: '' };
    if (!thin) return { top, bottom, note: '' };
    if (settings.get_boolean('inline-artist'))
        return { top: `${top} • ${bottom}`, bottom: '', note: _('The pill is too thin for two lines, so they are joined into one.') };
    return { top, bottom: '', note: _('The pill is too thin for two lines, so the second line is hidden.') };
}

function readState(settings) {
    const target = settings.get_int('target-container');
    const inPanel = target > 0;
    const prefix = inPanel ? 'panel-pill' : 'pill';
    const height = settings.get_int(`${prefix}-height`);
    const maxWidth = settings.get_int(`${prefix}-width`);
    const inner = height - (settings.get_boolean('show-pill-border') ? 2 : 0);
    const padY = inPanel ? 0 : Math.max(2, Math.min(8, Math.floor(height / 10)));
    const contentHeight = Math.max(10, height - padY * 2);
    const hideText = settings.get_boolean('hide-text');
    const dynamic = settings.get_boolean('pill-dynamic-width');
    const style = settings.get_int('visualizer-style');
    const transparent = settings.get_boolean('enable-transparency');
    const strength = settings.get_int('transparency-strength') / 100;
    const alphaOf = key => transparent && settings.get_boolean(key) ? strength : 1;

    return {
        target, inPanel, height, maxWidth, hideText, dynamic,
        lines: readLines(settings, inner < (inPanel ? 30 : 46)),
        padX: settings.get_int('edge-margin'),
        gap: hideText ? 6 : settings.get_int('visualizer-padding'),
        artSize: settings.get_boolean('show-album-art')
            ? Math.min(settings.get_int(inPanel ? 'panel-art-size' : 'dock-art-size'), contentHeight) : 0,
        artRadius: Math.max(4, settings.get_int('border-radius') - padY),
        radius: settings.get_int('border-radius'),
        border: settings.get_boolean('show-pill-border'),
        titlePx: (inPanel ? 10 : 11) * PT,
        artistPx: (inPanel ? 8 : 9) * PT,
        colors: readColors(settings),
        alpha: {
            background: transparent ? strength : 1,
            art: alphaOf('transparency-art'),
            text: alphaOf('transparency-text'),
            bars: alphaOf('transparency-vis'),
        },
        shadow: settings.get_boolean('enable-shadow')
            ? { opacity: settings.get_int('shadow-opacity') / 100, blur: settings.get_int('shadow-blur') } : null,
        visualizer: style === 0 || (maxWidth < 220 && !hideText && !dynamic) ? null : {
            style,
            bars: settings.get_int('visualizer-bars'),
            barWidth: settings.get_int('visualizer-bar-width'),
            height: Math.min(settings.get_int('visualizer-height'), contentHeight),
            gap: 2,
        },
        scroll: settings.get_boolean('scroll-text'),
        scrollOnHover: settings.get_boolean('scroll-on-hover-only'),
    };
}

const barsWidth = v => v ? v.bars * (v.barWidth + v.gap) - v.gap : 0;

function measurePill(cr, state) {
    const top = createText(cr, state.lines.top, { px: state.titlePx, weight: Pango.Weight.ULTRABOLD });
    const bottom = state.lines.bottom ? createText(cr, state.lines.bottom, { px: state.artistPx, weight: Pango.Weight.MEDIUM }) : null;
    const textWidth = Math.max(top.get_pixel_size()[0], bottom?.get_pixel_size()[0] ?? 0);
    const fixed = state.padX * 2 + state.artSize + barsWidth(state.visualizer) +
        (state.artSize ? state.gap : 0) + (state.visualizer ? state.gap : 0);

    if (state.hideText) return { top, bottom, width: Math.max(fixed - (state.visualizer ? 0 : state.gap), state.height) };
    if (!state.dynamic) return { top, bottom, width: state.maxWidth };
    return { top, bottom, width: Math.min(Math.max(fixed + textWidth + 12, 120), state.maxWidth) };
}

export function drawTextLine(cr, layout, x, y, width, color, alpha, offset) {
    const [textWidth] = layout.get_pixel_size();
    if (textWidth <= width) {
        showText(cr, layout, x, y, color, alpha);
        return;
    }
    if (offset === null) {
        layout.set_width(Math.floor(width * Pango.SCALE));
        layout.set_ellipsize(Pango.EllipsizeMode.END);
        showText(cr, layout, x, y, color, alpha);
        return;
    }
    const loop = textWidth + SCROLL_GAP;
    const shift = offset % loop;
    showText(cr, layout, x - shift, y, color, alpha);
    showText(cr, layout, x - shift + loop, y, color, alpha);
}

function drawPill(cr, state, { top, bottom }, x, y, width, seconds, scrollOffset) {
    const { colors, alpha, height, visualizer } = state;
    if (state.shadow) {
        for (let spread = state.shadow.blur / 2; spread > 0; spread -= 2)
            fillRounded(cr, x - spread, y - spread + 2, width + spread * 2, height + spread * 2, state.radius + spread, BLACK, state.shadow.opacity * 0.08);
    }
    fillRounded(cr, x, y, width, height, state.radius, colors.background, alpha.background);
    if (state.border) {
        roundedPath(cr, x + 0.5, y + 0.5, width - 1, height - 1, state.radius);
        cr.setSourceRGBA(...colors.outline, 0.2);
        cr.setLineWidth(1);
        cr.stroke();
    }

    cr.save();
    roundedPath(cr, x, y, width, height, state.radius);
    cr.clip();
    const centerY = y + height / 2;
    let left = x + state.padX;
    let right = x + width - state.padX;
    if (state.artSize) {
        drawAlbumArt(cr, left, centerY - state.artSize / 2, state.artSize, state.artRadius, alpha.art);
        left += state.artSize + state.gap;
    }
    if (visualizer) {
        right -= barsWidth(visualizer);
        drawBars(cr, right, centerY, visualizer, seconds, colors.bars, alpha.bars);
        right -= state.gap;
    }
    if (!state.hideText && right > left) {
        cr.rectangle(left, y, right - left, height);
        cr.clip();
        const topHeight = top.get_pixel_size()[1];
        const textHeight = topHeight + (bottom ? bottom.get_pixel_size()[1] : 0);
        const textY = Math.round(centerY - textHeight / 2);
        drawTextLine(cr, top, left, textY, right - left, colors.text, alpha.text, scrollOffset);
        if (bottom)
            drawTextLine(cr, bottom, left, textY + topHeight, right - left, colors.text, 0.7 * alpha.text, scrollOffset);
    }
    cr.restore();
}

function drawDock(cr, state, areaWidth, pillWidth) {
    const pad = 8;
    const height = state.height + pad * 2;
    const y = HEIGHT - height - 12;
    const tile = Math.min(40, state.height - 4);
    const tiles = Math.max(0, Math.min(3, Math.floor((areaWidth - pillWidth - pad * 4) / 2 / (tile + pad))));
    const side = tiles * (tile + pad);
    const width = pillWidth + pad * 2 + side * 2;
    const x = (areaWidth - width) / 2;
    fillRounded(cr, x, y, width, height, 18, BLACK, 0.4);
    for (let i = 0; i < tiles; i++) {
        const tileY = y + (height - tile) / 2;
        fillRounded(cr, x + pad + i * (tile + pad), tileY, tile, tile, tile * 0.26, WHITE, 0.2);
        fillRounded(cr, x + width - (i + 1) * (tile + pad), tileY, tile, tile, tile * 0.26, WHITE, 0.2);
    }
    return { x: x + pad + side, y: y + pad };
}

function drawPanel(cr, state, areaWidth, pillWidth, atBottom) {
    const height = state.height + 4;
    const top = atBottom ? HEIGHT - height : 0;
    cr.rectangle(0, top, areaWidth, height);
    cr.setSourceRGBA(...BLACK, 0.75);
    cr.fill();
    const slots = [MARGIN, (areaWidth - pillWidth) / 2, areaWidth - pillWidth - MARGIN];
    const x = slots[state.target - 1];
    [[MARGIN, 36], [areaWidth / 2 - 30, 60], [areaWidth - MARGIN - 48, 48]].forEach(([stubX, stubWidth], slot) => {
        if (slot !== state.target - 1 && (stubX + stubWidth < x - 8 || stubX > x + pillWidth + 8))
            fillRounded(cr, stubX, top + height / 2 - 3, stubWidth, 6, 3, WHITE, 0.4);
    });
    return { x, y: top + 2 };
}

export function createPillPreview(settings, hasDashToPanel = false) {
    let state = readState(settings);
    let seconds = 0;
    let scrollStart = 0;
    let hovered = false;
    let shown = null;

    const note = new Gtk.Label({ wrap: true, css_classes: ['dim-label', 'caption'], margin_top: 8 });
    const area = createPicture({
        height: HEIGHT,
        label: _('Preview of the music pill with the current settings'),
        draw: (cr, areaWidth) => {
            roundedPath(cr, 0, 0, areaWidth, HEIGHT, 12);
            cr.clip();
            drawWallpaper(cr, 0, 0, areaWidth, HEIGHT, 0);

            const measured = measurePill(cr, state);
            const target = Math.min(measured.width, areaWidth - MARGIN * 2 - 16);
            const moving = shown !== null && area.get_settings().gtk_enable_animations && Math.abs(target - shown) > 0.5;
            shown = moving ? shown + (target - shown) * 0.25 : target;

            const atBottom = hasDashToPanel && settings.get_int('panel-host') === 1;
            const { x, y } = state.inPanel ? drawPanel(cr, state, areaWidth, shown, atBottom) : drawDock(cr, state, areaWidth, shown);
            const scrolls = state.scroll && (!state.scrollOnHover || hovered);
            const offset = scrolls ? Math.max(0, seconds - scrollStart - SCROLL_DELAY) * SCROLL_SPEED : null;
            drawPill(cr, state, measured, x, y, shown, seconds, offset);
        },
    });

    const motion = new Gtk.EventControllerMotion();
    const setHovered = value => {
        hovered = value;
        scrollStart = seconds;
        area.queue_draw();
    };
    motion.connect('enter', () => setHovered(true));
    motion.connect('leave', () => setHovered(false));
    area.add_controller(motion);

    const sync = () => {
        state = readState(settings);
        scrollStart = seconds;
        note.label = state.hideText ? '' : state.lines.note;
        note.visible = note.label !== '';
        area.queue_draw();
    };
    KEYS.forEach(key => settings.connect(`changed::${key}`, sync));
    sync();

    animate(area, now => {
        if (!seconds) scrollStart = now;
        seconds = now;
        area.queue_draw();
    });

    const group = new Adw.PreferencesGroup();
    group.add(area);
    group.add(note);
    return group;
}
