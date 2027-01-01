import { ExtensionPreferences, gettext as _ } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import GLib from 'gi://GLib';
import Gdk from 'gi://Gdk';
import { createLyricsPreview } from './src/prefs/lyricsPreview.js';
import { createPillPreview } from './src/prefs/pillPreview.js';
import { createPopupPreview } from './src/prefs/popupPreview.js';
import { SettingsLayout } from './src/prefs/settingsLayout.js';
import {
    createAlignmentRow, createBottomLineRow, createMonitorsRow, createPanelHostRow, createTargetRow, createTopLineRow, createVisualizerRow,
} from './src/prefs/choiceCards.js';

const PREFS_KEYS = [
    'scroll-text', 'scroll-on-hover-only', 'freeze-scroll-on-pause', 'show-album-art', 'enable-shadow', 'hide-default-player',
    'shadow-blur', 'shadow-opacity', 'pill-width', 'panel-pill-width',
    'pill-height', 'panel-pill-height', 'vertical-offset', 'horizontal-offset',
    'pill-margin-start', 'pill-margin-end',
    'position-mode', 'dock-position', 'target-container', 'dock-monitors', 'panel-host', 'enable-gamemode',
    'visualizer-style', 'border-radius', 'enable-transparency', 'transparency-strength',
    'transparency-art', 'transparency-text', 'transparency-vis', 'enable-scroll-animation', 'invert-scroll-animation',
    'enable-scroll-controls', 'action-left-click', 'action-middle-click',
    'action-right-click', 'action-double-click', 'dock-art-size', 'panel-art-size',
    'popup-enable-shadow', 'popup-follow-transparency', 'popup-follow-radius',
    'popup-vinyl-rotate', 'visualizer-padding', 'scroll-action', 'volume-scroll-target', 'popup-vinyl-square', 'popup-vinyl-shadow',
    'popup-show-vinyl', 'show-shuffle-loop', 'use-custom-colors', 'custom-bg-color',
    'custom-text-color', 'custom-vis-color', 'tablet-mode', 'pill-controls-position', 'inline-artist', 'show-artist', 'pill-top-line', 'pill-bottom-line', 'pill-dynamic-width',
    'popup-use-custom-width', 'popup-custom-width', 'player-filter-mode', 'player-filter-list', 'hide-text',
    'fallback-art-path', 'popup-show-visualizer', 'popup-hide-pill-visualizer', 'compatibility-delay',
    'popup-follow-custom-bg', 'popup-follow-custom-text', 'action-hover', 'hover-delay', 'selected-player-bus',
    'popup-show-player-selector', 'hide-auto-smart-selection', 'popup-player-selector-position', 'show-pill-border', 'invert-scroll-direction', 'always-show-pill', 'popup-hide-on-leave',
    'popup-vertical-offset', 'popup-horizontal-offset',
    'visualizer-bars', 'enable-lyrics', 'pill-enable-word-level', 'lyrics-language-preference',
    'lyrics-sources', 'lyrics-prefer-word-level', 'local-lyrics-folder', 'lyrics-cache-revision',
    'app-name-mapping', 'lyric-fade-enable', 'lyric-fade-duration', 'visualizer-bar-width', 'visualizer-height',
    'popup-visualizer-bars', 'popup-visualizer-bar-width', 'popup-visualizer-height', 'edge-margin', 'popup-vinyl-speed', 'sync-accent-color',
    'enable-custom-buttons', 'custom-button-1', 'custom-button-2', 'show-in-playlists', 'enable-playlist-suggestions', 'playback-history', 'has-seen-first-hint',
    'show-hours-format', 'popup-show-album-title', 'popup-keep-dock-visible',
    'enable-blur-pill', 'enable-blur-popup', 'blur-blend-color', 'blur-sigma', 'light-mode',
    'bms-follow-pipeline',
];

const CHANGELOG_ENTRIES = [
    {
        version: '2.0.2',
        subtitle: 'Custom Pop-up Color Fix & Translation Updates',
        expanded: true,
        notes: 'Bug Fixes & Other Changes:\n' +
            '• Fixed custom pop-up subpage and player selector colors replacing zero RGB channels (such as pure red text or a pure black background) with white or dark gray (#230).\n' +
            '• Updated 14 translations from Weblate (Arabic, Chinese Simplified, French, German, Indonesian, Italian, Portuguese (Brazil), Russian, Spanish, Swedish, Tamil, Turkish, Ukrainian, Vietnamese).',
    },
    {
        version: '2.0.1',
        subtitle: 'Dash to Panel Next to the GNOME Top Bar',
        expanded: false,
        notes: 'New Features:\n' +
            '• Panel to Use (#162): When Dash to Panel keeps the GNOME top bar on the same monitor, choose which of the two shows the pill.',
    },
    {
        version: '2.0',
        subtitle: 'New Settings Window, Lyrics Sources & Album Name in the Pill',
        expanded: false,
        notes: 'New Features:\n' +
            '• New Settings Window: A sidebar with search, live previews, and pictures to choose the text lines, position, monitors, ' +
            'alignment and visualizer from.\n' +
            '• Lyrics Sources (#223): Turn each online lyrics source on or off and set the order they are used in, ' +
            'see which ones often have word-by-word lyrics, and choose whether word-by-word lyrics may override that ' +
            'order. NetEase and Genius are available as optional extra sources.\n' +
            '• Lyrics without timing no longer pretend to follow the song: they are shown as plain text you can scroll.\n' +
            '• Album Name in the Pill (#185): Choose what the two lines of text show, for example the album above the artist.\n\n' +
            'Bug Fixes & Other Changes:\n' +
            '• Fixed GNOME Shell using a full CPU core and freezing when Cava stopped, for example after the sound server restarted.\n' +
            '• Fixed word-by-word lyrics from LRCLib being split into one line per word, and showing up as line-by-line only.\n' +
            '• Changing a lyrics setting while a search is still running no longer lets the older result win.\n' +
            '• Spotify stays connected after a network error, a timeout or a screen lock, and playlist indexing respects rate limits.\n' +
            '• Pills on secondary monitors now use Simple Desktop panels instead of adding a second bar.\n' +
            '• Simple Taskbar is now called Simple Desktop (#222).',
    },
    {
        version: '1.8',
        subtitle: 'Multi-Monitor Top Bar, Optional Spotify Playlist Buttons & RTL/Dock Fixes',
        expanded: false,
        notes: 'New Features:\n' +
            '• Multi-Monitor Top Bar Support (#218): Top bar targets (Left / Center / Right) now support Main, All, ' +
            'or Secondary monitors, reusing panels from Dash to Panel / Multi Monitor Bar or creating a minimal top ' +
            'bar when none exists.\n' +
            '• Optional Spotify Playlist Buttons (#220): Added opt-in "Add to Playlist (+)" (with smart playlist ' +
            'suggestions, Liked Songs, and "In:" indicator) and "Play a Playlist" custom pop-up buttons plus a mouse ' +
            'action via Spotify Web API (OAuth PKCE).\n' +
            '• Keep Dock Visible Toggle (#213): Added "Keep Dock Visible When Open" setting in Pop-up Appearance and prevented top-bar pills from forcing Dash-to-Dock intellihide open.\n\n' +
            'Bug Fixes:\n' +
            '• Fixed Arabic / RTL lyrics and titles clipping at the wrong end and scrolling backwards (#216).\n' +
            '• Fixed Clutter stage measurement log errors at login, unlock, and dock rebuild when resetting pill width (#217).',
    },
    {
        version: '1.7.4',
        subtitle: 'Dynamic Pill Width Smoothness & Centered Alignment Fix',
        expanded: false,
        notes: 'Improvements & Bug Fixes:\n' +
            '• Fixed title and artist labels shifting off-center when using centered alignment with dynamic pill width.\n' +
            '• Improved dynamic pill width resize smoothness and prevented backdrop/dock size transitions from jumping ahead of the pill during rapid track changes.',
    },
    {
        version: '1.7.3',
        subtitle: 'History Caching, Cleanup & Circular Vinyl Fixes',
        expanded: false,
        notes: 'Bug Fixes & Performance:\n' +
            '• Deferred Recently Played row batching and asynchronously scaled cached thumbnails (112x112) after the ' +
            'subpage slide animation to eliminate opening lag and missing-file log errors.\n' +
            '• Fixed circular vinyl rotation startup recursion and ensured subpage async timers are cleaned up on destroy/disable.',
    },
    {
        version: '1.7.2',
        subtitle: 'Tray / Background Player Window Raise Fix',
        expanded: false,
        notes: 'Bug Fixes:\n' +
            '• Fixed opening a background or tray-minimized player (e.g. Audacious) via Open App restarting local playback ' +
            'or creating a duplicate playlist instead of raising the existing window (#209).',
    },
    {
        version: '1.7.1',
        subtitle: 'Volume Scroll & Display Scaling Text Fixes',
        expanded: false,
        notes: 'Bug Fixes:\n' +
            '• Fixed scroll-to-adjust-volume on the pill not working (#206).\n' +
            '• Fixed text misalignment and lyric scrolling issues on scaled / HiDPI displays (#207).\n\n' +
            'Translations:\n' +
            '• Added Arabic translation via Hosted Weblate (#205).',
    },
    {
        version: '1.7',
        subtitle: 'Local & Imported Lyrics, Dock Icon Stability, Independent Margins, Dhruva Dock & CPU Fixes',
        expanded: false,
        notes: 'New Features & Enhancements:\n' +
            '• Local & Imported Lyrics (#199): Automatic detection of sidecar .lrc, .ttml, and .txt files next to ' +
            'local audio tracks, an optional Local Lyrics Folder setting, and manual lyrics import & management in ' +
            'Preferences -> Lyrics plus a quick Import Lyrics button inside the pop-up Lyrics view.\n' +
            '• Embedded MPRIS Lyrics Support (#185, #198): Reads synced and plain lyrics directly from MPRIS ' +
            'xesam:asText metadata when provided by media players.\n' +
            '• Independent Pill Side Margins (#203): Added Start Margin (Left / Top) and End Margin (Right / Bottom) ' +
            'settings in Positioning to adjust spacing on each side of the pill independently.\n' +
            '• Pop-up Album Title & Horizontal Offset: Added Show Album Title (Artist \u2022 Album) and Horizontal ' +
            'Offset (X) controls in Pop-up Appearance.\n' +
            '• Dhruva Dock Support (#192): Added full integration with Dhruva Dock (dhruva@narkagni), including ' +
            'dynamic pill width relayout and autohide inhibit while the pop-up is open.\n\n' +
            'Improvements & Bug Fixes:\n' +
            '• Fixed Dock Icons & Separator Jumping (#203): Prevented Dash to Dock and GNOME Dash favorite icons and ' +
            'separator from shifting or scrambling order during workspace switches and app launches when the pill is ' +
            'placed at First, Center, or Manual Index.\n' +
            '• Dash to Dock v105+ Drag-and-Drop Fix (#187): Fixed icon drag-and-drop placeholder positioning around ' +
            'the music pill in horizontal and vertical docks.\n' +
            '• Lyrics Accuracy & Matching Overhaul (#185, #188, #194, #195, #196, #198): Added remix/live/acoustic ' +
            'version qualifier scoring, duration validation, explicit instrumental track detection, genuine vs AI ' +
            'word-sync prioritization, title-only fallback for YouTube channels, and removed deprecated BiniLyrics.\n' +
            '• TTML & Instrumental Break Polish (#187, #191): Improved TTML XML entity unescaping, word spacing, ' +
            'and automatic clearing of pill lyrics after a line\'s duration during instrumental breaks.\n' +
            '• Fixed Idle CPU Usage & Marquee Scrolling (#180, #189, #193): Eliminated ~10% idle CPU drain when ' +
            'paused or hidden, and fixed marquee text scrolling resetting or stopping when lyrics are enabled.\n' +
            '• Dynamic Blur Refinements (#183) & EGO Review Compliance: Improved Blur my Shell backdrop sync and ' +
            'hardened extension lifecycle and signal management.\n\n' +
            'Translations:\n' +
            '• Updated translations from Hosted Weblate (Italian, Indonesian, Vietnamese, Turkish).',
    },
    {
        version: '1.6',
        subtitle: 'Always-On Last Track & Quick Launch, Dynamic Width Default, Player Blur & Polish',
        expanded: false,
        notes: 'New Features & Enhancements:\n' +
            '• Always-On Mode with Last Played Music & Quick Launch: When Always-On mode is active and playback stops ' +
            'or the machine reboots, the pill remembers and displays the last played track (title, artist, album art, and ' +
            'adaptive color palette). Clicking the pill or Play button instantly reopens that browser, website (e.g. YouTube ' +
            'video), or desktop media player (Spotify, VLC, Amberol, etc.).\n' +
            '• Dynamic Pill Width Default: Pill width now dynamically adapts to track length and visualizer bars by default for a sleek, compact appearance.\n' +
            '• Player Selector Blur Integration: Connected the full native Blur my Shell dynamic backdrop to the Player Selector Menu, seamlessly matching pop-up blur, sigma, and tint settings.\n' +
            '• Pop-up Vertical Offset Setting: Added a dedicated setting to fine-tune the vertical offset of the expanded pop-up player for pixel-perfect placement.\n\n' +
            'Improvements & Bug Fixes:\n' +
            '• Visualizer Clipping & Centering in Vertical Docks: Visualizer bars now dynamically adjust bar width, gap, and horizontal alignment in left/right side docks, eliminating clipping.\n' +
            '• CAVA Frequency Resampling Refinements: Enhanced frequency distribution with combined average + peak ' +
            'resampling and high-frequency perceptual compensation for dynamic, full-spectrum bar activity.\n' +
            '• CAVA Visualizer Pause Freeze Fix: Audio spectrum now smoothly resets to flat baseline immediately on pause without requiring a mouse hover.\n' +
            '• Text Alignment & Squeezing Fix on Pop-up Close: Kept pill visualizer space reserved during pop-up open ' +
            'state, eliminating layout squish and premature text jumping between start and center.\n' +
            '• Text Fade & Scrolling Polish: Preserved continuous edge fade effects during scrolling, and eliminated ' +
            'delayed ellipsis popping and text jumping on track skips when scrolling text is disabled.\n' +
            '• Album Art Clamping: Clamped maximum album art dimensions in side docks to prevent layout overflows.\n' +
            '• NixOS & Multi-Distro Blur Detection Fix (#179): Added dynamic typelib environment scanning ' +
            '(`GI_TYPELIB_PATH`, NixOS system profiles, and runtime module checking) so dynamic blur works seamlessly across non-FHS distributions.\n' +
            '• Pop-up Cover Art & Text Polish: Unified cover art crossfading with the pill widget, eliminating flicker, delayed updates, and disposed widget errors on track skips.\n' +
            '• Smooth Vinyl Rotation: Enhanced vinyl record rotation with hardware FBO bilinear filtering, smooth ' +
            'spin-up and deceleration curves, and automatic spinning upon opening the pop-up player.\n' +
            '• Pill Lyrics Rhythm & Symmetrical Layout: Refined synced lyrics scrolling rhythm in the pill to match ' +
            'vocal pacing with ample ending reading time, and perfected symmetrical centering for Always-On mode.\n' +
            '• Memory & Lifecycle Stability: Hardened widget lifecycle teardown and disposal across all custom widgets for guaranteed leak-free operation.\n\n' +
            'Translations:\n' +
            '• Updated translations from Hosted Weblate, including 100% Brazilian Portuguese (#178).',
    },
    {
        version: '1.5.1',
        subtitle: 'Blur my Shell v76+ Pipeline Integration, Allocation Fix & Smooth Text Fade',
        expanded: false,
        notes: 'Improvements & Fixes:\n' +
            '• Blur my Shell v76+ Native Pipeline Integration: Full native support for Blur my Shell\'s modern Dual ' +
            'Kawase DynamicPipeline backend — no gnome-rounded-blur dependency required on modern BMS versions.\n' +
            '• Multi-Tier Blur Fallbacks: Automatic seamless 3-tier fallback architecture (BMS Dynamic Pipeline -> BMS + gnome-rounded-blur -> graceful fallback).\n' +
            '• Pipeline Following Option: New toggle to inherit Blur my Shell\'s exact configured blur pipelines, effects, and brightness for the panel pill and pop-up.\n' +
            '• Fixed Stage View Allocation Log Warnings: Eliminated \'needs an allocation\' log warnings during track transitions and pop-up open/close animations.\n' +
            '• Smoother Text Fade on Track Skip: Restored and tuned the song title & artist fade transition on track changes with a refined 600ms animation.\n' +
            '• Pop-up Stability & Skip Positioning Fix: Eliminated jitter, tremble, and unwanted horizontal repositioning when skipping tracks directly from the expanded pop-up player.',
    },
    {
        version: '1.5.0',
        subtitle: 'Dynamic Blur, Light Mode, Multi-Monitor & Simple Taskbar Support, Lyrics & UI Fixes',
        expanded: false,
        notes: 'New Features:\n' +
            '• Dynamic Gaussian Blur: Native Wayland blur behind the pill and pop-up via Blur my Shell & gnome-rounded-blur, with adjustable Blur Radius (Sigma) and Album Art Color tinting.\n' +
            '• Light Mode (#173): Bright pastel dynamic palette and frosted light glass with dark text and icons.\n' +
            '• Multi-Monitor Docks (#171) & Simple Taskbar Support (#172): Choose whether the pill appears on Main, ' +
            'All, or Secondary docks, plus full support for Simple Taskbar (simple-taskbar@sultech) dock placement.\n' +
            '• Custom Visualizer Color (#159): Independent custom color picker for the audio visualizer bars.\n' +
            '• Apple Music Lyrics Provider (#174): Replaced NetEase with Apple Music word-level karaoke provider and improved Firefox / YouTube / YouTube Music lyrics search & fallbacks.\n' +
            '• Scroll Animation Toggle & Player Minimize Toggle: Option to toggle the scroll jump animation, and ' +
            'clicking \'Open Player App\' now toggles minimize/restore when the player is already focused.\n\n' +
            'Bug Fixes:\n' +
            '• Eliminated pop-up open/close flicker and added smooth directional pivot animations.\n' +
            '• Fixed volume scroll feedback bar overflowing or jittering between 99% and 100% on short pills.\n' +
            '• Fixed dock/taskbar autohide while the expanded player pop-up or player selector is open, and hardened dock integration with safe fallback orientation.\n\n' +
            'Translations:\n' +
            '• Updated and compiled translations across all 18 supported languages (#170, #175).',
    },
    {
        version: '1.4.0',
        subtitle: 'GNOME 51 support',
        expanded: false,
        notes: 'New Features:\n' +
            '• GNOME 51 support\n' +
            '• Updated translations for all supported languages via Weblate.',
    },
    {
        version: '1.3.0',
        subtitle: 'Multi-Provider Word-Level Karaoke, Volume Scroll Fix & Shadow Customization',
        expanded: false,
        notes: 'New Features:\n' +
            '• Multi-Provider Word-Level Karaoke Lyrics: Integrated BetterLyrics and BiniLyrics API providers with TTML XML parsing.\n' +
            '• Spotify-Style Pop-up Karaoke: Real-time word-by-word karaoke highlighting with crisp 100% white bold sung words and active line scaling.\n' +
            '• Pill Word-Level Karaoke: Real-time stationary word-level karaoke highlighting in the main Pill, with a dedicated \'Word-level Karaoke in Pill\' toggle in Preferences.\n' +
            '• Volume Scroll Target Selector (#148): Added a setting to choose between controlling System Master Volume or Active Media App Volume when scrolling on the pill.\n' +
            '• Album Art Shadow Customization (#149): Added setting to show/hide the drop shadow behind the album art in the pop-up menu.\n' +
            '• LRCLib Cloudflare Fix: Custom User-Agent on lyrics requests to bypass HTTP 403 blocks.\n\n' +
            'Bug Fixes:\n' +
            '• Fixed Volume Scrolling (#148): Fixed stream.change_volume() Gvc method invocation for PulseAudio/Pipewire volume scrolling.\n' +
            '• Fixed Missing Album Art Shadow Blob: Immediately hide vinyl container and drop shadow when album art ' +
            'is unavailable (e.g. YouTube videos without thumbnails) to prevent layout shifts and dark shadow artifacts.\n' +
            '• Fixed pop-up play/pause button icon and player controls state when album art is disabled.\n' +
            '• Fixed empty shadow box and pop-up layout shift when turning off album art.\n' +
            '• Fixed seeker progress bar jumping to 0:00 when seeking with album art disabled.\n\n' +
            'Translations:\n' +
            '• Recompiled and updated all translation locales (.po / .mo) via Weblate.',
    },
    {
        version: '1.2.1',
        subtitle: 'Translation Updates',
        expanded: false,
        notes: 'Translations:\n' +
            '• Updated translations for all supported languages via Weblate.',
    },
    {
        version: '1.2.0',
        subtitle: 'New features & Bug Fixes',
        expanded: false,
        notes: 'New Features:\n' +
            '• Added a new toggle \'Show artist\'.\n' +
            '• Tablet mode buttons, new positions.\n' +
            '• Option to move the "media source" buttons to other placement.\n' +
            '• Add toggle to hide Auto (Smart Selection).\n' +
            '• Parallelize lyric fetching requests.\n' +
            '• Translations update.\n' +
            '• Add option to pause text scrolling when player is paused.\n\n' +
            'Bug Fixes:\n' +
            '• Artist name is cropped away in panel mode.\n' +
            '• The artist name and song title do not display correctly in the widget every time it starts up.',
    },
    {
        version: '1.1.0',
        subtitle: 'Custom Buttons & Bug Fixes',
        expanded: false,
        notes: 'New Features:\n' +
            '• Add a \'Scroll Action\' mode to fast-forward.\n' +
            '• Per-App Volume Control.\n' +
            '• Resotre original GNOME accent color after player is closed.\n\n' +
            'Bug Fixes:\n' +
            '• Lyrics view crash fix.\n' +
            '• Telegram crash fix.',
    },
    {
        version: '1.0.0',
        subtitle: 'Custom Buttons & Bug Fixes',
        expanded: false,
        notes: 'New Features:\n' +
            '• Custom Control Buttons: Add up to two extra buttons to the pop-up controls row. Each can be assigned ' +
            'to Volume, Seek Step, Audio Output, Sleep Timer, Playback Speed, or Recently Played history.\n' +
            '• First-Time Hint: A one-time tip in the pop-up suggests checking settings for more options (custom ' +
            'buttons, scroll actions, etc.). Dismissible with a click or via the settings button.\n' +
            '• Scroll on Hover Only: A new setting to scroll long text only when hovering over the pill.\n\n' +
            'Bug Fixes:\n' +
            '• Fixed GNOME Shell freezes (metadata crash) when player state unexpectedly becomes undefined.\n' +
            '• Fixed History showing incorrect album art for slow players (Zen Browser/Web apps) and prevents rapid-skip duplicates.\n' +
            '• Fixed Dash to Dock autohide breaking after locking and unlocking the screen.\n' +
            '• Fixed two pills appearing in the dock (could occur unreliably after Lock and Unlock).\n' +
            '• Fixed duplicate title and artist display.\n' +
            '• Fixed visualizer failing to update when transitioning between pill and pop-up with Dash to Dock.\n' +
            '• Fixed history scroll area being covered and unclickable (switched to non-overlay scrollbars).\n' +
            '• Fixed first-time hint buttons (Settings, X) not responding to clicks.',
    },
    {
        version: 'V29',
        subtitle: 'Real-Time Visualizer, App Mapping & Major Fixes',
        expanded: false,
        notes: 'New Features:\n' +
            '• Real-Time Visualizer: Added CAVA-powered real-time audio visualizer!\n' +
            '• Accent Color Sync: Dynamically change the GNOME accent color to match the current album art.\n' +
            '• Manual App Mapping: Added a new settings page to manually map unrecognized App IDs (fixes Open/Close app actions).\n' +
            '• Translations: Implemented multi-language support! Contributions to complete missing languages are welcome on GitHub.\n' +
            '• Shared Engine: Implemented a shared visualizer engine for better performance (paving the way for simultaneous Dash & Top Panel placement).\n' +
            '• Implemented cache system for better performance.\n\n' +
            'Customization & Enhancements:\n' +
            '• Advanced Visualizer:Deep customization options added (bar count, width, height, margin, and border radius).\n' +
            '• Smooth Fading: Added adjustable fade-in/out transitions for Lyrics and edge-fading for scrolling text.\n' +
            '• Touch & Tablet: Added a dedicated Play/Pause button in Tablet Mode and implemented proper touchscreen target controls.\n' +
            '• Pop-up Tweaks: Adjustable Vinyl rotation speed and a new option to auto-hide the pop-up on mouse leave/hover.\n' +
            '• Added dynamic width with crossfade and a new \'Outer Edge Margin\' setting.\n\n' +
            'Bug Fixes:\n' +
            '• Fixed blurry album art, text, and numbers inside the pop-up menu.\n' +
            '• Fixed background color not updating properly to reflect the album artwork.\n' +
            '• Fixed an issue where selecting a non-playing player caused the pill to hide and break the player selector.\n' +
            '• Fixed Spotify window failing to close properly.\n' +
            '• Fixed a bug where the microphone would activate when the CAVA visualizer was enabled.\n' +
            '• Fixed floating menu alignment issues when using Dash to Dock.\n' +
            '• Fixed Dash to Dock aligment when tried to change an icon position.\n' +
            '• Fixed and issue with Strawberry player where the art image didn\'t loaded.',
    },
    {
        version: 'V27',
        subtitle: 'Small Features and Fixes',
        expanded: false,
        notes: '• Added Double Click Mouse Actin\n' +
            '• Added Always ON mode\n' +
            '• Fixed an issue where the seek bar become glitchy\n' +
            '• Fixed a huge CPU drain with dash to dock autohide mode',
    },
    {
        version: 'V26',
        subtitle: 'Dynamic Contrast & Readability Improvements',
        expanded: false,
        notes: '• Added dynamic contrast: Popup text and buttons now automatically turn dark on light album arts for perfect readability\n' +
            '• The Player Selector menu now correctly follows your Custom Color settings\n' +
            '• Dynamic contrast is also applied to the Player Selector menu\n' +
            '• Improved Player Selector: Added smart DBus logic to accurately detect and display media player names and icons\n' +
            '• Fixed an issue where the popup menu would jump or resize incorrectly when Custom Width was enabled',
    },
    {
        version: 'V25',
        subtitle: 'Ubuntu Dock Support, UI Fixes & Stability',
        expanded: false,
        notes: '• Added automatic vertical mode for side panels (e.g., Ubuntu Dock)\n' +
            '• Fixed an issue where the pill disappeared when moving the dock\n' +
            '• Improved seeker sync when changing tracks\n' +
            '• New toggle for Outline Border for the Main Pill, now you can disable it\n' +
            '• Fixed the pill hitbox',
    },
    {
        version: 'V21-V23',
        subtitle: 'Custom Colors & Player Selector',
        expanded: false,
        notes: '• Added custom text and background color options\n' +
            '• New Player Selector\n' +
            '• New Invert Scrolling Toggle\n' +
            '• New Mouse Action (Hover)\n' +
            '• Bugfixes and performance improvements',
    },
];

