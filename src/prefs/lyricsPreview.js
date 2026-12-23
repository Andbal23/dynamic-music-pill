// Shows how the lyrics settings change the text on the pill.
import { gettext as _ } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

import { animate, createPicture, createText, drawAlbumArt, drawBars, drawWallpaper, fillRounded, showText } from './drawing.js';
import { readColors } from './pillPreview.js';

const HEIGHT = 116;
const PILL_HEIGHT = 56;
const PILL_WIDTH = 440;
const LINE_SECONDS = 3.2;
const KEYS = [
    'enable-lyrics', 'pill-enable-word-level', 'lyric-fade-enable', 'lyric-fade-duration', 'light-mode', 'use-custom-colors',
    'custom-bg-color', 'custom-text-color', 'custom-vis-color',
];

export function createLyricsPreview(settings) {
    let seconds = 0;
    const lyrics = [_('The words light up one by one'), _('while the song is playing')];
    const note = new Gtk.Label({ wrap: true, css_classes: ['dim-label', 'caption'], margin_top: 8 });

    const area = createPicture({
        height: HEIGHT,
        label: _('Preview of the lyrics on the pill'),
        draw: (cr, areaWidth) => {
            const colors = readColors(settings);
            const width = Math.min(PILL_WIDTH, areaWidth - 32);
            const x = (areaWidth - width) / 2;
            const y = (HEIGHT - PILL_HEIGHT) / 2;
            drawWallpaper(cr, 0, 0, areaWidth, HEIGHT, 12);
            fillRounded(cr, x, y, width, PILL_HEIGHT, 22, colors.background);
            drawAlbumArt(cr, x + 10, y + 7, 42, 14);
            drawBars(cr, x + width - 36, HEIGHT / 2, { style: 2, bars: 5, barWidth: 3, height: 26 }, seconds, colors.bars);

            const left = x + 64;
            const space = width - 64 - 48;
            const bold = { px: 14.7, weight: Pango.Weight.ULTRABOLD, width: space };
            if (!settings.get_boolean('enable-lyrics')) {
                showText(cr, createText(cr, _('Title'), bold), left, y + 9, colors.text);
                showText(cr, createText(cr, _('Artist'), { px: 12, width: space }), left, y + 29, colors.text, 0.7);
                return;
            }

            const time = seconds % LINE_SECONDS;
            const layout = createText(cr, lyrics[Math.floor(seconds / LINE_SECONDS) % lyrics.length], bold);
            const [textWidth, textHeight] = layout.get_pixel_size();
            const textY = HEIGHT / 2 - textHeight / 2;
            const fade = settings.get_boolean('lyric-fade-enable')
                ? Math.min(1, time * 1000 / settings.get_int('lyric-fade-duration')) : 1;
            if (!settings.get_boolean('pill-enable-word-level')) {
                showText(cr, layout, left, textY, colors.text, fade);
                return;
            }
            showText(cr, layout, left, textY, colors.text, 0.4 * fade);
            cr.save();
            cr.rectangle(left, y, textWidth * Math.min(1, time / (LINE_SECONDS * 0.85)), PILL_HEIGHT);
            cr.clip();
            showText(cr, layout, left, textY, colors.text, fade);
            cr.restore();
        },
    });

    const sync = () => {
        note.label = settings.get_boolean('enable-lyrics') ? '' : _('Lyrics are off on the pill. The pop-up still shows them.');
        note.visible = note.label !== '';
        area.queue_draw();
    };
    KEYS.forEach(key => settings.connect(`changed::${key}`, sync));
    sync();
    animate(area, now => {
        seconds = now;
        area.queue_draw();
    });

    const group = new Adw.PreferencesGroup();
    group.add(area);
    group.add(note);
    return group;
}
