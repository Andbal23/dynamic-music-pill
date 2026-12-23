// Live picture of the pop-up player at the top of its settings page.
import { gettext as _ } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import Adw from 'gi://Adw';
import Pango from 'gi://Pango';

import {
    BLACK, WHITE, animate, createPicture, createText, drawAlbumArt, drawBars, drawWallpaper, fillRounded, roundedPath, showText,
} from './drawing.js';
import { readColors } from './pillPreview.js';

const HEIGHT = 236;
const POPUP_HEIGHT = 176;
const PAD = 18;
const ART = 72;
const SELECTOR = 30;

const KEYS = [
    'popup-show-vinyl', 'popup-vinyl-square', 'popup-vinyl-rotate', 'popup-vinyl-speed', 'popup-vinyl-shadow', 'popup-show-album-title',
    'show-hours-format', 'popup-enable-shadow', 'popup-follow-transparency', 'popup-follow-radius', 'popup-follow-custom-bg',
    'popup-follow-custom-text', 'popup-use-custom-width', 'popup-custom-width', 'popup-show-player-selector',
    'popup-player-selector-position', 'show-shuffle-loop', 'enable-custom-buttons', 'custom-button-1', 'custom-button-2',
    'popup-show-visualizer', 'popup-visualizer-bars', 'popup-visualizer-bar-width', 'popup-visualizer-height', 'visualizer-style',
    'use-custom-colors', 'custom-bg-color', 'custom-text-color', 'custom-vis-color', 'light-mode', 'enable-transparency',
    'transparency-strength', 'border-radius',
];

function readState(settings) {
    const on = key => settings.get_boolean(key);
    const colors = readColors(settings);
    const plain = { background: [0.33, 0.17, 0.22], text: WHITE };
    const custom = on('use-custom-colors');
    const button = key => on('enable-custom-buttons') && settings.get_string(key) !== 'none';
    return {
        background: custom && !on('popup-follow-custom-bg') ? plain.background : colors.background,
        text: custom && !on('popup-follow-custom-text') ? plain.text : colors.text,
        bars: colors.bars,
        alpha: on('popup-follow-transparency') && on('enable-transparency') ? settings.get_int('transparency-strength') / 100 : 1,
        radius: on('popup-follow-radius') ? settings.get_int('border-radius') : 24,
        shadow: on('popup-enable-shadow'),
        width: on('popup-use-custom-width') ? settings.get_int('popup-custom-width') : 360,
        art: on('popup-show-vinyl'),
        square: on('popup-vinyl-square'),
        artShadow: on('popup-vinyl-shadow'),
        speed: on('popup-vinyl-rotate') && !on('popup-vinyl-square') ? settings.get_int('popup-vinyl-speed') : 0,
        artist: on('popup-show-album-title') ? `${_('Artist')} • ${_('Album')}` : _('Artist'),
        times: on('show-hours-format') ? ['0:41:07', '1:12:30'] : ['41:07', '72:30'],
        visualizer: on('popup-show-visualizer') && settings.get_int('visualizer-style') > 0 ? {
            style: settings.get_int('visualizer-style'),
            bars: settings.get_int('popup-visualizer-bars'),
            barWidth: settings.get_int('popup-visualizer-bar-width'),
            height: Math.min(settings.get_int('popup-visualizer-height'), ART),
            gap: 2,
        } : null,
        selector: on('popup-show-player-selector') ? settings.get_int('popup-player-selector-position') : -1,
        buttons: [
            on('show-shuffle-loop') && 'shuffle', button('custom-button-1') && 'custom', 'previous', 'play', 'next',
            button('custom-button-2') && 'custom', on('show-shuffle-loop') && 'loop',
        ].filter(Boolean),
    };
}

function triangle(cr, x, y, size, direction) {
    cr.moveTo(x - direction * size * 0.4, y - size / 2);
    cr.lineTo(x + direction * size * 0.5, y);
    cr.lineTo(x - direction * size * 0.4, y + size / 2);
    cr.closePath();
    cr.fill();
}

function drawButton(cr, kind, x, y, color) {
    cr.setSourceRGBA(...color, kind === 'play' ? 0.18 : 0.1);
    cr.arc(x, y, kind === 'play' ? 19 : 14, 0, Math.PI * 2);
    cr.fill();
    cr.setSourceRGBA(...color, 0.95);
    cr.setLineWidth(2);
    if (kind === 'play') {
        cr.rectangle(x - 5, y - 7, 4, 14);
        cr.rectangle(x + 2, y - 7, 4, 14);
        cr.fill();
    } else if (kind === 'previous' || kind === 'next') {
        const direction = kind === 'next' ? 1 : -1;
        triangle(cr, x - direction, y, 10, direction);
        cr.rectangle(x + direction * 5 - 1, y - 5, 2, 10);
        cr.fill();
    } else if (kind === 'shuffle') {
        cr.moveTo(x - 5, y - 4);
        cr.lineTo(x + 5, y + 4);
        cr.moveTo(x - 5, y + 4);
        cr.lineTo(x + 5, y - 4);
        cr.stroke();
    } else if (kind === 'loop') {
        cr.arc(x, y, 5, 0.4, Math.PI * 1.8);
        cr.stroke();
    } else {
        cr.rectangle(x - 5, y - 1, 10, 2);
        cr.rectangle(x - 1, y - 5, 2, 10);
        cr.fill();
    }
}