export default class DynamicMusicPrefs extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        window.set_default_size(960, 780);
        window._layout = new SettingsLayout(window);
        const settings = this.getSettings();

        this._buildPillPage(window, settings);
        this._buildPopupPage(window, settings);
        this._buildControlsPage(window, settings);
        this._buildLyricsPage(window, settings);
        this._buildStylePage(window, settings);
        this._buildSystemPage(window, settings);
        this._buildAboutPage(window);
        window._layout.attach();
    }

    // =========================================================================
    // UI HELPER METHODS
    // =========================================================================

    _escapeMarkup(text) {
        if (!text) return '';
        return GLib.markup_escape_text(text, -1);
    }

    _addRowIcon(row, iconName) {
        if (!iconName) return;
        row.add_prefix(new Gtk.Image({
            icon_name: iconName,
            valign: Gtk.Align.CENTER,
        }));
    }

    _createSwitchRow(settings, { key, title, subtitle = null, icon = null, sensitiveKey = null }) {
        const props = { title: this._escapeMarkup(title) };
        if (subtitle) props.subtitle = this._escapeMarkup(subtitle);
        const row = new Adw.ActionRow(props);
        this._addRowIcon(row, icon);

        const toggle = new Gtk.Switch({
            active: settings.get_boolean(key),
            valign: Gtk.Align.CENTER,
        });
        settings.bind(key, toggle, 'active', Gio.SettingsBindFlags.DEFAULT);
        row.add_suffix(toggle);
        row.activatable_widget = toggle;

        if (sensitiveKey) {
            settings.bind(sensitiveKey, row, 'sensitive', Gio.SettingsBindFlags.DEFAULT);
        }

        return { row, toggle };
    }

    _createExpanderSwitchRow(settings, { key, title, subtitle = null, icon = null }) {
        const isActive = settings.get_boolean(key);
        const props = { title: this._escapeMarkup(title), expanded: isActive };
        if (subtitle) props.subtitle = this._escapeMarkup(subtitle);

        const expander = new Adw.ExpanderRow(props);
        this._addRowIcon(expander, icon);

        const toggle = new Gtk.Switch({
            active: isActive,
            valign: Gtk.Align.CENTER,
        });
        settings.bind(key, toggle, 'active', Gio.SettingsBindFlags.DEFAULT);
        expander.add_suffix(toggle);

        settings.connect(`changed::${key}`, () => {
            if (settings.get_boolean(key)) {
                expander.expanded = true;
            }
        });

        return { expander, toggle };
    }

    _createSpinRow(settings, { key, title, subtitle = null, icon = null, lower, upper, step = 1, sensitiveKey = null }) {
        const row = new Adw.ActionRow({ title: this._escapeMarkup(title) });
        if (subtitle) row.subtitle = this._escapeMarkup(subtitle);
        this._addRowIcon(row, icon);

        row.adjustment = new Gtk.Adjustment({ lower, upper, step_increment: step, page_increment: step * 5 });
        const slider = new Gtk.Scale({
            adjustment: row.adjustment,
            width_request: 150,
            valign: Gtk.Align.CENTER,
        });
        // Scrolling the page must not change the values under the pointer
        const controllers = slider.observe_controllers();
        for (let i = controllers.get_n_items() - 1; i >= 0; i--) {
            const controller = controllers.get_item(i);
            if (controller instanceof Gtk.EventControllerScroll) slider.remove_controller(controller);
        }
        slider.connect('change-value', (_slider, _scroll, value) => {
            const { lower: min, upper: max } = row.adjustment;
            row.adjustment.value = Math.max(min, Math.min(max, min + Math.round((value - min) / step) * step));
            return true;
        });
        settings.bind(key, row.adjustment, 'value', Gio.SettingsBindFlags.DEFAULT);
        const value = new Gtk.Label({ width_chars: 4, xalign: 1, css_classes: ['numeric', 'dim-label'] });
        const showValue = () => { value.label = `${Math.round(row.adjustment.value)}`; };
        row.adjustment.connect('value-changed', showValue);
        showValue();
        row.add_suffix(value);
        row.add_suffix(slider);
        row.activatable_widget = slider;

        if (sensitiveKey) {
            settings.bind(sensitiveKey, row, 'sensitive', Gio.SettingsBindFlags.DEFAULT);
        }

        return row;
    }

    _createLyricsSourcesGroup(settings) {
        const group = new Adw.PreferencesGroup({
            title: this._escapeMarkup(_('Lyrics Sources')),
            description: this._escapeMarkup(_('Online sources are used from top to bottom. Local, imported, and player-provided synced lyrics always come first.')),
        });

        group.add(this._createSwitchRow(settings, {
            key: 'lyrics-prefer-word-level',
            title: _('Prefer Word-by-Word Lyrics'),
            subtitle: _('Use word-by-word lyrics from any enabled source, even if a source above it only has line-by-line lyrics'),
        }).row);

        const sources = [
            {
                id: 'apple-music', name: 'Apple Music', badge: _('Often word-by-word'), wordLevel: true,
                subtitle: _('Includes BetterLyrics and lrc.red (formerly BiniLyrics)'),
            },
            { id: 'lrclib', name: 'LRCLib', badge: _('Often word-by-word'), wordLevel: true },
            {
                id: 'netease', name: 'NetEase', badge: _('Often word-by-word'), wordLevel: true,
                subtitle: _('Large Asian catalog. Not reachable from every country.'),
            },
            {
                id: 'genius', name: 'Genius', badge: _('No timing'), wordLevel: false,
                subtitle: _('Pop-up only, used when no other source has timed lyrics'),
            },
        ];
        const getEnabled = () => [...new Set(settings.get_strv('lyrics-sources'))]
            .filter(id => sources.some(s => s.id === id));

        const move = (id, delta) => {
            const ids = getEnabled();
            const from = ids.indexOf(id);
            const to = from + delta;
            if (from < 0 || to < 0 || to >= ids.length) return;
            [ids[from], ids[to]] = [ids[to], ids[from]];
            settings.set_strv('lyrics-sources', ids);

            const { up, down } = sources.find(s => s.id === id);
            const [clicked, other] = delta < 0 ? [up, down] : [down, up];
            (clicked.sensitive ? clicked : other).grab_focus();
        };

        const list = new Gtk.ListBox({
            selection_mode: Gtk.SelectionMode.NONE,
            css_classes: ['boxed-list'],
            margin_top: 12,
        });
        group.add(list);

        for (const source of sources) {
            const row = new Adw.ActionRow({ title: this._escapeMarkup(source.name) });
            if (source.subtitle) row.subtitle = this._escapeMarkup(source.subtitle);

            source.rank = new Gtk.Label({ width_chars: 2, css_classes: ['dim-label', 'numeric'] });
            row.add_prefix(source.rank);
            row.add_suffix(new Gtk.Label({
                label: source.badge,
                valign: Gtk.Align.CENTER,
                css_classes: ['caption', source.wordLevel ? 'accent' : 'dim-label'],
            }));

            source.up = new Gtk.Button({
                icon_name: 'go-up-symbolic', tooltip_text: _('Move Up'),
                valign: Gtk.Align.CENTER, css_classes: ['flat'],
            });
            source.down = new Gtk.Button({
                icon_name: 'go-down-symbolic', tooltip_text: _('Move Down'),
                valign: Gtk.Align.CENTER, css_classes: ['flat'],
            });
            source.up.connect('clicked', () => move(source.id, -1));
            source.down.connect('clicked', () => move(source.id, 1));
            row.add_suffix(source.up);
            row.add_suffix(source.down);

            source.toggle = new Gtk.Switch({ valign: Gtk.Align.CENTER });
            source.toggle.connect('notify::active', () => {
                const ids = getEnabled();
                if (source.toggle.active === ids.includes(source.id)) return;
                settings.set_strv('lyrics-sources', source.toggle.active
                    ? [...ids, source.id]
                    : ids.filter(id => id !== source.id));
            });
            row.add_suffix(source.toggle);
            row.activatable_widget = source.toggle;
            source.row = row;
            list.append(row);
        }

        const refresh = () => {
            const ids = getEnabled();
            const order = [
                ...ids.map(id => sources.find(s => s.id === id)),
                ...sources.filter(s => !ids.includes(s.id)),
            ];
            order.forEach((s, i) => {
                if (s.row.get_index() === i) return;
                list.remove(s.row);
                list.insert(s.row, i);
            });
            for (const s of sources) {
                const index = ids.indexOf(s.id);
                s.rank.label = index < 0 ? '\u2013' : `${index + 1}.`;
                s.up.sensitive = index > 0;
                s.down.sensitive = index >= 0 && index < ids.length - 1;
                s.toggle.active = index >= 0;
            }
        };
        settings.connect('changed::lyrics-sources', refresh);
        refresh();

        return group;
    }

    _createIntComboRow(settings, { key, title, subtitle = null, icon = null, labels, sensitiveKey = null }) {
        const model = new Gtk.StringList({ strings: labels });
        const props = {
            title: this._escapeMarkup(title),
            model,
            selected: settings.get_int(key),
        };
        if (subtitle) props.subtitle = this._escapeMarkup(subtitle);

        const row = new Adw.ComboRow(props);
        this._addRowIcon(row, icon);

        row.connect('notify::selected', () => {
            if (settings.get_int(key) !== row.selected) {
                settings.set_int(key, row.selected);
            }
        });
        settings.connect(`changed::${key}`, () => {
            const val = settings.get_int(key);
            if (row.selected !== val) {
                row.selected = val;
            }
        });

        if (sensitiveKey) {
            settings.bind(sensitiveKey, row, 'sensitive', Gio.SettingsBindFlags.DEFAULT);
        }

        return row;
    }

    _createStringComboRow(settings, { key, title, subtitle = null, icon = null, labels, values, sensitiveKey = null }) {
        const model = new Gtk.StringList({ strings: labels });
        const currentVal = settings.get_string(key);
        const currentIdx = Math.max(0, values.indexOf(currentVal));

        const props = {
            title: this._escapeMarkup(title),
            model,
            selected: currentIdx,
        };
        if (subtitle) props.subtitle = this._escapeMarkup(subtitle);

        const row = new Adw.ComboRow(props);
        this._addRowIcon(row, icon);

        row.connect('notify::selected', () => {
            const nextVal = values[row.selected] ?? values[0];
            if (settings.get_string(key) !== nextVal) {
                settings.set_string(key, nextVal);
            }
        });
        settings.connect(`changed::${key}`, () => {
            const idx = Math.max(0, values.indexOf(settings.get_string(key)));
            if (row.selected !== idx) {
                row.selected = idx;
            }
        });

        if (sensitiveKey) {
            settings.bind(sensitiveKey, row, 'sensitive', Gio.SettingsBindFlags.DEFAULT);
        }

        return row;
    }

    _createColorRow(settings, { key, title, icon = null, sensitiveKey = null }) {
        const row = new Adw.ActionRow({ title: this._escapeMarkup(title) });
        this._addRowIcon(row, icon);

        const parseColor = (str) => {
            const parts = (str || '40,40,40').split(',');
            const rgba = new Gdk.RGBA();
            rgba.parse(`rgb(${parts[0] || 40},${parts[1] || 40},${parts[2] || 40})`);
            return rgba;
        };

        const btn = new Gtk.ColorButton({
            rgba: parseColor(settings.get_string(key)),
            use_alpha: false,
            valign: Gtk.Align.CENTER,
        });

        btn.connect('color-set', () => {
            const rgba = btn.get_rgba();
            const rgbStr = `${Math.round(rgba.red * 255)},${Math.round(rgba.green * 255)},${Math.round(rgba.blue * 255)}`;
            if (settings.get_string(key) !== rgbStr) {
                settings.set_string(key, rgbStr);
            }
        });

        settings.connect(`changed::${key}`, () => {
            btn.set_rgba(parseColor(settings.get_string(key)));
        });

        if (sensitiveKey) {
            settings.bind(sensitiveKey, btn, 'sensitive', Gio.SettingsBindFlags.DEFAULT);
            settings.bind(sensitiveKey, row, 'sensitive', Gio.SettingsBindFlags.DEFAULT);
        }

        row.add_suffix(btn);
        row.activatable_widget = btn;
        return row;
    }

    // =========================================================================
    // 1. MAIN PILL PAGE (Layout, Dimensions, Placement & Display)
    // =========================================================================

    _buildPillPage(window, settings) {
        const mainPage = new Adw.PreferencesPage({
            title: _('Main Pill'),
            icon_name: 'preferences-system-symbolic',
        });

        mainPage.add(createPillPreview(settings, this._isDashToPanelInstalled()));

        // --- Group 1: General Pill Display & Text ---
        const genGroup = new Adw.PreferencesGroup({
            title: _('General Settings'),
        });

        const { row: alwaysShowRow } = this._createSwitchRow(settings, {
            key: 'always-show-pill',
            title: _('Always ON'),
            subtitle: _('Retain last known track and keep pill visible after closing the player'),
            icon: 'view-pin-symbolic',
        });
        genGroup.add(alwaysShowRow);

        // Album Art & Fallback ExpanderRow
        const { expander: artExpander } = this._createExpanderSwitchRow(settings, {
            key: 'show-album-art',
            title: _('Show Album Art'),
            subtitle: _('Display the cover art of the currently playing song'),
            icon: 'image-x-generic-symbolic',
        });

        const fallbackRow = new Adw.ActionRow({
            title: this._escapeMarkup(_('Fallback Album Art')),
            subtitle: this._escapeMarkup(settings.get_string('fallback-art-path') || _('No image selected')),
        });
        this._addRowIcon(fallbackRow, 'folder-pictures-symbolic');

        const fallbackBtn = new Gtk.Button({
            icon_name: 'document-open-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        fallbackBtn.connect('clicked', () => {
            const dialog = new Gtk.FileDialog({ title: _('Select Fallback Image') });
            const filter = new Gtk.FileFilter();
            filter.set_name('Images');
            filter.add_mime_type('image/png');
            filter.add_mime_type('image/jpeg');
            const filterList = new Gio.ListStore({ item_type: Gtk.FileFilter });
            filterList.append(filter);
            dialog.set_filters(filterList);

            dialog.open(null, null, (dlg, res) => {
                try {
                    const file = dlg.open_finish(res);
                    if (file) {
                        const path = file.get_path();
                        settings.set_string('fallback-art-path', path);
                        fallbackRow.subtitle = this._escapeMarkup(path);
                    }
                } catch (e) {
                    console.debug(`[Dynamic Music Pill Prefs] Fallback art dialog error: ${e.message}`);
                }
            });
        });

        const clearFallbackBtn = new Gtk.Button({
            icon_name: 'edit-clear-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat', 'error'],
        });
        clearFallbackBtn.connect('clicked', () => {
            settings.set_string('fallback-art-path', '');
            fallbackRow.subtitle = this._escapeMarkup(_('No image selected'));
        });

        settings.connect('changed::fallback-art-path', () => {
            fallbackRow.subtitle = this._escapeMarkup(settings.get_string('fallback-art-path') || _('No image selected'));
        });

        const fallbackBtnBox = new Gtk.Box({ spacing: 6, valign: Gtk.Align.CENTER });
        fallbackBtnBox.append(fallbackBtn);
        fallbackBtnBox.append(clearFallbackBtn);
        fallbackRow.add_suffix(fallbackBtnBox);
        settings.bind('show-album-art', fallbackRow, 'sensitive', Gio.SettingsBindFlags.DEFAULT);

        artExpander.add_row(fallbackRow);
        genGroup.add(artExpander);

        mainPage.add(genGroup);

        // Artist & Text Display
        const textGroup = new Adw.PreferencesGroup({
            title: _('Text on the Pill'),
        });
        const { row: inlineArtistRow } = this._createSwitchRow(settings, {
            key: 'inline-artist',
            title: _('Inline Artist'),
            subtitle: _('Show "Title • Artist" when the widget is squeezed'),
            icon: 'format-justify-left-symbolic',
            sensitiveKey: 'show-artist',
        });
        const lineRows = [createTopLineRow(settings), createBottomLineRow(settings)];
        for (const row of lineRows) {
            settings.bind('hide-text', row, 'sensitive', Gio.SettingsBindFlags.GET | Gio.SettingsBindFlags.INVERT_BOOLEAN);
            textGroup.add(row);
        }
        textGroup.add(inlineArtistRow);

        const { row: hideTextRow } = this._createSwitchRow(settings, {
            key: 'hide-text',
            title: _('Compact Mode (Hide Text)'),
            subtitle: _('Hide title and artist'),
            icon: 'view-conceal-symbolic',
        });
        textGroup.add(hideTextRow);

        // Scrolling Text ExpanderRow
        const { expander: scrollTextExpander } = this._createExpanderSwitchRow(settings, {
            key: 'scroll-text',
            title: _('Scrolling Text'),
            subtitle: _('Animate long track titles and artist names'),
            icon: 'format-text-direction-ltr-symbolic',
        });

        const { row: scrollHoverRow } = this._createSwitchRow(settings, {
            key: 'scroll-on-hover-only',
            title: _('Scroll Only on Hover'),
            subtitle: _('Text stays still until you hover the pill'),
            sensitiveKey: 'scroll-text',
        });
        scrollTextExpander.add_row(scrollHoverRow);

        const { row: scrollPauseRow } = this._createSwitchRow(settings, {
            key: 'freeze-scroll-on-pause',
            title: _('Freeze Scroll on Pause'),
            subtitle: _('Stop the text scrolling animation when the media player is paused'),
            sensitiveKey: 'scroll-text',
        });
        scrollTextExpander.add_row(scrollPauseRow);
        textGroup.add(scrollTextExpander);

        mainPage.add(textGroup);

        window._layout.addPage(mainPage);

        // --- Position & size page ---
        const placePage = new Adw.PreferencesPage({
            title: _('Position & Size'),
            icon_name: 'view-fullscreen-symbolic',
        });
        placePage.add(createPillPreview(settings, this._isDashToPanelInstalled()));

        const posGroup = new Adw.PreferencesGroup({
            title: _('Positioning'),
        });

        posGroup.add(createTargetRow(settings));
        if (this._isDashToPanelInstalled()) posGroup.add(createPanelHostRow(settings));
        posGroup.add(createMonitorsRow(settings));

        const { row: dynWidthRow } = this._createSwitchRow(settings, {
            key: 'pill-dynamic-width',
            title: _('Dynamic Width'),
            subtitle: _('Auto-adjust pill width (slider acts as max width)'),
            icon: 'zoom-fit-best-symbolic',
        });
        posGroup.add(dynWidthRow);

        posGroup.add(createAlignmentRow(settings));

        const indexRow = this._createSpinRow(settings, {
            key: 'dock-position',
            title: _('Manual Index Position'),
            subtitle: _('Order in the list (0 is first). Only for Manual mode.'),
            lower: 0,
            upper: 20,
            step: 1,
        });
        const updateIndexSensitivity = () => {
            indexRow.sensitive = settings.get_int('position-mode') === 0;
        };
        settings.connect('changed::position-mode', updateIndexSensitivity);
        updateIndexSensitivity();
        posGroup.add(indexRow);

        const vOffsetRow = this._createSpinRow(settings, {
            key: 'vertical-offset',
            title: _('Vertical Offset (Y)'),
            subtitle: _('Shift Up (-) or Down (+)'),
            lower: -30,
            upper: 30,
            step: 1,
        });
        posGroup.add(vOffsetRow);

        const hOffsetRow = this._createSpinRow(settings, {
            key: 'horizontal-offset',
            title: _('Horizontal Offset (X)'),
            subtitle: _('Shift Left (-) or Right (+)'),
            lower: -50,
            upper: 50,
            step: 1,
        });
        posGroup.add(hOffsetRow);

        const marginStartRow = this._createSpinRow(settings, {
            key: 'pill-margin-start',
            title: _('Start Margin (Left / Top)'),
            subtitle: _('Outer spacing before the pill in the dock or panel'),
            lower: 0,
            upper: 50,
            step: 1,
        });
        posGroup.add(marginStartRow);

        const marginEndRow = this._createSpinRow(settings, {
            key: 'pill-margin-end',
            title: _('End Margin (Right / Bottom)'),
            subtitle: _('Outer spacing after the pill in the dock or panel'),
            lower: 0,
            upper: 50,
            step: 1,
        });
        posGroup.add(marginEndRow);

        placePage.add(posGroup);

        // --- Group 3: Dimensions (Dock Mode) ---
        const dockDimGroup = new Adw.PreferencesGroup({
            title: _('Dimensions (Dock Mode)'),
        });
        dockDimGroup.add(this._createSpinRow(settings, {
            key: 'dock-art-size',
            title: _('Album Art Size'),
            lower: 16,
            upper: 48,
            step: 1,
        }));
        dockDimGroup.add(this._createSpinRow(settings, {
            key: 'pill-width',
            title: _('Widget Width'),
            lower: 100,
            upper: 600,
            step: 10,
        }));
        dockDimGroup.add(this._createSpinRow(settings, {
            key: 'pill-height',
            title: _('Widget Height'),
            lower: 32,
            upper: 100,
            step: 4,
        }));
        placePage.add(dockDimGroup);

        // --- Group 4: Dimensions (Panel Mode) ---
        const panelDimGroup = new Adw.PreferencesGroup({
            title: _('Dimensions (Panel Mode)'),
        });
        panelDimGroup.add(this._createSpinRow(settings, {
            key: 'panel-art-size',
            title: _('Album Art Size'),
            lower: 14,
            upper: 32,
            step: 1,
        }));
        panelDimGroup.add(this._createSpinRow(settings, {
            key: 'panel-pill-width',
            title: _('Widget Width'),
            lower: 100,
            upper: 600,
            step: 10,
        }));
        panelDimGroup.add(this._createSpinRow(settings, {
            key: 'panel-pill-height',
            title: _('Widget Height'),
            subtitle: _('Set to 32 or higher to display Title above Artist on two lines'),
            lower: 20,
            upper: 60,
            step: 2,
        }));
        placePage.add(panelDimGroup);

        const updateGroupVisibility = () => {
            const isDock = settings.get_int('target-container') === 0;
            dockDimGroup.set_visible(isDock);
            panelDimGroup.set_visible(!isDock);
        };
        settings.connect('changed::target-container', updateGroupVisibility);
        updateGroupVisibility();

        window._layout.addPage(placePage);
    }

    // =========================================================================
    // 2. POP-UP MENU PAGE (Sizing, Vinyl, Selector, Visualizer & Custom Buttons)
    // =========================================================================

    _buildPopupPage(window, settings) {
        const popupPage = new Adw.PreferencesPage({
            title: _('Pop-up Menu'),
            icon_name: 'view-more-symbolic',
        });

        popupPage.add(createPopupPreview(settings));

        const popupContentGroup = new Adw.PreferencesGroup({ title: _('Contents') });
        const popupLookGroup = new Adw.PreferencesGroup({ title: _('Pop-up Appearance') });
        const popupSizeGroup = new Adw.PreferencesGroup({ title: this._escapeMarkup(_('Position & Size')) });
        const popupBehaviorGroup = new Adw.PreferencesGroup({ title: _('Behavior') });

        const { row: hideOnLeaveRow } = this._createSwitchRow(settings, {
            key: 'popup-hide-on-leave',
            title: _('Close on Mouse Leave'),
            subtitle: _('Automatically hide the pop-up when you move the cursor away'),
            icon: 'window-close-symbolic',
        });
        popupBehaviorGroup.add(hideOnLeaveRow);

        const { row: keepDockVisibleRow } = this._createSwitchRow(settings, {
            key: 'popup-keep-dock-visible',
            title: _('Keep Dock Visible When Open'),
            subtitle: _('Prevent dock or taskbar autohide and intellihide while the pop-up is open'),
            icon: 'view-pin-symbolic',
        });
        popupBehaviorGroup.add(keepDockVisibleRow);

        const { row: popAlbumRow } = this._createSwitchRow(settings, {
            key: 'popup-show-album-title',
            title: _('Show Album Title'),
            subtitle: _('Display album name next to the artist (Artist \u2022 Album)'),
            icon: 'media-optical-cd-audio-symbolic',
        });
        popupContentGroup.add(popAlbumRow);

        const { row: hoursRow } = this._createSwitchRow(settings, {
            key: 'show-hours-format',
            title: _('Show HH:MM:SS'),
            subtitle: _('Display hours in the time labels when media is longer than 60 minutes'),
            icon: 'preferences-system-time-symbolic',
        });
        popupContentGroup.add(hoursRow);

        const { row: popShadowRow } = this._createSwitchRow(settings, {
            key: 'popup-enable-shadow',
            title: _('Enable Shadow'),
            subtitle: _('Show drop shadow behind the pop-up menu'),
            icon: 'weather-overcast-symbolic',
        });
        popupLookGroup.add(popShadowRow);

        const { row: popTransRow } = this._createSwitchRow(settings, {
            key: 'popup-follow-transparency',
            title: _('Follow Transparency'),
            subtitle: _('Inherit opacity settings from the main pill'),
            icon: 'preferences-desktop-wallpaper-symbolic',
        });
        popupLookGroup.add(popTransRow);

        const { row: popRadRow } = this._createSwitchRow(settings, {
            key: 'popup-follow-radius',
            title: _('Follow Border Radius'),
            subtitle: _('Inherit corner roundness from the main pill'),
            icon: 'preferences-desktop-appearance-symbolic',
        });
        popupLookGroup.add(popRadRow);

        const { row: popCustomBgRow } = this._createSwitchRow(settings, {
            key: 'popup-follow-custom-bg',
            title: _('Follow Custom Background Color'),
            subtitle: _('Use the custom background color for the pop-up (if active)'),
            sensitiveKey: 'use-custom-colors',
        });
        popupLookGroup.add(popCustomBgRow);

        const { row: popCustomTextRow } = this._createSwitchRow(settings, {
            key: 'popup-follow-custom-text',
            title: _('Follow Custom Text Color'),
            subtitle: _('Use the custom text color for the pop-up (if active)'),
            sensitiveKey: 'use-custom-colors',
        });
        popupLookGroup.add(popCustomTextRow);

        // Custom Width ExpanderRow (places Custom Width Value directly inside)
        const { expander: popCustomWidthExpander } = this._createExpanderSwitchRow(settings, {
            key: 'popup-use-custom-width',
            title: _('Use Custom Width'),
            subtitle: _('Disable dynamic sizing for the pop-up'),
            icon: 'zoom-fit-best-symbolic',
        });

        const popCustomWidthRow = this._createSpinRow(settings, {
            key: 'popup-custom-width',
            title: _('Custom Width Value'),
            lower: 260,
            upper: 800,
            step: 10,
            sensitiveKey: 'popup-use-custom-width',
        });

        const updateWidthBound = () => {
            const limit = settings.get_boolean('show-shuffle-loop') ? 360 : 260;
            popCustomWidthRow.adjustment.lower = limit;
            if (settings.get_int('popup-custom-width') < limit) {
                settings.set_int('popup-custom-width', limit);
            }
        };
        settings.connect('changed::show-shuffle-loop', updateWidthBound);
        updateWidthBound();

        popCustomWidthExpander.add_row(popCustomWidthRow);
        popupSizeGroup.add(popCustomWidthExpander);

        const popVOffsetRow = this._createSpinRow(settings, {
            key: 'popup-vertical-offset',
            title: _('Vertical Offset (Y)'),
            subtitle: _('Shift Up (-) or Down (+)'),
            lower: -100,
            upper: 100,
            step: 1,
        });
        popupSizeGroup.add(popVOffsetRow);

        const popHOffsetRow = this._createSpinRow(settings, {
            key: 'popup-horizontal-offset',
            title: _('Horizontal Offset (X)'),
            subtitle: _('Shift Left (-) or Right (+)'),
            lower: -100,
            upper: 100,
            step: 1,
        });
        popupSizeGroup.add(popHOffsetRow);

        // --- Vinyl / Album Art ExpanderRow (all vinyl options grouped together) ---
        const { expander: vinylExpander } = this._createExpanderSwitchRow(settings, {
            key: 'popup-show-vinyl',
            title: _('Show Vinyl'),
            subtitle: _('Display the album art in the pop-up'),
            icon: 'media-optical-symbolic',
        });

        const { row: popSquareRow } = this._createSwitchRow(settings, {
            key: 'popup-vinyl-square',
            title: _('Square Vinyl Image'),
            subtitle: _('Use a square album art (disables rotation)'),
            sensitiveKey: 'popup-show-vinyl',
        });
        vinylExpander.add_row(popSquareRow);

        const { row: popVinylShadowRow } = this._createSwitchRow(settings, {
            key: 'popup-vinyl-shadow',
            title: _('Album Art Shadow'),
            subtitle: _('Show drop shadow behind the album art in the pop-up'),
            sensitiveKey: 'popup-show-vinyl',
        });
        vinylExpander.add_row(popVinylShadowRow);

        const { row: popRotateRow } = this._createSwitchRow(settings, {
            key: 'popup-vinyl-rotate',
            title: _('Rotate Vinyl'),
            subtitle: _('Spin the album art when playing'),
        });
        vinylExpander.add_row(popRotateRow);

        const popRotateSpeedRow = this._createSpinRow(settings, {
            key: 'popup-vinyl-speed',
            title: _('Rotation Speed'),
            subtitle: _('Adjust the vinyl spin speed (Lower is slower, Default: 10)'),
            lower: 1,
            upper: 50,
            step: 1,
        });
        vinylExpander.add_row(popRotateSpeedRow);

        const updateVinylRotationSensitivity = () => {
            const showVinyl = settings.get_boolean('popup-show-vinyl');
            const isSquare = settings.get_boolean('popup-vinyl-square');
            const isRotating = settings.get_boolean('popup-vinyl-rotate');
            popRotateRow.sensitive = showVinyl && !isSquare;
            popRotateSpeedRow.sensitive = showVinyl && !isSquare && isRotating;
        };
        settings.connect('changed::popup-show-vinyl', updateVinylRotationSensitivity);
        settings.connect('changed::popup-vinyl-square', updateVinylRotationSensitivity);
        settings.connect('changed::popup-vinyl-rotate', updateVinylRotationSensitivity);
        updateVinylRotationSensitivity();

        popupContentGroup.add(vinylExpander);

        // --- Player Selector ExpanderRow ---
        const { expander: selectorExpander } = this._createExpanderSwitchRow(settings, {
            key: 'popup-show-player-selector',
            title: _('Show Player Selector'),
            subtitle: _('Display active player icons in the pop-up'),
            icon: 'multimedia-player-symbolic',
        });

        const selectorPosRow = this._createIntComboRow(settings, {
            key: 'popup-player-selector-position',
            title: _('Player Selector Position'),
            subtitle: _('Where to place the player icons inside the pop-up'),
            labels: [_('Top'), _('Bottom'), _('Left'), _('Right')],
            sensitiveKey: 'popup-show-player-selector',
        });
        selectorExpander.add_row(selectorPosRow);

        const { row: hideAutoRow } = this._createSwitchRow(settings, {
            key: 'hide-auto-smart-selection',
            title: _('Hide Auto (Smart Selection)'),
            subtitle: _('Remove the automatic player selection entry from the player selector menu'),
            sensitiveKey: 'popup-show-player-selector',
        });
        selectorExpander.add_row(hideAutoRow);

        popupContentGroup.add(selectorExpander);
        popupPage.add(popupContentGroup);

        // --- Group 2: Playback & Custom Control Buttons ---
        const customBtnGroup = new Adw.PreferencesGroup({
            title: _('Custom Control Buttons'),
            description: _("Add up to two extra buttons in the expanded player's controls row.") + ' ' +
                _('If both buttons are set to Seek, they act directly (Button 1 = −10s, Button 2 = +10s). Otherwise Seek opens a sub-page.'),
        });

        const { row: showShuffleRow } = this._createSwitchRow(settings, {
            key: 'show-shuffle-loop',
            title: _('Show Shuffle and Loop'),
            subtitle: _('Display extra controls in the pop-up'),
            icon: 'media-playlist-shuffle-symbolic',
        });
        customBtnGroup.add(showShuffleRow);

        const { expander: customBtnsExpander } = this._createExpanderSwitchRow(settings, {
            key: 'enable-custom-buttons',
            title: _('Enable Custom Buttons'),
            subtitle: _('Show additional action buttons next to Shuffle and Loop'),
            icon: 'list-add-symbolic',
        });

        const actionLabels = [
            _('None'),
            _('Volume Control'),
            _('Seek ±10 Seconds'),
            _('Audio Output Switcher'),
            _('Sleep Timer'),
            _('Playback Speed'),
            _('Track History'),
            _('Add to Playlist (Spotify)'),
            _('Play a Playlist (Spotify)'),
        ];
        const actionValues = ['none', 'volume', 'seek_step', 'output_switch', 'sleep_timer', 'playback_speed', 'history', 'add_to_playlist', 'play_playlist'];

        customBtnsExpander.add_row(this._createStringComboRow(settings, {
            key: 'custom-button-1',
            title: _('Custom Button 1'),
            subtitle: _('Placed left of Shuffle.'),
            labels: actionLabels,
            values: actionValues,
            sensitiveKey: 'enable-custom-buttons',
        }));

        customBtnsExpander.add_row(this._createStringComboRow(settings, {
            key: 'custom-button-2',
            title: _('Custom Button 2'),
            subtitle: _('Placed right of Loop.'),
            labels: actionLabels,
            values: actionValues,
            sensitiveKey: 'enable-custom-buttons',
        }));

        customBtnGroup.add(customBtnsExpander);
        popupPage.add(customBtnGroup);
        [popupLookGroup, popupSizeGroup, popupBehaviorGroup].forEach(group => popupPage.add(group));
        window._layout.addPage(popupPage);

        const spotifyPage = new Adw.PreferencesPage({
            title: _('Spotify'),
            icon_name: 'media-playlist-consecutive-symbolic',
        });
        spotifyPage.add(this._buildSpotifyGroup(window, settings));
        window._layout.addPage(spotifyPage);
    }

    // Optional Spotify playlist features: on/off switches, Client ID and account.
    _buildSpotifyGroup(window, settings) {
        const group = new Adw.PreferencesGroup({
            title: _('Spotify'),
            description: _('Playlist features in the pop-up player'),
        });

        // A switch that puts an action into one of the two custom-button slots (or removes it).
        const slotSwitch = (action, title, subtitle, preferredSlot) => {
            const row = new Adw.ActionRow({ title: this._escapeMarkup(title), subtitle: this._escapeMarkup(subtitle) });
            const toggle = new Gtk.Switch({ valign: Gtk.Align.CENTER });
            const slots = ['custom-button-1', 'custom-button-2'];
            const isOn = () => settings.get_boolean('enable-custom-buttons') && slots.some(k => settings.get_string(k) === action);
            let syncing = false;
            const sync = () => {
                syncing = true;
                toggle.active = isOn();
                syncing = false;
            };
            toggle.connect('notify::active', () => {
                if (syncing) return;
                if (toggle.active) {
                    if (!slots.some(k => settings.get_string(k) === action)) {
                        const free = slots.find(k => settings.get_string(k) === 'none');
                        settings.set_string(free || preferredSlot, action);
                    }
                    settings.set_boolean('enable-custom-buttons', true);
                } else {
                    for (const k of slots) {
                        if (settings.get_string(k) === action) settings.set_string(k, 'none');
                    }
                }
            });
            for (const k of ['enable-custom-buttons', ...slots])
                settings.connect(`changed::${k}`, sync);
            sync();
            row.add_suffix(toggle);
            row.activatable_widget = toggle;
            group.add(row);
        };

        slotSwitch('add_to_playlist', _('Add to Playlist button (+)'), _('Adds the current song to Liked Songs or a playlist'), 'custom-button-2');
        slotSwitch('play_playlist', _('Play a Playlist button'), _('Pick a playlist and start it in Spotify'), 'custom-button-1');

        const { row: inRow } = this._createSwitchRow(settings, {
            key: 'show-in-playlists',
            title: _('Show playlists under the artist'),
            subtitle: _('"In: Liked Songs · My Playlist" in the pop-up'),
        });
        group.add(inRow);

        const { row: suggestRow } = this._createSwitchRow(settings, {
            key: 'enable-playlist-suggestions',
            title: _('Playlist suggestions'),
            subtitle: _('★ best-matching playlists at the top of the Add to Playlist page'),
        });
        group.add(suggestRow);

        // Account status + disconnect
        const configFile = GLib.build_filenamev([GLib.get_user_config_dir(), 'dynamic-music-pill', 'spotify.json']);
        const readConfig = () => {
            try {
                const [ok, bytes] = GLib.file_get_contents(configFile);
                if (ok) return JSON.parse(new TextDecoder().decode(bytes));
            } catch (e) { /* missing */ }
            return {};
        };
        const writeConfig = (cfg) => {
            GLib.mkdir_with_parents(GLib.path_get_dirname(configFile), 0o700);
            GLib.file_set_contents_full(configFile, JSON.stringify(cfg, null, 2), GLib.FileSetContentsFlags.CONSISTENT, 0o600);
        };

        // Step-by-step setup, since each user needs their own Spotify app.
        const help = new Adw.ExpanderRow({
            title: _('How to connect Spotify'),
            subtitle: _('One-time setup, about 2 minutes'),
        });
        const steps = [
            _('1. Open the Spotify Developer Dashboard (button on the right) and log in.'),
            _('2. Click "Create app". Any name and description is fine.'),
            _('3. Redirect URI: http://127.0.0.1:8898/callback (click "Add").'),
            _('4. Under "Which API/SDKs are you planning to use?" tick "Web API", accept the terms and save.'),
            _('5. Copy the "Client ID" from the app page and paste it in the box below, then press ✓.'),
            _('6. Turn on a Spotify button above, open the pop-up player, press it and choose "Connect Spotify…". Log in in the browser.'),
            _('Note: Spotify requires the account that creates the app to have Premium.'),
        ];
        for (const step of steps) {
            const r = new Adw.ActionRow({ title: this._escapeMarkup(step) });
            r.title_lines = 0;
            help.add_row(r);
        }
        const dashBtn = new Gtk.Button({ label: _('Open Dashboard'), valign: Gtk.Align.CENTER });
        dashBtn.connect('clicked', () => {
            try { Gio.AppInfo.launch_default_for_uri('https://developer.spotify.com/dashboard', null); } catch (e) { console.debug(`[Dynamic Music Pill Prefs] Spotify dashboard launch error: ${e.message}`); }
        });
        help.add_suffix(dashBtn);
        group.add(help);

        // Each user brings their own Spotify app (developer.spotify.com/dashboard).
        const clientRow = new Adw.EntryRow({
            title: _('Spotify Client ID'),
            show_apply_button: true,
            text: readConfig().client_id || '',
        });
        clientRow.connect('apply', () => {
            const id = clientRow.text.trim();
            const cfg = readConfig();
            if ((cfg.client_id || '') === id) return;
            if (id) cfg.client_id = id;
            else delete cfg.client_id;
            // A different app means the old login is no longer valid.
            delete cfg.access_token;
            delete cfg.refresh_token;
            delete cfg.expires_at;
            delete cfg.scope;
            try { writeConfig(cfg); } catch (e) { console.debug(`[Dynamic Music Pill Prefs] Spotify config save error: ${e.message}`); }
            settings.set_int('spotify-disconnect-request', settings.get_int('spotify-disconnect-request') + 1);
            refreshAccount();
        });
        group.add(clientRow);

        const accountRow = new Adw.ActionRow({ title: _('Spotify account') });
        const disconnectBtn = new Gtk.Button({ label: _('Disconnect'), valign: Gtk.Align.CENTER, css_classes: ['destructive-action'] });
        const refreshAccount = () => {
            const cfg = readConfig();
            const connected = !!cfg.refresh_token;
            accountRow.subtitle = !cfg.client_id ? _('Not set up') : connected ? _('Connected') : _('Not connected — use Connect Spotify… in the pop-up');
            disconnectBtn.sensitive = connected;
        };
        disconnectBtn.connect('clicked', () => {
            // Tell the running extension to log out (it rewrites the file); also clear the file directly
            // in case the extension is turned off.
            settings.set_int('spotify-disconnect-request', settings.get_int('spotify-disconnect-request') + 1);
            const cfg = readConfig();
            delete cfg.access_token;
            delete cfg.refresh_token;
            delete cfg.expires_at;
            try { writeConfig(cfg); } catch (e) { /* nothing to clear */ }
            refreshAccount();
        });
        accountRow.add_suffix(disconnectBtn);
        refreshAccount();
        group.add(accountRow);
        // The login happens in the browser, so check again when the user comes back
        window.connect('notify::is-active', () => {
            if (window.is_active) refreshAccount();
        });

        return group;
    }

    // =========================================================================
    // 3. CONTROLS PAGE (Mouse Actions, Scroll Controls & Tablet Buttons)
    // =========================================================================

    _buildControlsPage(window, settings) {
        const controlsPage = new Adw.PreferencesPage({
            title: _('Controls'),
            icon_name: 'input-mouse-symbolic',
        });

        // --- Group 1: Mouse Click & Hover Actions ---
        const actionGroup = new Adw.PreferencesGroup({
            title: _('Mouse Actions'),
        });

        const mouseActionLabels = [
            _('None'),
            _('Play / Pause'),
            _('Next Track'),
            _('Previous Track'),
            _('Open Player App'),
            _('Open Menu'),
            _('Select Player'),
            _('Open Settings'),
            _('Close Player App'),
            _('Add to Playlist (Spotify)'),
        ];
        const mouseActionValues = [
            'none',
            'play_pause',
            'next',
            'previous',
            'open_app',
            'toggle_menu',
            'open_player_menu',
            'open_settings',
            'close_app',
            'add_to_playlist',
        ];

        actionGroup.add(this._createStringComboRow(settings, {
            key: 'action-left-click',
            title: _('Left Click'),
            labels: mouseActionLabels,
            values: mouseActionValues,
        }));
        actionGroup.add(this._createStringComboRow(settings, {
            key: 'action-double-click',
            title: _('Double Click'),
            labels: mouseActionLabels,
            values: mouseActionValues,
        }));
        actionGroup.add(this._createStringComboRow(settings, {
            key: 'action-middle-click',
            title: _('Middle Click'),
            labels: mouseActionLabels,
            values: mouseActionValues,
        }));
        actionGroup.add(this._createStringComboRow(settings, {
            key: 'action-right-click',
            title: _('Right Click'),
            labels: mouseActionLabels,
            values: mouseActionValues,
        }));

        const hoverRow = this._createStringComboRow(settings, {
            key: 'action-hover',
            title: _('Hover Action'),
            labels: mouseActionLabels,
            values: mouseActionValues,
        });
        actionGroup.add(hoverRow);

        const hoverDelayRow = this._createSpinRow(settings, {
            key: 'hover-delay',
            title: _('Hover Delay (ms)'),
            lower: 0,
            upper: 3000,
            step: 100,
        });
        const updateHoverDelaySensitivity = () => {
            hoverDelayRow.sensitive = settings.get_string('action-hover') !== 'none';
        };
        settings.connect('changed::action-hover', updateHoverDelaySensitivity);
        updateHoverDelaySensitivity();
        actionGroup.add(hoverDelayRow);

        controlsPage.add(actionGroup);

        // --- Group 2: Scroll Controls ---
        const scrollGroup = new Adw.PreferencesGroup({
            title: _('Scroll Controls'),
        });

        const { expander: scrollExpander } = this._createExpanderSwitchRow(settings, {
            key: 'enable-scroll-controls',
            title: _('Enable Scroll Controls'),
            subtitle: _('Change Tracks, Volume or Media Player using scroll wheel or touchpad'),
            icon: 'input-mouse-symbolic',
        });

        const scrollActionRow = this._createStringComboRow(settings, {
            key: 'scroll-action',
            title: _('Scroll Action'),
            subtitle: _('Choose what scrolling on the pill should do'),
            labels: [_('Change Track'), _('Change Volume'), _('Switch Player'), _('Seek ±10s')],
            values: ['track', 'volume', 'player', 'seek'],
            sensitiveKey: 'enable-scroll-controls',
        });
        scrollExpander.add_row(scrollActionRow);

        const volTargetRow = this._createStringComboRow(settings, {
            key: 'volume-scroll-target',
            title: _('Volume Scroll Target'),
            subtitle: _('Choose which sound source to control when scrolling volume'),
            labels: [_('System Master Volume'), _('Active Media App Volume')],
            values: ['system', 'app'],
        });
        const updateVolTargetSensitivity = () => {
            const scrollEnabled = settings.get_boolean('enable-scroll-controls');
            const isVolAction = settings.get_string('scroll-action') === 'volume';
            volTargetRow.sensitive = scrollEnabled && isVolAction;
        };
        settings.connect('changed::enable-scroll-controls', updateVolTargetSensitivity);
        settings.connect('changed::scroll-action', updateVolTargetSensitivity);
        updateVolTargetSensitivity();
        scrollExpander.add_row(volTargetRow);

        const { row: invertDirRow } = this._createSwitchRow(settings, {
            key: 'invert-scroll-direction',
            title: _('Invert Scroll Direction'),
            subtitle: _('Swap up/down scrolling for track and volume actions'),
            sensitiveKey: 'enable-scroll-controls',
        });
        scrollExpander.add_row(invertDirRow);

        const { row: scrollAnimRow } = this._createSwitchRow(settings, {
            key: 'enable-scroll-animation',
            title: _('Scroll Animation'),
            subtitle: _('Animate the pill with a jump effect when scrolling'),
        });
        scrollExpander.add_row(scrollAnimRow);

        const { row: invertAnimRow } = this._createSwitchRow(settings, {
            key: 'invert-scroll-animation',
            title: _('Invert Scroll Animation'),
            subtitle: _('Direction of the jump effect (Natural vs Traditional)'),
        });
        scrollExpander.add_row(invertAnimRow);

        const updateScrollAnimSensitivity = () => {
            const scrollEnabled = settings.get_boolean('enable-scroll-controls');
            const animEnabled = settings.get_boolean('enable-scroll-animation');
            scrollAnimRow.sensitive = scrollEnabled;
            invertAnimRow.sensitive = scrollEnabled && animEnabled;
        };
        settings.connect('changed::enable-scroll-controls', updateScrollAnimSensitivity);
        settings.connect('changed::enable-scroll-animation', updateScrollAnimSensitivity);
        updateScrollAnimSensitivity();

        scrollGroup.add(scrollExpander);
        controlsPage.add(scrollGroup);

        // --- Group 3: On-Pill Buttons (Tablet Mode) ---
        const tabletGroup = new Adw.PreferencesGroup({
            title: _('On-Pill Buttons (Tablet Mode)'),
        });

        const tabletModeRow = this._createIntComboRow(settings, {
            key: 'tablet-mode',
            title: _('Tablet Mode Controls'),
            subtitle: _('Show media buttons directly on the pill'),
            icon: 'input-tablet-symbolic',
            labels: [_('Off'), _('Skip Only'), _('Play/Pause Only'), _('All Controls')],
        });
        tabletGroup.add(tabletModeRow);

        const controlsPosRow = this._createIntComboRow(settings, {
            key: 'pill-controls-position',
            title: _('Controls Position'),
            subtitle: _('Where to place the tablet controls on the pill'),
            labels: [_('Before Text'), _('After Text'), _('After Visualizer')],
        });
        const updateControlsPosSensitivity = () => {
            controlsPosRow.sensitive = settings.get_int('tablet-mode') > 0;
        };
        settings.connect('changed::tablet-mode', updateControlsPosSensitivity);
        updateControlsPosSensitivity();
        tabletGroup.add(controlsPosRow);

        controlsPage.add(tabletGroup);
        window._layout.addPage(controlsPage);
    }

    // =========================================================================
    // 4. LYRICS PAGE (Karaoke, Synced Lyrics, Translations & Timing)
    // =========================================================================

    _buildLyricsPage(window, settings) {
        const lyricsPage = new Adw.PreferencesPage({
            title: _('Lyrics'),
            icon_name: 'audio-x-generic-symbolic',
        });

        lyricsPage.add(createLyricsPreview(settings));

        // --- Group 1: Interactive Hint Banner ---
        const hintGroup = new Adw.PreferencesGroup();
        const hintRow = new Adw.ActionRow({
            title: this._escapeMarkup(_('Interactive Pop-up Lyrics')),
            subtitle: this._escapeMarkup(_('Tip: Clicking the album art or vinyl in the expanded player pop-up instantly opens the synchronized lyrics view!')),
        });
        this._addRowIcon(hintRow, 'dialog-information-symbolic');
        hintGroup.add(hintRow);
        lyricsPage.add(hintGroup);

        // --- Group 2: Synchronized Lyrics & Karaoke Options ---
        const lyricsGroup = new Adw.PreferencesGroup({
            title: this._escapeMarkup(_('Lyrics & Karaoke')),
            description: this._escapeMarkup(_('Real-time synchronized lyrics with multi-provider karaoke support.')),
        });

        const { expander: lyricsExpander } = this._createExpanderSwitchRow(settings, {
            key: 'enable-lyrics',
            title: _('Lyrics Display'),
            subtitle: _('Show real-time synchronized lyrics for current track.'),
            icon: 'audio-x-generic-symbolic',
        });

        lyricsExpander.add_row(this._createSwitchRow(settings, {
            key: 'pill-enable-word-level',
            title: _('Word-level Karaoke in Pill'),
            subtitle: _('Highlight individual words on the main pill when available (pop-up always uses word-level).'),
            sensitiveKey: 'enable-lyrics',
        }).row);

        lyricsExpander.add_row(this._createIntComboRow(settings, {
            key: 'lyrics-language-preference',
            title: _('Lyrics language preference'),
            subtitle: _('When multiple versions exist'),
            labels: [_('Auto'), _('Prefer original script'), _('Prefer Latin')],
            sensitiveKey: 'enable-lyrics',
        }));

        const { row: lyricFadeRow } = this._createSwitchRow(settings, {
            key: 'lyric-fade-enable',
            title: _('Lyrics Fade-in Effect'),
            subtitle: _('Smoothly fade in new lyric lines'),
            sensitiveKey: 'enable-lyrics',
        });
        lyricsExpander.add_row(lyricFadeRow);

        const lyricFadeDurationRow = this._createSpinRow(settings, {
            key: 'lyric-fade-duration',
            title: _('Fade Duration (ms)'),
            lower: 50,
            upper: 2000,
            step: 50,
        });
        const updateLyricFadeDurationSensitivity = () => {
            lyricFadeDurationRow.sensitive = settings.get_boolean('enable-lyrics') && settings.get_boolean('lyric-fade-enable');
        };
        settings.connect('changed::enable-lyrics', updateLyricFadeDurationSensitivity);
        settings.connect('changed::lyric-fade-enable', updateLyricFadeDurationSensitivity);
        updateLyricFadeDurationSensitivity();
        lyricsExpander.add_row(lyricFadeDurationRow);

        lyricsGroup.add(lyricsExpander);
        lyricsPage.add(lyricsGroup);

        // --- Group 3: Online Lyrics Sources ---
        lyricsPage.add(this._createLyricsSourcesGroup(settings));

        window._layout.addPage(lyricsPage);

        // --- Local & imported lyrics page ---
        const savedLyricsPage = new Adw.PreferencesPage({
            title: _('Imported Lyrics'),
            icon_name: 'folder-documents-symbolic',
        });
        const localGroup = new Adw.PreferencesGroup({
            title: this._escapeMarkup(_('Local & Imported Lyrics')),
            description: this._escapeMarkup(_(
                'Sidecar .lrc, .ttml, and .txt files placed next to local audio files are detected automatically. ' +
                'You can also select a lyrics folder or manually import lyrics for any song below.'
            )),
        });

        const folderRow = new Adw.ActionRow({
            title: this._escapeMarkup(_('Local Lyrics Folder')),
            subtitle: this._escapeMarkup(settings.get_string('local-lyrics-folder') || _('No folder selected')),
        });
        this._addRowIcon(folderRow, 'folder-music-symbolic');

        const folderBtn = new Gtk.Button({
            icon_name: 'document-open-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        folderBtn.connect('clicked', () => {
            const dialog = new Gtk.FileDialog({ title: _('Select Lyrics Folder') });
            dialog.select_folder(window, null, (dlg, res) => {
                try {
                    const folder = dlg.select_folder_finish(res);
                    if (folder) {
                        const path = folder.get_path() || '';
                        settings.set_string('local-lyrics-folder', path);
                        folderRow.subtitle = this._escapeMarkup(path || _('No folder selected'));
                    }
                } catch {
                    // User cancelled dialog
                }
            });
        });

        const clearFolderBtn = new Gtk.Button({
            icon_name: 'edit-clear-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat', 'error'],
        });
        clearFolderBtn.connect('clicked', () => {
            settings.set_string('local-lyrics-folder', '');
            folderRow.subtitle = this._escapeMarkup(_('No folder selected'));
        });

        settings.connect('changed::local-lyrics-folder', () => {
            folderRow.subtitle = this._escapeMarkup(settings.get_string('local-lyrics-folder') || _('No folder selected'));
        });

        const folderBtnBox = new Gtk.Box({ spacing: 6, valign: Gtk.Align.CENTER });
        folderBtnBox.append(folderBtn);
        folderBtnBox.append(clearFolderBtn);
        folderRow.add_suffix(folderBtnBox);
        localGroup.add(folderRow);

        const getHistoryTracks = () => {
            try {
                const parsed = JSON.parse(settings.get_string('playback-history') || '[]');
                return Array.isArray(parsed) ? parsed.filter(t => t && t.title) : [];
            } catch {
                return [];
            }
        };

        const trackSelectRow = new Adw.ComboRow({
            title: this._escapeMarkup(_('Target Song')),
            subtitle: this._escapeMarkup(_('Choose a recent song or enter custom title & artist')),
        });
        this._addRowIcon(trackSelectRow, 'audio-x-generic-symbolic');

        const titleEntryRow = new Adw.EntryRow({
            title: this._escapeMarkup(_('Track Title')),
        });
        const artistEntryRow = new Adw.EntryRow({
            title: this._escapeMarkup(_('Artist Name')),
        });

        let selectedTrackUrl = '';
        let historyTracks = [];

        const syncSelectedTrack = () => {
            const idx = trackSelectRow.selected;
            if (idx >= 0 && idx < historyTracks.length) {
                const t = historyTracks[idx];
                titleEntryRow.text = t.title || '';
                artistEntryRow.text = t.artist || '';
                selectedTrackUrl = t.url || '';
            } else {
                selectedTrackUrl = '';
            }
        };

        const refreshHistoryDropdown = () => {
            historyTracks = getHistoryTracks().slice(0, 15);
            const labels = historyTracks.map((t, i) => {
                const prefix = i === 0 ? _('Current / Last: ') : '';
                const art = t.artist ? ` \u2014 ${t.artist}` : '';
                return `${prefix}${t.title}${art}`;
            });
            labels.push(_('Custom / Detect from File'));
            trackSelectRow.model = Gtk.StringList.new(labels);
            trackSelectRow.selected = 0;
            syncSelectedTrack();
        };

        trackSelectRow.connect('notify::selected', syncSelectedTrack);
        settings.connect('changed::playback-history', refreshHistoryDropdown);
        refreshHistoryDropdown();

        localGroup.add(trackSelectRow);
        localGroup.add(titleEntryRow);
        localGroup.add(artistEntryRow);

        const cacheDir = GLib.build_filenamev([
            GLib.get_user_cache_dir(),
            'dynamic-music-pill',
            'lyrics',
        ]);
        const indexPath = GLib.build_filenamev([cacheDir, 'index.json']);

        const readIndex = () => {
            if (!GLib.file_test(indexPath, GLib.FileTest.EXISTS)) return [];
            try {
                const [ok, bytes] = GLib.file_get_contents(indexPath);
                if (!ok || !bytes) return [];
                const parsed = JSON.parse(new TextDecoder().decode(bytes));
                return Array.isArray(parsed) ? parsed : [];
            } catch {
                return [];
            }
        };

        const writeIndex = (entries) => {
            GLib.mkdir_with_parents(cacheDir, 0o755);
            const jsonStr = JSON.stringify(entries, null, 2);
            GLib.file_set_contents(indexPath, jsonStr);
            const rev = settings.get_int('lyrics-cache-revision');
            settings.set_int('lyrics-cache-revision', (rev + 1) % 1000000);
        };

        const importedGroup = new Adw.PreferencesGroup({
            title: this._escapeMarkup(_('Imported Lyrics')),
        });
        let importedRows = [];

        const refreshImportedList = () => {
            for (const r of importedRows) {
                importedGroup.remove(r);
            }
            importedRows = [];

            const entries = readIndex();
            if (entries.length === 0) {
                const emptyRow = new Adw.ActionRow({
                    title: this._escapeMarkup(_('No manually imported lyrics yet')),
                    subtitle: this._escapeMarkup(_('Use "Import Lyrics File\u2026" above to attach a .lrc, .ttml, or .txt file to a song.')),
                });
                importedGroup.add(emptyRow);
                importedRows.push(emptyRow);
                return;
            }

            for (const entry of entries) {
                const rowTitle = entry.artist
                    ? `${entry.title} \u2014 ${entry.artist}`
                    : (entry.title || entry.origFileName || _('Unknown Track'));
                const rowSub = entry.origFileName
                    ? `${entry.format || 'LRC'} \u2022 ${entry.origFileName}`
                    : (entry.format || 'LRC');
                const row = new Adw.ActionRow({
                    title: this._escapeMarkup(rowTitle),
                    subtitle: this._escapeMarkup(rowSub),
                });
                this._addRowIcon(row, 'text-x-generic-symbolic');

                const delBtn = new Gtk.Button({
                    icon_name: 'user-trash-symbolic',
                    valign: Gtk.Align.CENTER,
                    css_classes: ['flat', 'error'],
                });
                delBtn.connect('clicked', () => {
                    const current = readIndex();
                    const next = current.filter(e => e.id !== entry.id);
                    if (entry.fileName) {
                        const f = Gio.File.new_for_path(GLib.build_filenamev([cacheDir, entry.fileName]));
                        if (f.query_exists(null)) {
                            try {
                                f.delete(null);
                            } catch {
                                // Ignore delete error
                            }
                        }
                    }
                    writeIndex(next);
                    refreshImportedList();
                });

                row.add_suffix(delBtn);
                importedGroup.add(row);
                importedRows.push(row);
            }
        };

        const openImportFileDialog = () => {
            const dialog = new Gtk.FileDialog({ title: _('Import Lyrics File (.lrc, .ttml, .txt)') });
            const filter = new Gtk.FileFilter();
            filter.set_name(_('Lyrics Files (*.lrc, *.ttml, *.txt)'));
            filter.add_suffix('lrc');
            filter.add_suffix('LRC');
            filter.add_suffix('ttml');
            filter.add_suffix('TTML');
            filter.add_suffix('txt');
            filter.add_suffix('TXT');
            const filterList = new Gio.ListStore({ item_type: Gtk.FileFilter });
            filterList.append(filter);
            dialog.set_filters(filterList);

            dialog.open(window, null, (dlg, res) => {
                let file = null;
                try {
                    file = dlg.open_finish(res);
                } catch {
                    return;
                }
                if (!file) return;

                const srcPath = file.get_path();
                if (!srcPath) return;

                let rawText = '';
                try {
                    const [ok, bytes] = GLib.file_get_contents(srcPath);
                    if (!ok || !bytes) return;
                    rawText = new TextDecoder().decode(bytes);
                } catch {
                    return;
                }

                const origFileName = GLib.path_get_basename(srcPath);
                const extMatch = origFileName.match(/\.([^.]+)$/);
                const ext = extMatch ? extMatch[1].toLowerCase() : 'lrc';
                const format = ext.toUpperCase();

                let trackTitle = titleEntryRow.text.trim();
                let trackArtist = artistEntryRow.text.trim();

                if (!trackTitle) {
                    const tiMatch = rawText.match(/\[ti:([^\]]+)\]/i);
                    const arMatch = rawText.match(/\[ar:([^\]]+)\]/i);
                    if (tiMatch && tiMatch[1].trim()) {
                        trackTitle = tiMatch[1].trim();
                    }
                    if (!trackArtist && arMatch && arMatch[1].trim()) {
                        trackArtist = arMatch[1].trim();
                    }
                }

                if (!trackTitle) {
                    const baseNoExt = origFileName.replace(new RegExp('\\.[^/.]+$'), '').trim();
                    const dashParts = baseNoExt.split(/\s+[-–—]\s+/);
                    if (dashParts.length >= 2) {
                        if (!trackArtist) trackArtist = dashParts[0].trim();
                        trackTitle = dashParts.slice(1).join(' - ').trim();
                    } else {
                        trackTitle = baseNoExt;
                    }
                }

                titleEntryRow.text = trackTitle;
                artistEntryRow.text = trackArtist;

                GLib.mkdir_with_parents(cacheDir, 0o755);
                const idKey = `${trackTitle.toLowerCase()}||${trackArtist.toLowerCase()}||${selectedTrackUrl}`;
                const id = GLib.compute_checksum_for_string(GLib.ChecksumType.MD5, idKey, -1);
                const savedFileName = `imported_${id}.${ext}`;
                const destPath = GLib.build_filenamev([cacheDir, savedFileName]);

                GLib.file_set_contents(destPath, rawText);

                const entries = readIndex().filter(e => e && e.id !== id);
                entries.unshift({
                    id,
                    title: trackTitle,
                    artist: trackArtist,
                    trackUrl: selectedTrackUrl || '',
                    fileName: savedFileName,
                    origFileName,
                    format,
                    importedAt: Date.now(),
                });
                writeIndex(entries);

                refreshImportedList();
                window._layout.addToast(new Adw.Toast({
                    title: _('Imported lyrics for "%s"').replace('%s', trackTitle || origFileName),
                }));
            });
        };

        const importActionRow = new Adw.ActionRow({
            title: this._escapeMarkup(_('Import Lyrics File\u2026')),
            subtitle: this._escapeMarkup(_('Select a local .lrc, .ttml, or .txt lyrics file for the target song')),
        });
        this._addRowIcon(importActionRow, 'document-open-symbolic');

        const importFileBtn = new Gtk.Button({
            label: _('Choose File\u2026'),
            valign: Gtk.Align.CENTER,
            css_classes: ['suggested-action'],
        });
        importFileBtn.connect('clicked', openImportFileDialog);
        importActionRow.add_suffix(importFileBtn);
        importActionRow.activatable_widget = importFileBtn;
        localGroup.add(importActionRow);

        savedLyricsPage.add(localGroup);
        refreshImportedList();
        savedLyricsPage.add(importedGroup);

        window._layout.addPage(savedLyricsPage);
    }

    // =========================================================================
    // 5. STYLE & LAYOUT PAGE (Colors, Dynamic Blur, Transparency, Shadow & Vis)
    // =========================================================================

    _getExtensionDir(uuid) {
        return [GLib.get_user_data_dir(), '/usr/share']
            .map(dir => GLib.build_filenamev([dir, 'gnome-shell', 'extensions', uuid]))
            .find(dir => GLib.file_test(dir, GLib.FileTest.IS_DIR)) ?? null;
    }

    _isDashToPanelInstalled() {
        return this._getExtensionDir('dash-to-panel@jderose9.github.com') !== null;
    }

    _getBmsDir() {
        return this._getExtensionDir('blur-my-shell@aunetx');
    }

    _isBmsInstalled() {
        return this._getBmsDir() !== null;
    }

    _isBmsUnified() {
        const dir = this._getBmsDir();
        if (!dir) return false;
        const candidates = [
            GLib.build_filenamev([dir, 'render', 'dynamic_surface.js']),
            GLib.build_filenamev([dir, 'src', 'render', 'dynamic_surface.js']),
            GLib.build_filenamev([dir, 'effects', 'blur', 'dual_kawase_blur.js']),
            GLib.build_filenamev([dir, 'src', 'effects', 'blur', 'dual_kawase_blur.js']),
        ];
        if (candidates.some(p => GLib.file_test(p, GLib.FileTest.EXISTS))) return true;

        const metaFile = GLib.build_filenamev([dir, 'metadata.json']);
        if (GLib.file_test(metaFile, GLib.FileTest.EXISTS)) {
            try {
                const [ok, contents] = GLib.file_get_contents(metaFile);
                if (ok) {
                    const meta = JSON.parse(new TextDecoder().decode(contents));
                    if (meta && typeof meta.version === 'number' && meta.version >= 76) return true;
                }
            } catch (e) {
                console.debug(`[Dynamic Music Pill Prefs] Failed to read BMS metadata: ${e.message}`);
            }
        }
        return false;
    }

    _isRoundedBlurInstalled() {
        const typelibEnv = GLib.getenv('GI_TYPELIB_PATH');
        if (typelibEnv) {
            for (let dir of typelibEnv.split(':')) {
                if (dir && GLib.file_test(GLib.build_filenamev([dir, 'Blur-1.0.typelib']), GLib.FileTest.EXISTS)) {
                    return true;
                }
            }
        }

        const paths = [
            '/usr/lib/girepository-1.0/Blur-1.0.typelib',
            '/usr/lib64/girepository-1.0/Blur-1.0.typelib',
            '/usr/local/lib/girepository-1.0/Blur-1.0.typelib',
            '/usr/lib/girepository-2.0/Blur-1.0.typelib',
            '/usr/lib64/girepository-2.0/Blur-1.0.typelib',
            '/usr/local/lib/girepository-2.0/Blur-1.0.typelib',
            '/usr/lib/libblur-effect-1.0.so',
            '/usr/lib64/libblur-effect-1.0.so',
            '/usr/local/lib/libblur-effect-1.0.so',
            '/run/current-system/sw/lib/girepository-1.0/Blur-1.0.typelib',
            '/run/current-system/sw/lib/libblur-effect-1.0.so',
            GLib.build_filenamev([GLib.get_home_dir(), '.nix-profile', 'lib', 'girepository-1.0', 'Blur-1.0.typelib']),
            GLib.build_filenamev([GLib.get_home_dir(), '.nix-profile', 'lib', 'libblur-effect-1.0.so']),
            '/nix/var/nix/profiles/default/lib/girepository-1.0/Blur-1.0.typelib',
            '/nix/var/nix/profiles/default/lib/libblur-effect-1.0.so',
        ];
        return paths.some(p => GLib.file_test(p, GLib.FileTest.EXISTS));
    }

    _buildStylePage(window, settings) {
        const stylePage = new Adw.PreferencesPage({
            title: _('Style & Layout'),
            icon_name: 'applications-graphics-symbolic',
        });

        stylePage.add(createPillPreview(settings, this._isDashToPanelInstalled()));

        // --- Group 1: Theme & Custom Colors ---
        const colorGroup = new Adw.PreferencesGroup({
            title: _('Custom Colors'),
        });

        const { row: lightModeRow } = this._createSwitchRow(settings, {
            key: 'light-mode',
            title: _('Light Mode'),
            subtitle: _('Use a bright pastel palette for dynamic backgrounds and dark text/icons'),
            icon: 'weather-clear-symbolic',
        });
        colorGroup.add(lightModeRow);

        const { row: syncAccentRow } = this._createSwitchRow(settings, {
            key: 'sync-accent-color',
            title: _('Sync GNOME Accent Color'),
            subtitle: _('Dynamically change the GNOME Shell accent color to match the album art'),
            icon: 'preferences-color-symbolic',
        });
        colorGroup.add(syncAccentRow);

        const { expander: customColorExpander } = this._createExpanderSwitchRow(settings, {
            key: 'use-custom-colors',
            title: _('Use Custom Colors'),
            subtitle: _('Override dynamic colors'),
            icon: 'applications-graphics-symbolic',
        });

        customColorExpander.add_row(this._createColorRow(settings, {
            key: 'custom-bg-color',
            title: _('Background Color'),
            sensitiveKey: 'use-custom-colors',
        }));
        customColorExpander.add_row(this._createColorRow(settings, {
            key: 'custom-text-color',
            title: _('Text Color'),
            sensitiveKey: 'use-custom-colors',
        }));
        customColorExpander.add_row(this._createColorRow(settings, {
            key: 'custom-vis-color',
            title: _('Visualizer Color'),
            sensitiveKey: 'use-custom-colors',
        }));

        colorGroup.add(customColorExpander);
        stylePage.add(colorGroup);

        // --- Group 2: Dynamic Blur (Blur my Shell) ---
        const bmsInstalled = this._isBmsInstalled();
        const bmsUnified = this._isBmsUnified();
        const roundedInstalled = this._isRoundedBlurInstalled();
        const hasBlurDeps = bmsUnified || (bmsInstalled && roundedInstalled);

        const checkPrefsBlurDeps = () => {
            if (this._isBmsUnified()) return true;
            const bms = this._isBmsInstalled();
            const round = this._isRoundedBlurInstalled();
            if (!bms || !round) {
                const missing = [];
                if (!bms) missing.push('"Blur my Shell"');
                if (!round) missing.push('"gnome-rounded-blur"');
                const msg = _('Please install %s for dynamic blur.').replace('%s', missing.join(' ' + _('and') + ' '));
                window._layout.addToast(new Adw.Toast({ title: msg }));
                return false;
            }
            return true;
        };

        const blurGroup = new Adw.PreferencesGroup({
            title: _('Dynamic Blur (Blur my Shell)'),
            description: bmsUnified
                ? _('Apply native Dual Kawase Gaussian blur behind the pill and pop-up.')
                : _('Apply Gaussian blur behind the pill and pop-up using Blur my Shell or gnome-rounded-blur.'),
        });

        if (!hasBlurDeps) {
            const missing = [];
            if (!bmsInstalled) missing.push('"Blur my Shell"');
            if (!roundedInstalled && !bmsUnified) missing.push('"gnome-rounded-blur"');
            const blurNote = new Gtk.Label({
                label: _('Note: Dynamic blur requires %s to be installed.').replace('%s', missing.join(' ' + _('and') + ' ')),
                wrap: true,
                xalign: 0,
                css_classes: ['dim-label'],
                margin_top: 6,
                margin_bottom: 6,
                margin_start: 12,
                margin_end: 12,
            });
            blurGroup.add(blurNote);
        }

        const { row: blurPillRow, toggle: blurPillToggle } = this._createSwitchRow(settings, {
            key: 'enable-blur-pill',
            title: _('Enable Blur for Pill'),
            subtitle: _('Blur the background behind the music pill'),
            icon: 'weather-fog-symbolic',
        });
        blurPillToggle.connect('state-set', (_sw, state) => {
            if (state && !checkPrefsBlurDeps()) return true;
            return false;
        });
        blurGroup.add(blurPillRow);

        const { row: blurPopupRow, toggle: blurPopupToggle } = this._createSwitchRow(settings, {
            key: 'enable-blur-popup',
            title: _('Enable Blur for Pop-up'),
            subtitle: _('Blur the background behind the expanded player pop-up'),
            icon: 'weather-fog-symbolic',
        });
        blurPopupToggle.connect('state-set', (_sw, state) => {
            if (state && !checkPrefsBlurDeps()) return true;
            return false;
        });
        blurGroup.add(blurPopupRow);

        const { row: blurBlendRow } = this._createSwitchRow(settings, {
            key: 'blur-blend-color',
            title: _('Tint Blur with Album Art Color'),
            subtitle: _('Blend dynamic album colors over the blurred background instead of neutral frosted glass'),
        });
        blurGroup.add(blurBlendRow);

        const blurSigmaRow = this._createSpinRow(settings, {
            key: 'blur-sigma',
            title: _('Blur Radius (Sigma)'),
            subtitle: _('Strength of the Gaussian blur effect'),
            lower: 0,
            upper: 100,
            step: 2,
        });

        if (bmsUnified) {
            const { row: bmsFollowRow } = this._createSwitchRow(settings, {
                key: 'bms-follow-pipeline',
                title: _('Follow Blur my Shell Pipelines'),
                subtitle: _('Use the blur pipelines and effects configured in Blur my Shell'),
            });
            blurGroup.add(bmsFollowRow);

            const updateSigmaRowState = () => {
                const follow = settings.get_boolean('bms-follow-pipeline');
                blurSigmaRow.sensitive = !follow;
                blurSigmaRow.subtitle = this._escapeMarkup(follow
                    ? _('Controlled by Blur my Shell pipeline')
                    : _('Strength of the Gaussian blur effect'));
            };
            updateSigmaRowState();
            settings.connect('changed::bms-follow-pipeline', updateSigmaRowState);
        }

        blurGroup.add(blurSigmaRow);

        const bmsLinkRow = new Adw.ActionRow({
            title: this._escapeMarkup(_('Blur my Shell Extension')),
            subtitle: this._escapeMarkup(bmsUnified
                ? _('Native Dual Kawase blur backend active (v76+)')
                : _('Recommended for native Wayland dynamic blur')),
        });
        const bmsBtn = new Gtk.Button({
            label: _('GitHub'),
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        bmsBtn.connect('clicked', () => Gio.AppInfo.launch_default_for_uri('https://github.com/aunetx/blur-my-shell', null));
        bmsLinkRow.add_suffix(bmsBtn);
        blurGroup.add(bmsLinkRow);

        if (!bmsUnified) {
            const bmsGuideRow = new Adw.ActionRow({
                title: this._escapeMarkup(_('gnome-rounded-blur Library')),
                subtitle: this._escapeMarkup(_('Installation guide for native rounded corners blur')),
            });
            const bmsGuideBtn = new Gtk.Button({
                label: _('Guide'),
                valign: Gtk.Align.CENTER,
                css_classes: ['flat'],
            });
            bmsGuideBtn.connect('clicked', () => Gio.AppInfo.launch_default_for_uri('https://github.com/aunetx/blur-my-shell/blob/master/scripts/GUIDE.md', null));
            bmsGuideRow.add_suffix(bmsGuideBtn);
            blurGroup.add(bmsGuideRow);
        }

        stylePage.add(blurGroup);

        // Mutual exclusion between Blur and Transparency
        settings.connect('changed::enable-blur-pill', () => {
            if (settings.get_boolean('enable-blur-pill')) {
                if (!checkPrefsBlurDeps()) {
                    settings.set_boolean('enable-blur-pill', false);
                    return;
                }
                if (settings.get_boolean('enable-transparency')) {
                    settings.set_boolean('enable-transparency', false);
                }
            }
        });
        settings.connect('changed::enable-blur-popup', () => {
            if (settings.get_boolean('enable-blur-popup')) {
                if (!checkPrefsBlurDeps()) {
                    settings.set_boolean('enable-blur-popup', false);
                    return;
                }
                if (settings.get_boolean('popup-follow-transparency')) {
                    settings.set_boolean('popup-follow-transparency', false);
                }
            }
        });
        settings.connect('changed::enable-transparency', () => {
            if (settings.get_boolean('enable-transparency') && settings.get_boolean('enable-blur-pill')) {
                settings.set_boolean('enable-blur-pill', false);
            }
        });
        settings.connect('changed::popup-follow-transparency', () => {
            if (settings.get_boolean('popup-follow-transparency') && settings.get_boolean('enable-blur-popup')) {
                settings.set_boolean('enable-blur-popup', false);
            }
        });

        // --- Group 3: Background & Transparency ExpanderRow ---
        const transGroup = new Adw.PreferencesGroup({
            title: _('Background and Transparency'),
        });

        const { expander: transExpander } = this._createExpanderSwitchRow(settings, {
            key: 'enable-transparency',
            title: _('Enable Transparency'),
            subtitle: _('Switch between a solid theme background and a custom transparent look'),
            icon: 'preferences-desktop-wallpaper-symbolic',
        });

        transExpander.add_row(this._createSpinRow(settings, {
            key: 'transparency-strength',
            title: _('Background Opacity'),
            subtitle: _('Adjust transparency level'),
            lower: 0,
            upper: 100,
            step: 5,
            sensitiveKey: 'enable-transparency',
        }));

        transExpander.add_row(this._createSwitchRow(settings, {
            key: 'transparency-art',
            title: _('Apply to Album Art'),
            sensitiveKey: 'enable-transparency',
        }).row);

        transExpander.add_row(this._createSwitchRow(settings, {
            key: 'transparency-text',
            title: _('Apply to Text'),
            sensitiveKey: 'enable-transparency',
        }).row);

        transExpander.add_row(this._createSwitchRow(settings, {
            key: 'transparency-vis',
            title: _('Apply to Visualizer'),
            sensitiveKey: 'enable-transparency',
        }).row);

        transGroup.add(transExpander);
        stylePage.add(transGroup);

        // --- Group 4: Shape, Borders & Main Pill Shadow ---
        const shadowGroup = new Adw.PreferencesGroup({
            title: _('Main Pill Shadow'),
        });

        shadowGroup.add(this._createSpinRow(settings, {
            key: 'border-radius',
            title: _('Corner Radius'),
            subtitle: _('Roundness of the widget edges (0 = Square, 25 = Pill)'),
            icon: 'preferences-desktop-appearance-symbolic',
            lower: 0,
            upper: 50,
            step: 1,
        }));

        shadowGroup.add(this._createSpinRow(settings, {
            key: 'edge-margin',
            title: _('Outer Edge Margin'),
            subtitle: _('Spacing before the album art and after the visualizer'),
            lower: 0,
            upper: 50,
            step: 1,
        }));

        shadowGroup.add(this._createSwitchRow(settings, {
            key: 'show-pill-border',
            title: _('Show Pill Outline'),
            subtitle: _('Display a subtle border around the main pill'),
        }).row);

        const { expander: shadowExpander } = this._createExpanderSwitchRow(settings, {
            key: 'enable-shadow',
            title: _('Enable Shadow'),
            icon: 'weather-overcast-symbolic',
        });

        shadowExpander.add_row(this._createSpinRow(settings, {
            key: 'shadow-opacity',
            title: _('Shadow Intensity'),
            lower: 0,
            upper: 100,
            step: 5,
            sensitiveKey: 'enable-shadow',
        }));

        shadowExpander.add_row(this._createSpinRow(settings, {
            key: 'shadow-blur',
            title: _('Shadow Blur'),
            lower: 0,
            upper: 50,
            step: 1,
            sensitiveKey: 'enable-shadow',
        }));

        shadowGroup.add(shadowExpander);
        stylePage.add(shadowGroup);

        window._layout.addPage(stylePage);

        // --- Visualizer page ---
        const visualizerPage = new Adw.PreferencesPage({
            title: _('Audio Visualizers'),
            icon_name: 'audio-volume-high-symbolic',
        });
        visualizerPage.add(createPillPreview(settings, this._isDashToPanelInstalled()));

        const lookGroup = new Adw.PreferencesGroup({
            title: _('Audio Visualizers'),
        });

        lookGroup.add(createVisualizerRow(settings));

        const cavaNote = new Gtk.Label({
            label: _("Note: 'Real-Time' mode requires the 'cava' package to be installed on your Linux system."),
            wrap: true,
            xalign: 0,
            css_classes: ['dim-label'],
            margin_top: 6,
            margin_bottom: 6,
            margin_start: 12,
            margin_end: 12,
        });
        lookGroup.add(cavaNote);

        const visBarsRow = this._createSpinRow(settings, {
            key: 'visualizer-bars',
            title: _('Visualizer Bar Count'),
            subtitle: _('Number of bars displayed in the animation'),
            lower: 2,
            upper: 32,
            step: 1,
        });
        lookGroup.add(visBarsRow);

        const visWidthRow = this._createSpinRow(settings, {
            key: 'visualizer-bar-width',
            title: _('Visualizer Bar Width'),
            subtitle: _('Thickness of individual bars (pixels)'),
            lower: 1,
            upper: 10,
            step: 1,
        });
        lookGroup.add(visWidthRow);

        const visHeightRow = this._createSpinRow(settings, {
            key: 'visualizer-height',
            title: _('Visualizer Height'),
            subtitle: _('Maximum height of the visualizer (auto-clamped to pill height)'),
            lower: 10,
            upper: 100,
            step: 2,
        });
        lookGroup.add(visHeightRow);

        const visPaddingRow = this._createSpinRow(settings, {
            key: 'visualizer-padding',
            title: _('Visualizer Margin'),
            subtitle: _('Distance between the text and the wave animation'),
            lower: 0,
            upper: 50,
            step: 1,
        });
        lookGroup.add(visPaddingRow);

        const updateVisSensitivity = () => {
            const enabled = settings.get_int('visualizer-style') !== 0;
            visBarsRow.sensitive = enabled;
            visWidthRow.sensitive = enabled;
            visHeightRow.sensitive = enabled;
            visPaddingRow.sensitive = enabled;
        };
        settings.connect('changed::visualizer-style', updateVisSensitivity);
        updateVisSensitivity();

        // --- Pop-up Visualizer ExpanderRow (Under Main Pill Visualizer) ---
        const { expander: popVisExpander } = this._createExpanderSwitchRow(settings, {
            key: 'popup-show-visualizer',
            title: _('Show Visualizer in Pop-up'),
            subtitle: _('Enable audio visualizer bars inside the expanded player'),
            icon: 'audio-volume-high-symbolic',
        });

        const { row: hidePillVisRow } = this._createSwitchRow(settings, {
            key: 'popup-hide-pill-visualizer',
            title: _('Hide Pill Visualizer'),
            subtitle: _('Creates a "moving" effect by hiding the main pill visualizer'),
            sensitiveKey: 'popup-show-visualizer',
        });
        popVisExpander.add_row(hidePillVisRow);

        popVisExpander.add_row(this._createSpinRow(settings, {
            key: 'popup-visualizer-bars',
            title: _('Popup Visualizer Bar Count'),
            lower: 2,
            upper: 64,
            step: 1,
            sensitiveKey: 'popup-show-visualizer',
        }));

        popVisExpander.add_row(this._createSpinRow(settings, {
            key: 'popup-visualizer-bar-width',
            title: _('Popup Visualizer Bar Width'),
            lower: 1,
            upper: 20,
            step: 1,
            sensitiveKey: 'popup-show-visualizer',
        }));

        popVisExpander.add_row(this._createSpinRow(settings, {
            key: 'popup-visualizer-height',
            title: _('Popup Visualizer Height'),
            lower: 20,
            upper: 200,
            step: 5,
            sensitiveKey: 'popup-show-visualizer',
        }));

        lookGroup.add(popVisExpander);

        visualizerPage.add(lookGroup);
        window._layout.addPage(visualizerPage);
    }

    // =========================================================================
    // 6. SYSTEM & RESET PAGE (Compatibility, App Mappings, Cache, Backup & Reset)
    // =========================================================================

    _buildSystemPage(window, settings) {
        const systemPage = new Adw.PreferencesPage({
            title: _('System'),
            icon_name: 'utilities-terminal-symbolic',
        });

        // --- Group 2: System, Compatibility & Player Filtering ---
        const compatGroup = new Adw.PreferencesGroup({
            title: _('System'),
        });

        compatGroup.add(this._createSwitchRow(settings, {
            key: 'hide-default-player',
            title: _('Hide Default GNOME Player'),
            subtitle: _('Remove the duplicate built-in media controls'),
            icon: 'audio-speakers-symbolic',
        }).row);

        compatGroup.add(this._createSwitchRow(settings, {
            key: 'enable-gamemode',
            title: _('Game Mode'),
            subtitle: _('Disable animations when a fullscreen app is active'),
            icon: 'input-gaming-symbolic',
        }).row);

        compatGroup.add(this._createSwitchRow(settings, {
            key: 'compatibility-delay',
            title: _('Slow Player Workaround'),
            subtitle: _('Adds a slight delay to track changes (fixes sync issues)'),
            icon: 'preferences-system-time-symbolic',
        }).row);

        const filterModeRow = this._createIntComboRow(settings, {
            key: 'player-filter-mode',
            title: _('Player Filter Mode'),
            subtitle: _('Choose how to filter media players (e.g. browsers)'),
            icon: 'view-list-symbolic',
            labels: [
                _('Off (Allow All)'),
                _('Blacklist (Exclude listed)'),
                _('Whitelist (Only allow listed)'),
            ],
        });
        compatGroup.add(filterModeRow);

        const filterListRow = new Adw.EntryRow({
            title: _('Filtered Players (comma separated)'),
            text: settings.get_string('player-filter-list'),
        });
        settings.bind('player-filter-list', filterListRow, 'text', Gio.SettingsBindFlags.DEFAULT);
        compatGroup.add(filterListRow);

        const detectedPlayersRow = new Adw.ActionRow({
            title: _('Detected Players'),
            subtitle: _('Click an active player to add it to the filter list'),
        });

        const refreshBtn = new Gtk.Button({
            icon_name: 'view-refresh-symbolic',
            valign: Gtk.Align.CENTER,
            margin_end: 10,
            css_classes: ['flat'],
        });
        detectedPlayersRow.add_prefix(refreshBtn);

        const playerBox = new Gtk.Box({ spacing: 6, valign: Gtk.Align.CENTER });
        detectedPlayersRow.add_suffix(playerBox);

        const updateDetected = () => {
            let child = playerBox.get_first_child();
            while (child) {
                const next = child.get_next_sibling();
                playerBox.remove(child);
                child = next;
            }

            const connection = Gio.bus_get_sync(Gio.BusType.SESSION, null);
            connection.call(
                'org.freedesktop.DBus',
                '/org/freedesktop/DBus',
                'org.freedesktop.DBus',
                'ListNames',
                null,
                null,
                Gio.DBusCallFlags.NONE,
                -1,
                null,
                (c, res) => {
                    let r;
                    try {
                        r = c.call_finish(res);
                    } catch (e) {
                        console.debug(`[Dynamic Music Pill Prefs] ListNames error: ${e.message}`);
                        return;
                    }
                    const names = r.deep_unpack()[0];
                    const mpris = names.filter(n => n.startsWith('org.mpris.MediaPlayer2.'));
                    const apps = [...new Set(mpris.map(n => n.replace('org.mpris.MediaPlayer2.', '').split('.')[0]))];

                    if (apps.length === 0) {
                        playerBox.append(new Gtk.Label({ label: _('No players found') }));
                    } else {
                        apps.forEach(app => {
                            const btn = new Gtk.Button({ label: app, css_classes: ['suggested-action'] });
                            btn.connect('clicked', () => {
                                const current = settings.get_string('player-filter-list');
                                const list = current.split(',').map(s => s.trim()).filter(s => s.length > 0);
                                if (!list.includes(app)) {
                                    list.push(app);
                                    settings.set_string('player-filter-list', list.join(', '));
                                }
                            });
                            playerBox.append(btn);
                        });
                    }
                }
            );
        };

        refreshBtn.connect('clicked', updateDetected);
        updateDetected();

        const updateFilterSensitivity = () => {
            const active = settings.get_int('player-filter-mode') !== 0;
            filterListRow.set_sensitive(active);
            detectedPlayersRow.set_sensitive(active);
        };
        settings.connect('changed::player-filter-mode', updateFilterSensitivity);
        updateFilterSensitivity();

        compatGroup.add(detectedPlayersRow);
        systemPage.add(compatGroup);

        // --- Group 3: App ID Mapping Guide & Saved Mappings ---
        const mappingHelpGroup = new Adw.PreferencesGroup();
        const helpExpander = new Adw.ExpanderRow({
            title: _('How to find the correct App ID?'),
            subtitle: _('Click here for a quick guide and examples'),
        });
        this._addRowIcon(helpExpander, 'dialog-information-symbolic');

        const helpLabel = new Gtk.Label({
            label: _('To allow the extension to open/close your player, you need to provide its exact window name (App ID).\n\n' +
                '<b>Common Examples:</b>\n' +
                '• Spotify (Flatpak): <b>com.spotify.Client</b>\n' +
                '• VLC: <b>vlc</b>\n' +
                '• YouTube Music (Web App): <b>youtube-music</b>\n' +
                '• High Tide: <b>io.github.nokse22.high-tide</b>\n' +
                '• Browsers: <b>chromium</b>, <b>firefox</b>, <b>brave-browser</b>\n\n' +
                '<b>How to find it manually:</b>\n' +
                '1. Press <b>Alt + F2</b>, type <b>lg</b>, and press Enter.\n' +
                '2. Click on the <b>Windows</b> tab in the top right corner.\n' +
                '3. Find your music player in the list.\n' +
                '4. Look at the <b>wmclass:</b> or <b>app:</b> field. That is your App ID! <i>(Remove the .desktop part)</i>\n' +
                '5. Press Esc to close the debugger.'),
            use_markup: true,
            justify: Gtk.Justification.LEFT,
            xalign: 0,
            wrap: true,
            margin_top: 15,
            margin_bottom: 15,
            margin_start: 15,
            margin_end: 15,
        });

        helpExpander.add_row(helpLabel);
        mappingHelpGroup.add(helpExpander);
        systemPage.add(mappingHelpGroup);

        const appMappingGroup = new Adw.PreferencesGroup({
            title: _('Saved App Mappings'),
            description: _('Edit the target App ID for manually mapped players, or remove them.'),
        });
        systemPage.add(appMappingGroup);

        const activePlayersGroup = new Adw.PreferencesGroup({
            title: _('Running Players Detection'),
            description: _('Click on a detected player to automatically fill the mapping.'),
        });
        systemPage.add(activePlayersGroup);

        let savedMappingRows = [];
        let detectedPlayerRows = [];
        let isRefreshingMappings = false;
        const activeSourceIds = new Set();
        window.connect('close-request', () => {
            for (const sourceId of activeSourceIds)
                GLib.Source.remove(sourceId);
            activeSourceIds.clear();
            return false;
        });

        const refreshMappingRow = new Adw.ActionRow({
            title: _('Refresh List'),
            subtitle: _('Click to scan for active players again'),
        });
        const refreshMappingBtn = new Gtk.Button({
            icon_name: 'view-refresh-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        refreshMappingRow.add_suffix(refreshMappingBtn);
        activePlayersGroup.add(refreshMappingRow);

        const updateDetectedPlayers = () => {
            for (const r of detectedPlayerRows) {
                activePlayersGroup.remove(r);
            }
            detectedPlayerRows = [];

            const connection = Gio.bus_get_sync(Gio.BusType.SESSION, null);
            connection.call(
                'org.freedesktop.DBus',
                '/org/freedesktop/DBus',
                'org.freedesktop.DBus',
                'ListNames',
                null,
                null,
                Gio.DBusCallFlags.NONE,
                -1,
                null,
                (c, res) => {
                    let r;
                    try {
                        r = c.call_finish(res);
                    } catch (e) {
                        console.debug(`[Dynamic Music Pill Prefs] Error fetching DBus names: ${e.message}`);
                        return;
                    }
                    const names = r.deep_unpack()[0];
                    const mprisNames = names.filter(n => n.startsWith('org.mpris.MediaPlayer2.'));

                    if (mprisNames.length === 0) {
                        activePlayersGroup.set_description(_('No active players detected. Open a music app first!'));
                    } else {
                        activePlayersGroup.set_description(_('Select a player to help the extension identify it:'));

                        mprisNames.forEach(fullBusName => {
                            let shortName = fullBusName.replace('org.mpris.MediaPlayer2.', '');
                            if (shortName.includes('.instance')) {
                                shortName = shortName.split('.instance')[0];
                            }

                            const currentMapStr = settings.get_string('app-name-mapping') || '';
                            if (currentMapStr.includes(shortName + ':')) {
                                return;
                            }

                            const row = new Adw.ActionRow({
                                title: this._escapeMarkup(shortName),
                                subtitle: this._escapeMarkup(`Bus: ${fullBusName}`),
                            });

                            const btn = new Gtk.Button({
                                label: _('Use This'),
                                css_classes: ['suggested-action'],
                                valign: Gtk.Align.CENTER,
                            });

                            btn.connect('clicked', () => {
                                const currentVal = settings.get_string('app-name-mapping');
                                if (currentVal.includes(shortName + ':')) return;

                                const newVal = currentVal
                                    ? `${currentVal},${shortName}:ENTER_APP_ID_HERE`
                                    : `${shortName}:ENTER_APP_ID_HERE`;
                                settings.set_string('app-name-mapping', newVal);

                                const id = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                                    activeSourceIds.delete(id);
                                    refreshAppMappings();
                                    updateDetectedPlayers();
                                    return GLib.SOURCE_REMOVE;
                                });
                                activeSourceIds.add(id);
                            });

                            row.add_suffix(btn);
                            activePlayersGroup.add(row);
                            detectedPlayerRows.push(row);
                        });
                    }
                }
            );
        };

        const refreshAppMappings = () => {
            if (isRefreshingMappings) return;
            isRefreshingMappings = true;

            for (const r of savedMappingRows) {
                appMappingGroup.remove(r);
            }
            savedMappingRows = [];

            const mapStr = settings.get_string('app-name-mapping') || '';
            const pairs = mapStr.split(',').filter(p => p.trim() !== '');

            if (pairs.length === 0) {
                appMappingGroup.set_description(_('No manual mappings saved.'));
                isRefreshingMappings = false;
                return;
            }

            appMappingGroup.set_description(_('Type the correct App ID, then hit Enter or click the Save icon!'));

            pairs.forEach(pair => {
                const parts = pair.split(':');
                if (parts.length >= 2) {
                    const mprisName = parts[0].trim();
                    const targetId = parts.slice(1).join(':').trim();

                    const row = new Adw.EntryRow({
                        title: this._escapeMarkup(mprisName),
                        text: targetId,
                    });

                    const btnBox = new Gtk.Box({ spacing: 6, valign: Gtk.Align.CENTER });

                    const saveBtn = new Gtk.Button({
                        icon_name: 'document-save-symbolic',
                        valign: Gtk.Align.CENTER,
                        css_classes: ['flat', 'suggested-action'],
                        tooltip_text: _('Save App ID'),
                    });

                    const saveAction = () => {
                        const newId = row.text.trim();
                        if (newId === '') return;

                        const currentStr = settings.get_string('app-name-mapping') || '';
                        const currentPairs = currentStr.split(',').filter(p => p.trim() !== '');

                        const newPairs = currentPairs.map(p => {
                            if (p.startsWith(mprisName + ':')) {
                                return `${mprisName}:${newId}`;
                            }
                            return p;
                        });

                        settings.set_string('app-name-mapping', newPairs.join(','));

                        saveBtn.set_icon_name('object-select-symbolic');
                        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
                            activeSourceIds.delete(id);
                            if (saveBtn) saveBtn.set_icon_name('document-save-symbolic');
                            return GLib.SOURCE_REMOVE;
                        });
                        activeSourceIds.add(id);
                    };

                    saveBtn.connect('clicked', saveAction);
                    row.connect('apply', saveAction);

                    const deleteBtn = new Gtk.Button({
                        icon_name: 'user-trash-symbolic',
                        valign: Gtk.Align.CENTER,
                        css_classes: ['flat', 'destructive-action'],
                        tooltip_text: _('Delete Mapping'),
                    });

                    deleteBtn.connect('clicked', () => {
                        const currentStr = settings.get_string('app-name-mapping') || '';
                        const currentPairs = currentStr.split(',').filter(p => p.trim() !== '');
                        const newPairs = currentPairs.filter(p => !p.startsWith(mprisName + ':'));
                        settings.set_string('app-name-mapping', newPairs.join(','));

                        const id = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                            activeSourceIds.delete(id);
                            refreshAppMappings();
                            updateDetectedPlayers();
                            return GLib.SOURCE_REMOVE;
                        });
                        activeSourceIds.add(id);
                    });

                    btnBox.append(saveBtn);
                    btnBox.append(deleteBtn);
                    row.add_suffix(btnBox);

                    appMappingGroup.add(row);
                    savedMappingRows.push(row);
                }
            });

            isRefreshingMappings = false;
        };

        refreshMappingBtn.connect('clicked', updateDetectedPlayers);
        refreshAppMappings();
        updateDetectedPlayers();

        window._layout.addPage(systemPage);

        const backupPage = new Adw.PreferencesPage({
            title: _('Backup & Restore'),
            icon_name: 'document-save-symbolic',
        });

        // --- Group 4: Backup & Restore ---
        const backupGroup = new Adw.PreferencesGroup({
            title: this._escapeMarkup(_('Backup & Restore')),
        });

        const exportRow = new Adw.ActionRow({ title: _('Export Settings') });
        this._addRowIcon(exportRow, 'document-save-symbolic');
        const exportBtn = new Gtk.Button({ label: _('Export'), valign: Gtk.Align.CENTER });
        exportBtn.connect('clicked', () => {
            const data = {};
            PREFS_KEYS.forEach(k => {
                data[k] = settings.get_value(k).deep_unpack();
            });
            const dialog = new Gtk.FileDialog({
                title: _('Save Settings'),
                initial_name: 'music-pill-backup.json',
            });
            dialog.save(null, null, (dlg, res) => {
                try {
                    const file = dlg.save_finish(res);
                    if (file) {
                        const bytes = new GLib.Bytes(new TextEncoder().encode(JSON.stringify(data, null, 2)));
                        file.replace_contents_bytes_async(bytes, null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null, null);
                    }
                } catch (e) {
                    console.debug(`[Dynamic Music Pill Prefs] Export settings error: ${e.message}`);
                }
            });
        });
        exportRow.add_suffix(exportBtn);
        backupGroup.add(exportRow);

        const importRow = new Adw.ActionRow({ title: _('Import Settings') });
        this._addRowIcon(importRow, 'document-open-symbolic');
        const importBtn = new Gtk.Button({ label: _('Import'), valign: Gtk.Align.CENTER });
        importBtn.connect('clicked', () => {
            const dialog = new Gtk.FileDialog({ title: _('Open Settings Backup') });
            dialog.open(null, null, (dlg, res) => {
                try {
                    const file = dlg.open_finish(res);
                    if (file) {
                        file.load_contents_async(null, (f, r) => {
                            try {
                                const [ok, contents] = f.load_contents_finish(r);
                                if (ok) {
                                    const data = JSON.parse(new TextDecoder().decode(contents));
                                    PREFS_KEYS.forEach(k => {
                                        if (data[k] !== undefined) {
                                            const type = settings.get_default_value(k).get_type_string();
                                            settings.set_value(k, new GLib.Variant(type, data[k]));
                                        }
                                    });
                                    refreshAppMappings();
                                    updateDetectedPlayers();
                                }
                            } catch (e) {
                                console.debug(`[Dynamic Music Pill Prefs] Import settings parse error: ${e.message}`);
                            }
                        });
                    }
                } catch (e) {
                    console.debug(`[Dynamic Music Pill Prefs] Import settings dialog error: ${e.message}`);
                }
            });
        });
        importRow.add_suffix(importBtn);
        backupGroup.add(importRow);
        backupPage.add(backupGroup);

        // --- Group 5: Art Cache ---
        const cacheGroup = new Adw.PreferencesGroup({
            title: _('Art Cache'),
        });

        const ownCacheDir = GLib.build_filenamev([GLib.get_user_cache_dir(), 'dynamic-music-pill', 'art']);

        const getCacheInfo = () => {
            const dir = Gio.File.new_for_path(ownCacheDir);
            if (!dir.query_exists(null)) return { count: 0, size: 0 };
            try {
                const en = dir.enumerate_children('standard::size', Gio.FileQueryInfoFlags.NONE, null);
                let count = 0;
                let size = 0;
                let fi;
                while ((fi = en.next_file(null)) !== null) {
                    count++;
                    size += fi.get_size();
                }
                en.close(null);
                return { count, size };
            } catch (e) {
                console.debug(`[Dynamic Music Pill Prefs] Cache info error: ${e.message}`);
                return { count: 0, size: 0 };
            }
        };

        const formatSize = (bytes) => {
            if (bytes < 1024) return `${bytes} B`;
            if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
            return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
        };

        const buildCacheSubtitle = (info) => `${info.count} ${_('covers cached')}  —  ${formatSize(info.size)}`;

        const cacheRow = new Adw.ActionRow({
            title: _('Album Art Cache'),
            subtitle: buildCacheSubtitle(getCacheInfo()),
        });
        this._addRowIcon(cacheRow, 'folder-pictures-symbolic');

        const clearCacheBtn = new Gtk.Button({
            label: _('Clear'),
            valign: Gtk.Align.CENTER,
            css_classes: ['destructive-action'],
        });
        clearCacheBtn.connect('clicked', () => {
            const dir = Gio.File.new_for_path(ownCacheDir);
            if (dir.query_exists(null)) {
                try {
                    const en = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
                    let fi;
                    while ((fi = en.next_file(null)) !== null) {
                        dir.get_child(fi.get_name()).delete(null);
                    }
                    en.close(null);
                } catch (e) {
                    console.debug(`[Dynamic Music Pill Prefs] Cache clear error: ${e.message}`);
                }
            }
            cacheRow.subtitle = buildCacheSubtitle(getCacheInfo());
        });

        cacheRow.add_suffix(clearCacheBtn);
        cacheGroup.add(cacheRow);
        backupPage.add(cacheGroup);

        // --- Group 6: Danger Zone ---
        const resetGroup = new Adw.PreferencesGroup({
            title: _('Danger Zone'),
        });
        const resetRow = new Adw.ActionRow({
            title: _('Factory Reset'),
        });
        this._addRowIcon(resetRow, 'edit-clear-all-symbolic');
        const resetBtn = new Gtk.Button({
            label: _('Reset All'),
            valign: Gtk.Align.CENTER,
            css_classes: ['destructive-action'],
        });
        resetBtn.connect('clicked', () => {
            PREFS_KEYS.forEach(k => settings.reset(k));
            refreshAppMappings();
            updateDetectedPlayers();
        });
        resetRow.add_suffix(resetBtn);
        resetGroup.add(resetRow);
        backupPage.add(resetGroup);

        window._layout.addPage(backupPage);
    }

    // =========================================================================
    // 7. ABOUT & CHANGELOG PAGE (Project Info, Links & What's New)
    // =========================================================================

    _buildAboutPage(window) {
        const aboutPage = new Adw.PreferencesPage({
            title: _('About'),
            icon_name: 'help-about-symbolic',
        });

        // --- Group 1: Project Overview & Support Links ---
        const supportGroup = new Adw.PreferencesGroup({
            title: _('Support the Project'),
        });

        const versionName = this.metadata['version-name'] || '1.6';
        const infoRow = new Adw.ActionRow({
            title: this.metadata.name || 'Dynamic Music Pill',
            subtitle: `v${versionName} • GNOME Shell Extension`,
        });
        this._addRowIcon(infoRow, 'audio-x-generic-symbolic');

        const weblateBtn = new Gtk.Button({
            label: 'Weblate',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        weblateBtn.connect('clicked', () => {
            Gio.AppInfo.launch_default_for_uri('https://hosted.weblate.org/engage/dynamic-music-pill/', null);
        });
        infoRow.add_suffix(weblateBtn);
        supportGroup.add(infoRow);

        const githubRow = new Adw.ActionRow({
            title: _('Source Code'),
            subtitle: _('Report bugs or view source on GitHub'),
        });
        this._addRowIcon(githubRow, 'system-software-install-symbolic');
        const githubBtn = new Gtk.Button({
            icon_name: 'external-link-symbolic',
            valign: Gtk.Align.CENTER,
        });
        githubBtn.connect('clicked', () => {
            Gio.AppInfo.launch_default_for_uri('https://github.com/Andbal23/dynamic-music-pill', null);
        });
        githubRow.add_suffix(githubBtn);
        supportGroup.add(githubRow);

        const kofiRow = new Adw.ActionRow({
            title: _('Support on Ko-fi'),
            subtitle: _('Buy me a coffee on Ko-fi'),
        });
        this._addRowIcon(kofiRow, 'emblem-favorite-symbolic');
        const kofiBtn = new Gtk.Button({
            label: _('Open'),
            valign: Gtk.Align.CENTER,
            css_classes: ['suggested-action'],
        });
        kofiBtn.connect('clicked', () => {
            Gio.AppInfo.launch_default_for_uri('https://ko-fi.com/andbal', null);
        });
        kofiRow.add_suffix(kofiBtn);
        supportGroup.add(kofiRow);

        const bmacRow = new Adw.ActionRow({
            title: _('Buy Me a Coffee'),
            subtitle: _('Support via BuyMeACoffee'),
        });
        this._addRowIcon(bmacRow, 'emblem-favorite-symbolic');
        const bmacBtn = new Gtk.Button({
            label: _('Open'),
            valign: Gtk.Align.CENTER,
            css_classes: ['suggested-action'],
        });
        bmacBtn.connect('clicked', () => {
            Gio.AppInfo.launch_default_for_uri('https://buymeacoffee.com/andbal', null);
        });
        bmacRow.add_suffix(bmacBtn);
        supportGroup.add(bmacRow);

        aboutPage.add(supportGroup);

        // --- Group 2: What's New Interactive Changelog Cards ---
        const whatsNewGroup = new Adw.PreferencesGroup({
            title: _("What's New"),
        });

        CHANGELOG_ENTRIES.forEach(release => {
            const row = new Adw.ExpanderRow({
                title: this._escapeMarkup(release.version),
                subtitle: this._escapeMarkup(release.subtitle),
                expanded: release.expanded,
            });
            this._addRowIcon(row, 'software-update-available-symbolic');

            const label = new Gtk.Label({
                label: release.notes,
                justify: Gtk.Justification.LEFT,
                xalign: 0,
                wrap: true,
                margin_top: 10,
                margin_bottom: 10,
                margin_start: 15,
                margin_end: 15,
            });

            row.add_row(label);
            whatsNewGroup.add(row);
        });

        aboutPage.add(whatsNewGroup);
        window._layout.addPage(aboutPage);
    }
}
