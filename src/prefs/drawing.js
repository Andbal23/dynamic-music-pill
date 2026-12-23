// Small Cairo helpers shared by the pictures of the settings window.
import Adw from 'gi://Adw';
import Cairo from 'cairo';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';

export const WHITE = [1, 1, 1];
export const BLACK = [0, 0, 0];

const WALLPAPER = [[0.2, 0.26, 0.48], [0.46, 0.33, 0.58]];
const ALBUM_ART = [[0.98, 0.62, 0.3], [0.66, 0.2, 0.52]];
const FRAME_US = 33000;

export function accentColor() {
    const { red, green, blue } = Adw.StyleManager.get_default().get_accent_color_rgba();
    return [red, green, blue];
}

export function roundedPath(cr, x, y, width, height, radius) {
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));
    cr.newSubPath();
    cr.arc(x + width - r, y + r, r, -Math.PI / 2, 0);
    cr.arc(x + width - r, y + height - r, r, 0, Math.PI / 2);
    cr.arc(x + r, y + height - r, r, Math.PI / 2, Math.PI);
    cr.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    cr.closePath();
}

export function fillRounded(cr, x, y, width, height, radius, color, alpha = 1) {
    roundedPath(cr, x, y, width, height, radius);
    cr.setSourceRGBA(...color, alpha);
    cr.fill();
}

function fillGradient(cr, x, y, width, height, radius, [start, end], alpha = 1) {
    const gradient = new Cairo.LinearGradient(x, y, x + width, y + height);
    gradient.addColorStopRGBA(0, ...start, alpha);
    gradient.addColorStopRGBA(1, ...end, alpha);
    roundedPath(cr, x, y, width, height, radius);
    cr.setSource(gradient);
    cr.fill();
}

export function drawWallpaper(cr, x, y, width, height, radius) {
    fillGradient(cr, x, y, width, height, radius, WALLPAPER);
}

export function drawAlbumArt(cr, x, y, size, radius, alpha = 1) {
    fillGradient(cr, x, y, size, size, radius, ALBUM_ART, alpha);
    cr.setSourceRGBA(...WHITE, 0.9 * alpha);
    cr.arc(x + size * 0.4, y + size * 0.68, size * 0.11, 0, Math.PI * 2);
    cr.fill();
    cr.rectangle(x + size * 0.46, y + size * 0.28, size * 0.05, size * 0.4);
    cr.rectangle(x + size * 0.46, y + size * 0.28, size * 0.2, size * 0.09);
    cr.fill();
}

export function createText(cr, text, { px, weight = Pango.Weight.NORMAL, width = -1 }) {
    const layout = PangoCairo.create_layout(cr);
    const font = Pango.FontDescription.from_string('Sans');
    font.set_absolute_size(px * Pango.SCALE);
    font.set_weight(weight);
    layout.set_font_description(font);
    layout.set_single_paragraph_mode(true);
    layout.set_text(text, -1);
    if (width >= 0) {
        layout.set_width(Math.floor(width * Pango.SCALE));
        layout.set_ellipsize(Pango.EllipsizeMode.END);
    }
    return layout;
}

export function showText(cr, layout, x, y, color, alpha = 1) {
    cr.setSourceRGBA(...color, alpha);
    cr.moveTo(x, y);
    PangoCairo.show_layout(cr, layout);
}

// style: 1 = wave, 2 = beat, 3 = real-time. Returns 0..1.
export function barLevel(style, index, seconds) {
    if (style === 1) return 0.55 + 0.4 * Math.sin(seconds * 4 - index * 0.9);
    const speed = style === 2 ? 7 : 4.3;
    const swing = Math.sin(seconds * speed + index * 2.4) * Math.sin(seconds * speed * 0.37 + index * 1.3);
    return 0.2 + 0.8 * Math.abs(swing);
}

export function drawBars(cr, x, centerY, { style, bars, barWidth, height, gap = 2 }, seconds, color, alpha = 1) {
    for (let i = 0; i < bars; i++) {
        const barHeight = Math.max(barWidth, height * barLevel(style, i, seconds));
        fillRounded(cr, x + i * (barWidth + gap), centerY - barHeight / 2, barWidth, barHeight, barWidth / 2, color, alpha);
    }
}

export function createPicture({ width = -1, height, label = null, draw }) {
    const area = new Gtk.DrawingArea({
        content_height: height,
        hexpand: true,
        accessible_role: label ? Gtk.AccessibleRole.IMG : Gtk.AccessibleRole.PRESENTATION,
    });
    if (width > 0) area.content_width = width;
    if (label) area.update_property([Gtk.AccessibleProperty.LABEL], [label]);
    area.set_draw_func((_area, cr, w, h) => {
        draw(cr, w, h);
        cr.$dispose();
    });
    return area;
}

// Calls step(seconds) about 30 times a second while the widget is on screen and animations are enabled in the system.
export function animate(widget, step) {
    let last = 0;
    widget.add_tick_callback((_widget, clock) => {
        const now = clock.get_frame_time();
        if (now - last >= FRAME_US && widget.get_settings().gtk_enable_animations) {
            last = now;
            step(now / GLib.USEC_PER_SEC);
        }
        return GLib.SOURCE_CONTINUE;
    });
}
