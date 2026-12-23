// Settings window with a sidebar: one short page per topic, and a search that finds rows on every page.
import { gettext as _ } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

function navigationRow(title, iconName, subtitle = '') {
    const box = new Gtk.Box({ spacing: 12 });
    box.append(new Gtk.Image({ icon_name: iconName }));
    const text = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, valign: Gtk.Align.CENTER });
    text.append(new Gtk.Label({ label: title, xalign: 0, wrap: true }));
    if (subtitle) text.append(new Gtk.Label({ label: subtitle, xalign: 0, wrap: true, css_classes: ['dim-label', 'caption'] }));
    box.append(text);
    return new Gtk.ListBoxRow({ child: box });
}

function findRows(widget, rows = []) {
    if (widget instanceof Adw.PreferencesRow && widget.title) rows.push(widget);
    for (let child = widget.get_first_child(); child; child = child.get_next_sibling()) findRows(child, rows);
    return rows;
}

// Row titles are markup, the labels in the sidebar are not
function plainTitle(row) {
    if (!row.use_markup) return row.title;
    const [, , text] = Pango.parse_markup(row.title, -1, '\0');
    return text;
}

const CARD_STYLE = `
.music-pill-card, .music-pill-card:checked, .music-pill-card:active { background: none; box-shadow: none; padding: 4px; border-radius: 14px; }
.music-pill-card:hover { background: alpha(currentColor, 0.06); }
.music-pill-card label { font-weight: normal; }
`;

export class SettingsLayout {
    constructor(window) {
        this._window = window;
        this._pages = [];
        this._results = [];

        const style = new Gtk.CssProvider();
        style.load_from_string(CARD_STYLE);
        Gtk.StyleContext.add_provider_for_display(window.get_display(), style, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);

        this._pageList = new Gtk.ListBox({ css_classes: ['navigation-sidebar'] });
        this._pageList.connect('row-activated', (_list, row) => this._show(this._pages[row.get_index()]));
        this._resultList = new Gtk.ListBox({ css_classes: ['navigation-sidebar'], selection_mode: Gtk.SelectionMode.NONE });
        this._resultList.connect('row-activated', (_list, row) => this._openResult(this._results[row.get_index()]));
        this._resultList.set_placeholder(new Gtk.Label({ label: _('No Results Found'), margin_top: 24, css_classes: ['dim-label'] }));

        this._lists = new Gtk.Stack({ vhomogeneous: false });
        this._lists.add_child(this._pageList);
        this._lists.add_child(this._resultList);

        this._search = new Gtk.SearchEntry({ hexpand: true, placeholder_text: _('Search') });
        this._search.set_key_capture_widget(window);
        this._search.connect('search-changed', () => this._updateSearch());

        const sidebar = new Adw.ToolbarView({
            content: new Gtk.ScrolledWindow({ child: this._lists, hscrollbar_policy: Gtk.PolicyType.NEVER, vexpand: true }),
        });
        sidebar.add_top_bar(new Adw.HeaderBar());
        sidebar.add_top_bar(new Adw.Clamp({ child: this._search, margin_start: 8, margin_end: 8, margin_bottom: 6 }));

        this._stack = new Gtk.Stack({ transition_type: Gtk.StackTransitionType.CROSSFADE });
        const content = new Adw.ToolbarView({ content: this._stack });
        content.add_top_bar(new Adw.HeaderBar());
        this._contentPage = new Adw.NavigationPage({ title: '-', child: content });

        this._splitView = new Adw.NavigationSplitView({
            sidebar: new Adw.NavigationPage({ title: window.title || 'Dynamic Music Pill', child: sidebar }),
            content: this._contentPage,
            min_sidebar_width: 210,
            max_sidebar_width: 260,
        });
        this._toasts = new Adw.ToastOverlay({ child: this._splitView });

        const breakpoint = new Adw.Breakpoint({ condition: Adw.BreakpointCondition.parse('max-width: 620sp') });
        breakpoint.add_setter(this._splitView, 'collapsed', true);
        window.add_breakpoint(breakpoint);
    }

    addPage(page) {
        this._pages.push(page);
        this._stack.add_child(page);
        this._pageList.append(navigationRow(page.title, page.icon_name));
    }

    addToast(toast) {
        this._toasts.add_toast(toast);
    }

    attach() {
        // GNOME expects at least one regular page in the window
        this._window.add(new Adw.PreferencesPage());
        this._window.content = this._toasts;
        this._show(this._pages[0]);
        this._splitView.show_content = false;
    }

    _show(page) {
        this._stack.visible_child = page;
        this._contentPage.title = page.title;
        this._pageList.select_row(this._pageList.get_row_at_index(this._pages.indexOf(page)));
        this._splitView.show_content = true;
    }

    _updateSearch() {
        const query = this._search.text.trim().toLowerCase();
        this._lists.visible_child = query ? this._resultList : this._pageList;
        if (!query) return;

        this._results = this._pages.flatMap(page => findRows(page)
            .filter(row => `${row.title} ${row.subtitle ?? ''}`.toLowerCase().includes(query))
            // An expander row contains a second row with its own title
            .filter((row, i, rows) => i === 0 || row.title !== rows[i - 1].title)
            .map(row => ({ page, row })));
        this._resultList.remove_all();
        for (const { page, row } of this._results) {
            this._resultList.append(navigationRow(plainTitle(row), page.icon_name, page.title));
        }
    }

    _openResult({ page, row }) {
        this._show(page);
        for (let parent = row.get_parent(); parent; parent = parent.get_parent()) {
            if (parent instanceof Adw.ExpanderRow) parent.expanded = true;
        }
        GLib.timeout_add_once(GLib.PRIORITY_DEFAULT, 250, () => {
            if (row.get_mapped()) row.child_focus(Gtk.DirectionType.TAB_FORWARD);
        });
    }
}