function drawArt(cr, state, x, y, seconds) {
    const radius = state.square ? 12 : ART / 2;
    if (state.artShadow) {
        for (let spread = 6; spread > 0; spread -= 2)
            fillRounded(cr, x - spread, y - spread + 3, ART + spread * 2, ART + spread * 2, radius + spread, BLACK, 0.1);
    }
    cr.save();
    cr.translate(x + ART / 2, y + ART / 2);
    cr.rotate(seconds * state.speed * 0.1);
    drawAlbumArt(cr, -ART / 2, -ART / 2, ART, radius);
    if (!state.square) {
        cr.setSourceRGBA(...BLACK, 0.55);
        cr.arc(0, 0, 7, 0, Math.PI * 2);
        cr.fill();
    }
    cr.restore();
}

function drawSelector(cr, state, x, y, width) {
    const vertical = state.selector > 1;
    const length = 3 * 26 - 6;
    const startX = [x + (width - length) / 2, x + (width - length) / 2, x + 10, x + width - 30][state.selector];
    const startY = [y + 10, y + POPUP_HEIGHT - 28, y + (POPUP_HEIGHT - length) / 2, y + (POPUP_HEIGHT - length) / 2][state.selector];
    for (let i = 0; i < 3; i++)
        fillRounded(cr, startX + (vertical ? 0 : i * 26), startY + (vertical ? i * 26 : 0), 20, 20, 6, state.text, i ? 0.25 : 0.7);
}

function drawPopup(cr, state, x, y, width, seconds) {
    if (state.shadow) {
        for (let spread = 14; spread > 0; spread -= 2)
            fillRounded(cr, x - spread, y - spread + 4, width + spread * 2, POPUP_HEIGHT + spread * 2, state.radius + spread, BLACK, 0.05);
    }
    fillRounded(cr, x, y, width, POPUP_HEIGHT, state.radius, state.background, state.alpha);
    if (state.selector >= 0) drawSelector(cr, state, x, y, width);

    cr.save();
    roundedPath(cr, x, y, width, POPUP_HEIGHT, state.radius);
    cr.clip();
    const inset = [state.selector === 2 ? SELECTOR : 0, state.selector === 3 ? SELECTOR : 0];
    const left = x + PAD + inset[0];
    const right = x + width - PAD - inset[1];
    const top = y + 12 + ([SELECTOR / 2, -SELECTOR / 2][state.selector] ?? 0);

    let textLeft = left;
    let textRight = right;
    if (state.art) {
        drawArt(cr, state, left, top, seconds);
        textLeft += ART + 14;
    }
    if (state.visualizer) {
        const { bars, barWidth, gap } = state.visualizer;
        const shown = Math.min(bars, Math.max(2, Math.floor((right - textLeft) * 0.5 / (barWidth + gap))));
        textRight -= shown * (barWidth + gap);
        drawBars(cr, textRight, top + ART / 2, { ...state.visualizer, bars: shown }, seconds, state.bars, 0.95);
        textRight -= 10;
    }
    const space = Math.max(0, textRight - textLeft);
    showText(cr, createText(cr, _('Title'), { px: 17, weight: Pango.Weight.ULTRABOLD, width: space }), textLeft, top + 14, state.text);
    showText(cr, createText(cr, state.artist, { px: 13, width: space }), textLeft, top + 38, state.text, 0.7);

    const barY = top + ART + 18;
    const [start, end] = state.times.map(text => createText(cr, text, { px: 10 }));
    const [startWidth, textHeight] = start.get_pixel_size();
    const [endWidth] = end.get_pixel_size();
    showText(cr, start, left, barY - textHeight / 2, state.text, 0.7);
    showText(cr, end, right - endWidth, barY - textHeight / 2, state.text, 0.7);
    const barLeft = left + startWidth + 8;
    const barWidth = right - endWidth - 8 - barLeft;
    fillRounded(cr, barLeft, barY - 2, barWidth, 4, 2, state.text, 0.2);
    fillRounded(cr, barLeft, barY - 2, barWidth * 0.57, 4, 2, state.text, 0.9);

    const step = Math.min(44, (right - left) / state.buttons.length);
    const middle = (left + right) / 2;
    state.buttons.forEach((kind, i) =>
        drawButton(cr, kind, middle + (i - (state.buttons.length - 1) / 2) * step, top + ART + 54, state.text));
    cr.restore();
}

export function createPopupPreview(settings) {
    let state = readState(settings);
    let seconds = 0;
    const area = createPicture({
        height: HEIGHT,
        label: _('Preview of the pop-up with the current settings'),
        draw: (cr, areaWidth) => {
            roundedPath(cr, 0, 0, areaWidth, HEIGHT, 12);
            cr.clip();
            drawWallpaper(cr, 0, 0, areaWidth, HEIGHT, 0);
            const width = Math.min(state.width, areaWidth - 32);
            drawPopup(cr, state, (areaWidth - width) / 2, (HEIGHT - POPUP_HEIGHT) / 2, width, seconds);
        },
    });
    const sync = () => {
        state = readState(settings);
        area.queue_draw();
    };
    KEYS.forEach(key => settings.connect(`changed::${key}`, sync));
    animate(area, now => {
        seconds = now;
        area.queue_draw();
    });

    const group = new Adw.PreferencesGroup();
    group.add(area);
    return group;
}
