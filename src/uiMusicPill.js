import GdkPixbuf from 'gi://GdkPixbuf';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { getAverageColor, getClosestGnomeAccent } from './utils.js';
import { gettext as _ } from 'resource:///org/gnome/shell/extensions/extension.js';
import { CrossfadeArt, ScrollLabel, PillTextWrapper, _addBtnPressAnim } from './uiWidgets.js';
import { WaveformVisualizer } from './uiVisualizers.js';
import { ActorBlurController, checkBlurRequirements } from './blurHelper.js';

export const MusicPill = GObject.registerClass(
    class MusicPill extends St.Widget {
        _init(controller, isMirror = false) {
            super._init({
                style_class: 'music-pill-container',
                reactive: false,
                layout_manager: new Clutter.BinLayout(),
                y_expand: true,
                y_align: Clutter.ActorAlign.FILL,
                x_align: Clutter.ActorAlign.CENTER,
                opacity: 0,
                width: 0,
                visible: false
            });
            this._delegate = { app: null };
            this.child = { _delegate: this._delegate };
            this._isExternal = true;
            this._isStatic = true;

            this._lastScrollTime = 0;
            this._controller = controller;
            this._settings = controller._settings;

            this._isActiveState = false;
            this._targetWidth = 250;
            this._artDebounceTimer = null;
            this._padX = 14;
            this._padY = 6;
            this._radius = 28;
            this._shadowCSS = 'box-shadow: none;';
            this._inPanel = false;
            this._gameModeActive = false;

            this._currentBusName = null;
            this._lyricObj = null;
            let initLight = this._settings.get_boolean('light-mode');
            let initChannel = initLight ? 242 : 40;
            this._displayedColor = { r: initChannel, g: initChannel, b: initLight ? 245 : 40 };
            this._targetColor = { r: initChannel, g: initChannel, b: initLight ? 245 : 40 };
            this._colorAnimId = null;
            this._hideGraceTimer = null;

            this._lastBodyCss = null;
            this._lastLeftCss = null;
            this._lastRightCss = null;

            // UI Construction
            this._body = new St.BoxLayout({
                style_class: 'pill-body',
                x_expand: false,
                y_expand: false,
                y_align: Clutter.ActorAlign.CENTER
            });
            this._body.set_pivot_point(0.5, 0.5);

            this._artWidget = new CrossfadeArt();
            this._artBin = new St.Bin({
                child: this._artWidget,
                style: 'margin-right: 8px;',
                x_expand: false,
                y_expand: false
            });
            this._body.add_child(this._artBin);
            this._prevBtn = new St.Button({
                style_class: 'tablet-skip-btn',
                child: new St.Icon({ icon_name: 'media-skip-backward-symbolic', icon_size: 20 }),
                reactive: true,
                can_focus: false,
            });
            this._playPauseBtnTablet = new St.Button({
                style_class: 'tablet-skip-btn',
                child: new St.Icon({ icon_name: 'media-playback-start-symbolic', icon_size: 20 }),
                reactive: true,
                can_focus: false,
            });
            this._nextBtn = new St.Button({
                style_class: 'tablet-skip-btn',
                child: new St.Icon({ icon_name: 'media-skip-forward-symbolic', icon_size: 20 }),
                reactive: true,
                can_focus: false,
            });

            this._prevBtn.connectObject('button-press-event', () => Clutter.EVENT_STOP, this);
            this._playPauseBtnTablet.connectObject('button-press-event', () => Clutter.EVENT_STOP, this);
            this._nextBtn.connectObject('button-press-event', () => Clutter.EVENT_STOP, this);

            this._prevBtn.connectObject('button-release-event', () => {
                if (this._hoverTimeout) { GLib.Source.remove(this._hoverTimeout); this._hoverTimeout = null; }
                this._controller.previous(); return Clutter.EVENT_STOP;
            }, this);
            this._prevBtn.connectObject('touch-event', (actor, event) => {
                if (event.type() === Clutter.EventType.TOUCH_BEGIN) return Clutter.EVENT_STOP;
                if (event.type() === Clutter.EventType.TOUCH_END) {
                    if (this._hoverTimeout) { GLib.Source.remove(this._hoverTimeout); this._hoverTimeout = null; }
                    this._controller.previous(); return Clutter.EVENT_STOP;
                } return Clutter.EVENT_PROPAGATE;
            }, this);

            this._playPauseBtnTablet.connectObject('button-release-event', () => {
                if (this._hoverTimeout) { GLib.Source.remove(this._hoverTimeout); this._hoverTimeout = null; }
                this._controller.togglePlayback(); return Clutter.EVENT_STOP;
            }, this);
            this._playPauseBtnTablet.connectObject('touch-event', (actor, event) => {
                if (event.type() === Clutter.EventType.TOUCH_BEGIN) return Clutter.EVENT_STOP;
                if (event.type() === Clutter.EventType.TOUCH_END) {
                    if (this._hoverTimeout) { GLib.Source.remove(this._hoverTimeout); this._hoverTimeout = null; }
                    this._controller.togglePlayback(); return Clutter.EVENT_STOP;
                } return Clutter.EVENT_PROPAGATE;
            }, this);

            this._nextBtn.connectObject('button-release-event', () => {
                if (this._hoverTimeout) { GLib.Source.remove(this._hoverTimeout); this._hoverTimeout = null; }
                this._controller.next(); return Clutter.EVENT_STOP;
            }, this);
            this._nextBtn.connectObject('touch-event', (actor, event) => {
                if (event.type() === Clutter.EventType.TOUCH_BEGIN) return Clutter.EVENT_STOP;
                if (event.type() === Clutter.EventType.TOUCH_END) {
                    if (this._hoverTimeout) { GLib.Source.remove(this._hoverTimeout); this._hoverTimeout = null; }
                    this._controller.next(); return Clutter.EVENT_STOP;
                } return Clutter.EVENT_PROPAGATE;
            }, this);

            this._tabletControls = new St.BoxLayout({ orientation: Clutter.Orientation.HORIZONTAL, y_align: Clutter.ActorAlign.CENTER, style: 'margin-left: 6px;' });
            this._tabletControls.add_child(this._prevBtn);
            this._tabletControls.add_child(this._playPauseBtnTablet);
            this._tabletControls.add_child(this._nextBtn);
            // Position 0 (before text) is the default — insert after _artBin
            this._body.insert_child_at_index(this._tabletControls, 1);

            this._textWrapper = new PillTextWrapper({
                name: 'pill-text-wrapper',
                layout_manager: new Clutter.BinLayout(),
                x_expand: true, y_expand: true,
                clip_to_allocation: true,
                style: 'min-width: 10px; margin-right: 0px; margin-left: 0px;'
            });

            this._textBox = new St.BoxLayout({
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.FILL,
                style: 'padding-left: 0px; padding-right: 0px; spacing: 0px;'
            });
            this._textBox.layout_manager.orientation = Clutter.Orientation.VERTICAL;
            this._titleScroll = new ScrollLabel('music-label-title', this._settings);
            this._artistScroll = new ScrollLabel('music-label-artist', this._settings);
            this._textBox.add_child(this._titleScroll);
            this._textBox.add_child(this._artistScroll);
            this._textWrapper.add_child(this._textBox);

            this._body.add_child(this._textWrapper);

            this._visualizer = new WaveformVisualizer(24, this._settings, false);
            this._visBin = new St.Bin({
                child: this._visualizer,
                style: 'margin-left: 8px;',
                x_align: Clutter.ActorAlign.END
            });
            this._visAnimatingHide = false;
            this._visAnimatingReturn = false;
            this._body.add_child(this._visBin);

            this._statusPlayBtn = new St.Button({
                style_class: 'tablet-skip-btn',
                child: new St.Icon({ icon_name: 'media-playback-start-symbolic', icon_size: 16 }),
                reactive: true,
                can_focus: false,
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
                visible: false
            });
            this._statusPlayBtn.connectObject('button-press-event', () => Clutter.EVENT_STOP, this);
            this._statusPlayBtn.connectObject('button-release-event', () => {
                if (this._hoverTimeout) { GLib.Source.remove(this._hoverTimeout); this._hoverTimeout = null; }
                this._controller.togglePlayback();
                return Clutter.EVENT_STOP;
            }, this);
            this._statusPlayBtn.connectObject('touch-event', (actor, event) => {
                let type = event.type();
                if (type === Clutter.EventType.TOUCH_BEGIN) return Clutter.EVENT_STOP;
                if (type === Clutter.EventType.TOUCH_END) {
                    if (this._hoverTimeout) { GLib.Source.remove(this._hoverTimeout); this._hoverTimeout = null; }
                    this._controller.togglePlayback();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);
            this._body.add_child(this._statusPlayBtn);

            this._blurBackdrop = new St.Widget({
                name: 'pill-blur-backdrop',
                reactive: false,
                layout_manager: new Clutter.BinLayout(),
                x_expand: false,
                y_expand: false,
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
                visible: false
            });
            this._blurBackdrop.set_pivot_point(0.5, 0.5);
            this.add_child(this._blurBackdrop);
            this.add_child(this._body);

            this._body.connectObject(
                'notify::translation-x', () => {
                    if (this._blurBackdrop) this._blurBackdrop.translation_x = this._body.translation_x;
                },
                'notify::translation-y', () => {
                    if (this._blurBackdrop) this._blurBackdrop.translation_y = this._body.translation_y;
                },
                'notify::scale-x', () => {
                    if (this._blurBackdrop) this._blurBackdrop.scale_x = this._body.scale_x;
                },
                'notify::scale-y', () => {
                    if (this._blurBackdrop) this._blurBackdrop.scale_y = this._body.scale_y;
                },
                this
            );

            this.connectObject(
                'notify::opacity', () => {
                    if (this._blurController) {
                        let factor = this.opacity / 255.0;
                        if (factor > 0.01) {
                            this._blurController.setOpacityFactor(factor);
                        }
                    }
                },
                this
            );

            this._blurController = new ActorBlurController(
                this._blurBackdrop,
                () => this._radius || 28,
                () => this._settings.get_int('blur-sigma'),
                () => {
                    let target = this._settings ? this._settings.get_int('target-container') : 0;
                    return (target === 0) ? 'dock' : 'panel';
                },
                () => this._settings.get_boolean('bms-follow-pipeline')
            );
            if (this._settings.get_boolean('enable-blur-pill')) {
                if (checkBlurRequirements()) {
                    this._blurBackdrop.opacity = 255;
                    this._blurBackdrop.visible = true;
                    this._blurController.enable();
                } else {
                    this._settings.set_boolean('enable-blur-pill', false);
                }
            }

            // --- Clicks ---
            this.connectObject('button-press-event', () => {
                this._controller._activePill = this;
                if (!this._body) return Clutter.EVENT_STOP;
                this._body.ease({ scale_x: 0.96, scale_y: 0.96, duration: 80, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
                if (this._isBlurActive()) this._blurBackdrop.ease({ scale_x: 0.96, scale_y: 0.96, duration: 80, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
                return Clutter.EVENT_STOP;
            }, this);

            this.connectObject('touch-event', (actor, event) => {
                this._controller._activePill = this;
                let type = event.type();
                if (type === Clutter.EventType.TOUCH_BEGIN) {
                    if (!this._body) return Clutter.EVENT_STOP;
                    this._body.ease({ scale_x: 0.96, scale_y: 0.96, duration: 80, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
                    if (this._isBlurActive()) this._blurBackdrop.ease({ scale_x: 0.96, scale_y: 0.96, duration: 80, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
                    return Clutter.EVENT_STOP;
                } else if (type === Clutter.EventType.TOUCH_END) {
                    if (this._hoverTimeout) { GLib.Source.remove(this._hoverTimeout); this._hoverTimeout = null; }
                    if (!this._body) return Clutter.EVENT_STOP;
                    this._body.ease({ scale_x: 1.0, scale_y: 1.0, duration: 150, mode: Clutter.AnimationMode.EASE_OUT_BACK });
                    if (this._isBlurActive()) this._blurBackdrop.ease({ scale_x: 1.0, scale_y: 1.0, duration: 150, mode: Clutter.AnimationMode.EASE_OUT_BACK });
                    this._handleLeftClick();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);

            this.connectObject('button-release-event', (actor, event) => {
                this._controller._activePill = this;
                if (this._hoverTimeout) { GLib.Source.remove(this._hoverTimeout); this._hoverTimeout = null; }
                if (!this._body) return Clutter.EVENT_STOP;
                this._body.ease({ scale_x: 1.0, scale_y: 1.0, duration: 150, mode: Clutter.AnimationMode.EASE_OUT_BACK });
                if (this._isBlurActive()) this._blurBackdrop.ease({ scale_x: 1.0, scale_y: 1.0, duration: 150, mode: Clutter.AnimationMode.EASE_OUT_BACK });

                let button = event.get_button();

                if (button === 2) {
                    let action = this._settings.get_string('action-middle-click');
                    if (action && action !== 'none') this._controller.performAction(action);
                    return Clutter.EVENT_STOP;
                } else if (button === 3) {
                    let action = this._settings.get_string('action-right-click');
                    if (action && action !== 'none') this._controller.performAction(action);
                    return Clutter.EVENT_STOP;
                }

                if (button === 1) {
                    this._handleLeftClick();
                }

                return Clutter.EVENT_STOP;
            }, this);

            this.connectObject('enter-event', () => {
                this._isHovered = true;
                this._controller._activePill = this;
                if (this._titleScroll) this._titleScroll.setHoverMode(true);
                if (this._artistScroll) this._artistScroll.setHoverMode(true);
                let delay = this._settings.get_int('hover-delay');
                if (this._hoverTimeout) { GLib.Source.remove(this._hoverTimeout); }
                this._hoverTimeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
                    this._hoverTimeout = null;
                    let action = this._settings.get_string('action-hover');
                    if (action && action !== 'none') {
                        this._controller.performAction(action);
                    }
                    return GLib.SOURCE_REMOVE;
                });
                return Clutter.EVENT_PROPAGATE;
            }, this);

            this.connectObject('leave-event', () => {
                this._isHovered = false;
                if (this._titleScroll) this._titleScroll.setHoverMode(false);
                if (this._artistScroll) this._artistScroll.setHoverMode(false);
                if (this._hoverTimeout) {
                    GLib.Source.remove(this._hoverTimeout);
                    this._hoverTimeout = null;
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);

            this.connectObject('scroll-event', (actor, event) => {
                if (!this._settings.get_boolean('enable-scroll-controls')) return Clutter.EVENT_STOP;
                if (this._hoverTimeout) { GLib.Source.remove(this._hoverTimeout); this._hoverTimeout = null; }
                let direction = event.get_scroll_direction();
                let shouldNext = false;
                let shouldPrev = false;

                if (direction === Clutter.ScrollDirection.UP || direction === Clutter.ScrollDirection.RIGHT) {
                    shouldNext = true;
                } else if (direction === Clutter.ScrollDirection.DOWN || direction === Clutter.ScrollDirection.LEFT) {
                    shouldPrev = true;
                } else if (direction === Clutter.ScrollDirection.SMOOTH) {
                    let [dx, dy] = event.get_scroll_delta();

                    if (this._scrollDelta === undefined) this._scrollDelta = 0;
                    let delta = Math.abs(dy) > Math.abs(dx) ? dy : -dx;
                    this._scrollDelta += delta;

                    let threshold = 1.0;
                    if (this._scrollDelta > threshold) {
                        shouldPrev = true;
                        this._scrollDelta = 0;
                    } else if (this._scrollDelta < -threshold) {
                        shouldNext = true;
                        this._scrollDelta = 0;
                    } else {
                        return Clutter.EVENT_STOP;
                    }
                }

                if (this._settings.get_boolean('invert-scroll-direction')) {
                    let temp = shouldNext;
                    shouldNext = shouldPrev;
                    shouldPrev = temp;
                }

                if (shouldNext || shouldPrev) {
                    let now = Date.now();
                    let action = this._settings.get_string('scroll-action');
                    let delayLimit = (action === 'volume') ? 50 : (action === 'seek') ? 200 : 500;

                    if (now - this._lastScrollTime < delayLimit) return Clutter.EVENT_STOP;
                    this._lastScrollTime = now;

                    let enableAnim = this._settings.get_boolean('enable-scroll-animation');
                    let invert = this._settings.get_boolean('invert-scroll-animation');
                    let offset = 12;

                    if (shouldNext) {
                        if (enableAnim) this._animateSlide(invert ? -offset : offset);
                        if (action === 'volume') this._controller.changeVolume(true);
                        else if (action === 'player') this._controller.switchPlayer(true);
                        else if (action === 'seek') this._controller.seekStep(true);
                        else this._controller.next();
                    } else {
                        if (enableAnim) this._animateSlide(invert ? offset : -offset);
                        if (action === 'volume') this._controller.changeVolume(false);
                        else if (action === 'player') this._controller.switchPlayer(false);
                        else if (action === 'seek') this._controller.seekStep(false);
                        else this._controller.previous();
                    }
                }

                return Clutter.EVENT_STOP;
            }, this);

            // Listeners
            this._settings.connectObject('changed::edge-margin', () => {
                this._updateDimensions();
                this._applyStyle(this._displayedColor.r, this._displayedColor.g, this._displayedColor.b);
            }, this);
            this._settings.connectObject('changed::hide-text', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::pill-dynamic-width', () => {
                this._updateDimensions();
                if (this._isActiveState) {
                    this._body.ease({ width: this._targetWidth, duration: 300, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
                    if (this._isBlurActive()) this._blurBackdrop.ease({ width: this._targetWidth, duration: 300, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
                }
            }, this);
            this._settings.connectObject('changed::inline-artist', () => this._updateTextDisplay(true), this);
            this._settings.connectObject(
                'changed::pill-top-line', () => { this._updateTextDisplay(true); this._updateDimensions(); },
                'changed::pill-bottom-line', () => { this._updateTextDisplay(true); this._updateDimensions(); },
                this
            );
            this._settings.connectObject('changed::light-mode', () => {
                if (!this._lastArtUrl) {
                    let isLight = this._settings.get_boolean('light-mode');
                    this._targetColor = isLight ? { r: 242, g: 242, b: 245 } : { r: 40, g: 40, b: 40 };
                }
                this._startColorTransition();
                this._updateDimensions();
                this._updateVisualizerColor();
            }, this);
            this._settings.connectObject('changed::use-custom-colors', () => {
                this._applyStyle(this._displayedColor.r, this._displayedColor.g, this._displayedColor.b);
                this._updateDimensions();
                this._updateVisualizerColor();
            }, this);
            this._settings.connectObject('changed::custom-bg-color', () => this._applyStyle(this._displayedColor.r, this._displayedColor.g, this._displayedColor.b), this);
            this._settings.connectObject('changed::custom-text-color', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::custom-vis-color', () => {
                this._updateVisualizerColor();
                if (this._controller && this._controller._expandedPlayer &&
                    this._controller._expandedPlayer.visible && this._controller._expandedPlayer._pill === this) {
                    this._controller._expandedPlayer.updateStyle(this._displayedColor.r, this._displayedColor.g, this._displayedColor.b);
                }
            }, this);
            this._settings.connectObject('changed::tablet-mode', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::pill-controls-position', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::scroll-action', () => { this._scrollDelta = 0; }, this);
            this._settings.connectObject('changed::enable-scroll-animation', () => {
                if (!this._settings.get_boolean('enable-scroll-animation')) {
                    if (this._body) this._body.translation_x = 0;
                    if (this._blurBackdrop) this._blurBackdrop.translation_x = 0;
                }
            }, this);
            this._settings.connectObject('changed::enable-transparency', () => this._updateTransparencyConfig(), this);
            this._settings.connectObject('changed::transparency-strength', () => this._updateTransparencyConfig(), this);
            this._settings.connectObject('changed::transparency-art', () => this._updateTransparencyConfig(), this);
            this._settings.connectObject('changed::transparency-text', () => this._updateTransparencyConfig(), this);
            this._settings.connectObject('changed::transparency-vis', () => this._updateTransparencyConfig(), this);
            this._settings.connectObject('changed::popup-follow-transparency', () => {
                this._applyStyle(this._displayedColor.r, this._displayedColor.g, this._displayedColor.b);
            }, this);
            this._settings.connectObject('changed::popup-enable-shadow', () => {
                this._applyStyle(this._displayedColor.r, this._displayedColor.g, this._displayedColor.b);
            }, this);
            this._settings.connectObject('changed::popup-follow-radius', () => {
                this._applyStyle(this._displayedColor.r, this._displayedColor.g, this._displayedColor.b);
            }, this);
            this._settings.connectObject('changed::pill-width', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::pill-height', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::art-size', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::panel-pill-height', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::panel-art-size', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::dock-art-size', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::panel-pill-width', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::vertical-offset', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::horizontal-offset', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::pill-margin-start', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::pill-margin-end', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::dock-position', () => this._controller._queueInject(), this);
            this._settings.connectObject('changed::position-mode', () => this._controller._queueInject(), this);
            this._settings.connectObject('changed::target-container', () => {
                this._controller._queueInject();
                if (this._blurController) this._blurController._refreshEffect();
            }, this);
            this._settings.connectObject('changed::dock-monitors', () => this._controller._queueInject(), this);
            this._settings.connectObject('changed::panel-host', () => this._controller._queueInject(), this);
            this._settings.connectObject('changed::visualizer-style', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::border-radius', () => {
                this._updateDimensions();
                if (this._blurController) this._blurController.updateRadius(this._radius);
                this._applyStyle(this._displayedColor.r, this._displayedColor.g, this._displayedColor.b);
            }, this);
            this._settings.connectObject('changed::enable-blur-pill', () => {
                let en = this._settings.get_boolean('enable-blur-pill');
                if (en) {
                    if (!checkBlurRequirements()) {
                        this._settings.set_boolean('enable-blur-pill', false);
                        return;
                    }
                    if (this._blurBackdrop) {
                        this._blurBackdrop.opacity = 255;
                        this._blurBackdrop.visible = true;
                    }
                    if (this._blurController) this._blurController.enable();
                } else {
                    if (this._blurBackdrop) this._blurBackdrop.visible = false;
                    if (this._blurController) this._blurController.disable();
                }
                this._applyStyle(this._displayedColor.r, this._displayedColor.g, this._displayedColor.b);
            }, this);
            this._settings.connectObject('changed::blur-blend-color', () => {
                this._applyStyle(this._displayedColor.r, this._displayedColor.g, this._displayedColor.b);
            }, this);
            this._settings.connectObject('changed::blur-sigma', () => {
                if (this._blurController) this._blurController.updateSigma(this._settings.get_int('blur-sigma'));
            }, this);
            this._settings.connectObject('changed::bms-follow-pipeline', () => {
                if (this._blurController) this._blurController._refreshEffect();
            }, this);
            this._settings.connectObject('changed::enable-shadow', () => {
                this._updateDimensions();
                this._applyStyle(this._displayedColor.r, this._displayedColor.g, this._displayedColor.b);
            }, this);
            this._settings.connectObject('changed::shadow-opacity', () => {
                this._updateDimensions();
                this._applyStyle(this._displayedColor.r, this._displayedColor.g, this._displayedColor.b);
            }, this);
            this._settings.connectObject('changed::shadow-blur', () => {
                this._updateDimensions();
                this._applyStyle(this._displayedColor.r, this._displayedColor.g, this._displayedColor.b);
            }, this);
            this._settings.connectObject('changed::show-album-art', () => this._updateArtVisibility(), this);
            this._settings.connectObject('changed::show-pill-border', () => { this._applyStyle(this._displayedColor.r, this._displayedColor.g, this._displayedColor.b); }, this);
            this._settings.connectObject('changed::show-artist', () => { this._updateDimensions(); this._updateTextDisplay(true); }, this);
            this._settings.connectObject('changed::always-show-pill', () => {
                if (!this._settings.get_boolean('always-show-pill') && this._currentStatus === 'Stopped' && this._isActiveState) {
                    this.updateDisplay(null, null, null, 'Stopped', null, false);
                } else if (this._settings.get_boolean('always-show-pill')) {
                    if (this._controller) this._controller._updateUI();
                }
            }, this);
            this._settings.connectObject('changed::visualizer-padding', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::visualizer-bars', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::visualizer-bar-width', () => this._updateDimensions(), this);
            this._settings.connectObject('changed::visualizer-height', () => this._updateDimensions(), this);
            this.connectObject(
                'notify::allocation', () => {
                    if (this._allocTimer) return;
                    this._allocTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
                        this._allocTimer = null;
                        let parent = this.get_parent();
                        if (parent && !this._inPanel) {
                            let side = false;
                            if ('orientation' in parent && parent.orientation !== undefined) {
                                side = (parent.orientation === Clutter.Orientation.VERTICAL);
                            } else {
                                let [pw, ph] = parent.get_size();
                                side = (pw > 0 && ph > 0 && pw < ph);
                            }
                            if (this._isSidePanel !== side) {
                                this._updateDimensions();
                            }
                        }
                        return GLib.SOURCE_REMOVE;
                    });
                },
                'notify::mapped', () => {
                    this._checkRealVisibility();
                },
                'notify::stage', () => {
                    if (this.get_stage()) {
                        this._updateDimensions();
                        this._checkRealVisibility();
                    }
                },
                this
            );

            this._updateTransparencyConfig();
            this._updateDimensions();
            this._updateVisualizerColor();

            this._isActuallyVisible = true;
            this._cancellable = new Gio.Cancellable();
            this._realVisibilityTimerId = null;

            if (!isMirror) {
                this._interfaceSettings = new Gio.Settings({ schema_id: 'org.gnome.desktop.interface' });
                if (this._interfaceSettings.settings_schema.has_key('accent-color')) {
                    this._originalAccent = this._interfaceSettings.get_string('accent-color');
                } else {
                    this._interfaceSettings = null;
                }
            }

            this.connect('destroy', () => this._cleanup());
        }

        _isBlurActive() {
            return Boolean(this._blurBackdrop && this._settings && this._settings.get_boolean('enable-blur-pill'));
        }

        _ensureVisibilityTimer() {
            if (this._realVisibilityTimerId) return;
            this._realVisibilityTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
                if (!this._isActiveState || !this.visible) {
                    this._realVisibilityTimerId = null;
                    return GLib.SOURCE_REMOVE;
                }
                if (this.get_parent() && this.get_stage()) {
                    this._checkRealVisibility();
                }
                return GLib.SOURCE_CONTINUE;
            });
        }

        _stopVisibilityTimer() {
            if (this._realVisibilityTimerId) {
                GLib.Source.remove(this._realVisibilityTimerId);
                this._realVisibilityTimerId = null;
            }
        }

        vfunc_allocate(box) {
            super.vfunc_allocate(box);
            if (this._blurController) {
                this._blurController.scheduleUpdateSize();
            }
            const parent = this.get_parent();
            const dockUI = parent ? parent._dhruvaDockUI : null;
            if (dockUI) {
                const allocW = Math.round(box.get_width());
                const allocH = Math.round(box.get_height());
                if (this._lastDhruvaW !== allocW || this._lastDhruvaH !== allocH) {
                    this._lastDhruvaW = allocW;
                    this._lastDhruvaH = allocH;
                    if (!this._dhruvaLayoutIdleId) {
                        this._dhruvaLayoutIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                            this._dhruvaLayoutIdleId = null;
                            if ('_updateLayout' in dockUI) {
                                dockUI._updateLayout();
                            }
                            return GLib.SOURCE_REMOVE;
                        });
                    }
                }
            }
        }

        _cleanup() {
            if (this._interfaceSettings && this._settings && this._settings.get_boolean('sync-accent-color')) {
                this._interfaceSettings.set_string('accent-color', this._originalAccent || 'blue');
            }
            this._interfaceSettings = null;
            if (this._settings) {
                this._settings.disconnectObject(this);
                this._settings = null;
            }
            this.disconnectObject(this);
            if (this._visBin) this._visBin.remove_all_transitions();
            this._stopVisibilityTimer();
            if (this._dhruvaLayoutIdleId) { GLib.Source.remove(this._dhruvaLayoutIdleId); this._dhruvaLayoutIdleId = null; }
            if (this._allocTimer) { GLib.Source.remove(this._allocTimer); this._allocTimer = null; }
            if (this._colorAnimId) { GLib.Source.remove(this._colorAnimId); this._colorAnimId = null; }
            if (this._artDebounceTimer) { GLib.Source.remove(this._artDebounceTimer); this._artDebounceTimer = null; }
            if (this._hideGraceTimer) { GLib.Source.remove(this._hideGraceTimer); this._hideGraceTimer = null; }
            if (this._hoverTimeout) { GLib.Source.remove(this._hoverTimeout); this._hoverTimeout = null; }
            if (this._singleClickTimerId) { GLib.Source.remove(this._singleClickTimerId); this._singleClickTimerId = null; }
            if (this._idleDimId) { GLib.Source.remove(this._idleDimId); this._idleDimId = null; }
            if (this._blurController) { this._blurController.destroy(); this._blurController = null; }
            this._blurBackdrop = null;
            this._titleScroll = null;
            this._artistScroll = null;
            this._visualizer = null;
            this._statusPlayBtn = null;
            this._artWidget = null;
            if (this._colorCancellable) { this._colorCancellable.cancel(); this._colorCancellable = null; }
            if (this._cancellable) { this._cancellable.cancel(); this._cancellable = null; }
        }
        animateOutAndDestroy() {
        }

        _handleLeftClick() {
            if (!this._controller._getActivePlayer()) {
                this._controller.openApp();
                return;
            }

            let singleAction = this._settings.get_string('action-left-click');
            let doubleAction = this._settings.get_string('action-double-click');

            if (!doubleAction || doubleAction === 'none') {
                if (singleAction && singleAction !== 'none') this._controller.performAction(singleAction);
                return;
            }

            let now = Date.now();
            let doubleClickTime = 200;

            if (this._lastLeftClickTime && (now - this._lastLeftClickTime) <= doubleClickTime) {
                this._lastLeftClickTime = 0;
                if (this._singleClickTimerId) {
                    GLib.Source.remove(this._singleClickTimerId);
                    this._singleClickTimerId = null;
                }
                this._controller.performAction(doubleAction);
            } else {
                this._lastLeftClickTime = now;
                if (this._singleClickTimerId) {
                    GLib.Source.remove(this._singleClickTimerId);
                }
                this._singleClickTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, doubleClickTime, () => {
                    this._singleClickTimerId = null;
                    this._lastLeftClickTime = 0;
                    if (singleAction && singleAction !== 'none') {
                        this._controller.performAction(singleAction);
                    }
                    return GLib.SOURCE_REMOVE;
                });
            }
        }



        _checkRealVisibility() {
            let isVisible = false;

            if (this.mapped && this.get_paint_opacity() > 0) {
                let [x, y] = this.get_transformed_position();
                let [w, h] = this.get_transformed_size();
                let monitor = Main.layoutManager.findMonitorForActor(this);

                if (monitor) {
                    if (x + w > monitor.x && x < monitor.x + monitor.width &&
                        y + h > monitor.y && y < monitor.y + monitor.height) {
                        isVisible = true;
                    }
                }
            }

            if (this._isActuallyVisible !== isVisible) {
                this._isActuallyVisible = isVisible;
                this._updatePlayingStates();
            }
        }


        _updatePlayingStates() {
            let isVisibleAndActive = this._isActuallyVisible && !this._gameModeActive;
            let isPlaying = this._currentStatus === 'Playing';

            if (this._visualizer) {
                let popupOpen = Boolean(this._controller && this._controller._expandedPlayer && this._controller._expandedPlayer.visible);
                this._visualizer.setPlaying(isPlaying && (isVisibleAndActive || popupOpen));
            }
            if (this._titleScroll) {
                this._titleScroll.setGameMode(!isVisibleAndActive);
                this._titleScroll.setPlayerPaused(!isPlaying);
            }
            if (this._artistScroll) {
                this._artistScroll.setGameMode(!isVisibleAndActive);
                this._artistScroll.setPlayerPaused(!isPlaying);
            }

            if (this._blurController && this._settings.get_boolean('enable-blur-pill')) {
                let shouldBlur = this.visible && !this._gameModeActive;
                if (shouldBlur) {
                    if (this._blurBackdrop) {
                        this._blurBackdrop.opacity = 255;
                        this._blurBackdrop.visible = true;
                    }
                    this._blurController.setOpacityFactor(1.0);
                    this._blurController.enable();
                    this._blurController.scheduleUpdateSize();
                } else {
                    this._blurController.disable();
                    if (this._blurBackdrop) this._blurBackdrop.visible = false;
                }
            }
            this._updateDimensions();
        }

        _updateTransparencyConfig() {
            if (!this._body) return;

            let enableTrans = this._settings.get_boolean('enable-transparency');
            let strength = this._settings.get_int('transparency-strength');

            let enableArtTrans = this._settings.get_boolean('transparency-art');
            let enableTextTrans = this._settings.get_boolean('transparency-text');
            let enableVisTrans = this._settings.get_boolean('transparency-vis');

            let bgAlpha = enableTrans ? (strength / 100.0) : 1.0;
            let targetOpacity = Math.floor(bgAlpha * 255);

            const setOp = (actor, isEnabled) => {
                if (isEnabled && enableTrans) {
                    actor.set_opacity(targetOpacity);
                } else {
                    actor.set_opacity(255);
                }
            };

            setOp(this._artBin, enableArtTrans);
            setOp(this._textBox, enableTextTrans);
            setOp(this._visBin, enableVisTrans);

            this._currentBgAlpha = bgAlpha;
            this._applyStyle(this._displayedColor.r, this._displayedColor.g, this._displayedColor.b);
        }

        setGameMode(active) {
            if (this._gameModeActive === active) return;
            this._gameModeActive = active;

            this._updatePlayingStates();

            if (!active && this._isActiveState && this.mapped && this._isActuallyVisible) {
                this.opacity = 255;
            }
        }

        _setPopupOpen(isOpen) {
            this._isPopupOpen = isOpen;
            if (isOpen) {
                // Signal pill scroll labels to finish current cycle then stop
                if (this._titleScroll) this._titleScroll.setPendingScrollStop(true);
                if (this._artistScroll) this._artistScroll.setPendingScrollStop(true);

                let hidePillVis = this._settings.get_boolean('popup-hide-pill-visualizer') && this._settings.get_boolean('popup-show-visualizer');
                if (hidePillVis && this._visBin && this._visBin.visible) {
                    this._visBin.remove_all_transitions();
                    this._visBin.set_pivot_point(0.5, 0.5);
                    this._visAnimatingHide = true;
                    let targetHopY = 12;
                    let targetHopX = 0;
                    let [px, py] = this.get_transformed_position();
                    let monitorIndex = global.display.get_current_monitor();
                    let monitor = global.display.get_monitor_geometry(monitorIndex);
                    if (monitor) {
                        if (this._isSidePanel) {
                            let isLeft = px < monitor.x + (monitor.width / 2);
                            targetHopX = isLeft ? 14 : -14;
                            targetHopY = 0;
                        } else {
                            let isTop = py < monitor.y + (monitor.height / 2);
                            targetHopY = isTop ? 14 : -14;
                            targetHopX = 0;
                        }
                    }
                    this._visBin.ease({
                        opacity: 0,
                        scale_x: 0.5,
                        scale_y: 0.5,
                        translation_x: targetHopX,
                        translation_y: targetHopY,
                        duration: 170,
                        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                        onStopped: () => {
                            if (!this._visAnimatingHide) return;
                            this._visAnimatingHide = false;
                            this._visBin.translation_x = 0;
                            this._visBin.translation_y = 0;
                            this._visBin.scale_x = 1.0;
                            this._visBin.scale_y = 1.0;
                            this._visBin.opacity = 0;
                            this._updateDimensions();
                        }
                    });
                    return;
                }
            } else {
                let hidePillVis = this._settings.get_boolean('popup-hide-pill-visualizer') && this._settings.get_boolean('popup-show-visualizer');
                this._visAnimatingHide = false;
                if (this._titleScroll) {
                    this._titleScroll.setPendingScrollStop(false);
                    this._titleScroll.ignoreResizeFor(400);
                }
                if (this._artistScroll) {
                    this._artistScroll.setPendingScrollStop(false);
                    this._artistScroll.ignoreResizeFor(400);
                }

                if (hidePillVis && this._visBin && this._visBin.visible) {
                    this._visAnimatingReturn = true;
                    let targetHopY = 12;
                    let targetHopX = 0;
                    let [px, py] = this.get_transformed_position();
                    let monitorIndex = global.display.get_current_monitor();
                    let monitor = global.display.get_monitor_geometry(monitorIndex);
                    if (monitor) {
                        if (this._isSidePanel) {
                            let isLeft = px < monitor.x + (monitor.width / 2);
                            targetHopX = isLeft ? 14 : -14;
                            targetHopY = 0;
                        } else {
                            let isTop = py < monitor.y + (monitor.height / 2);
                            targetHopY = isTop ? 14 : -14;
                            targetHopX = 0;
                        }
                    }
                    let targetOp = (this._settings.get_boolean('enable-transparency') && this._settings.get_boolean('transparency-vis'))
                        ? Math.round(this._settings.get_int('transparency-strength') * 2.55) : 255;
                    this._visBin.remove_all_transitions();
                    this._visBin.set_pivot_point(0.5, 0.5);
                    this._visBin.opacity = 0;
                    this._visBin.scale_x = 0.5;
                    this._visBin.scale_y = 0.5;
                    this._visBin.translation_x = targetHopX;
                    this._visBin.translation_y = targetHopY;

                    this._updateDimensions();

                    this._visBin.ease({
                        opacity: targetOp,
                        duration: 220,
                        mode: Clutter.AnimationMode.EASE_OUT_QUAD
                    });
                    this._visBin.ease({
                        scale_x: 1.0,
                        scale_y: 1.0,
                        translation_x: 0,
                        translation_y: 0,
                        duration: 250,
                        mode: Clutter.AnimationMode.EASE_OUT_BACK,
                        onStopped: () => {
                            this._visAnimatingReturn = false;
                        }
                    });
                } else {
                    this._visAnimatingReturn = false;
                    this._updateDimensions();
                }
                return;
            }
            this._updateDimensions();
        }

        _updateArtVisibility() {
            let showSetting = this._settings.get_boolean('show-album-art');
            if (!showSetting) {
                if (this._artDebounceTimer) {
                    GLib.Source.remove(this._artDebounceTimer);
                    this._artDebounceTimer = null;
                }
                this._artBin.visible = false;
                return;
            }

            let hasMeta = this._lastArtUrl && this._lastArtUrl.length > 0;

            if (hasMeta) {
                if (this._artDebounceTimer) {
                    GLib.Source.remove(this._artDebounceTimer);
                    this._artDebounceTimer = null;
                }
                this._artBin.visible = true;
                this._artBin.opacity = 255;
            } else {
                if (!this._artDebounceTimer) {
                    this._artDebounceTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
                        this._artBin.visible = false;
                        this._artWidget.setArt(null);
                        this._artDebounceTimer = null;
                        return GLib.SOURCE_REMOVE;
                    });
                }
            }
        }

        _repositionTabletControls() {
            let pos = this._settings.get_int('pill-controls-position');
            // Remove from current position
            if (this._tabletControls.get_parent() === this._body) {
                this._body.remove_child(this._tabletControls);
            }
            // _body children without _tabletControls: _artBin(0), _textWrapper(1), _visBin(2)
            switch (pos) {
                case 1: // After text, before visualizer → insert at index 2
                    this._body.insert_child_at_index(this._tabletControls, 2);
                    break;
                case 2: // After visualizer → append at end
                    this._body.add_child(this._tabletControls);
                    break;
                default: // 0 = Before text → insert at index 1 (after art)
                    this._body.insert_child_at_index(this._tabletControls, 1);
                    break;
            }
        }

        _updateDimensions() {
            if (!this.get_parent() || !this.get_stage()) return;
            let target = this._settings.get_int('target-container');
            this._inPanel = (target > 0);

            let parent = this.get_parent();
            let isSidePanel = false;
            if (parent && !this._inPanel) {
                if ('orientation' in parent && parent.orientation !== undefined) {
                    isSidePanel = (parent.orientation === Clutter.Orientation.VERTICAL);
                } else {
                    let [pw, ph] = parent.get_size();
                    if (pw > 0 && ph > 0 && pw < ph) {
                        isSidePanel = true;
                    }
                }
            }
            this._isSidePanel = isSidePanel;
            // A fixed width set before: reading this.width instead measures the whole pill, an error while its dock
            // is not in the stage yet (login, unlock).
            if (this.natural_width_set || this.min_width_set) {
                this.set_width(-1);
            }

            let width, height, prefArtSize;

            let confWidth = this._inPanel ? this._settings.get_int('panel-pill-width') : this._settings.get_int('pill-width');
            width = confWidth;

            if (this._inPanel) {
                height = this._settings.get_int('panel-pill-height');
                prefArtSize = this._settings.get_int('panel-art-size');
            } else {
                height = this._settings.get_int('pill-height');
                prefArtSize = this._settings.get_int('dock-art-size');
            }

            let vOffset = this._settings.get_int('vertical-offset');
            let hOffset = this._settings.get_int('horizontal-offset');
            let visStyle = this._settings.get_int('visualizer-style');
            this._radius = this._settings.get_int('border-radius');

            let shadowEnabled = this._settings.get_boolean('enable-shadow');
            let shadowBlur = this._settings.get_int('shadow-blur');
            let shadowOpacity = this._settings.get_int('shadow-opacity') / 100.0;

            let titlePx = Math.max(10, Math.floor(height * 0.33));
            let artistPx = Math.max(9, Math.floor(height * 0.26));

            let fontSizeTitle = '11pt';
            let fontSizeArtist = '9pt';

            if (this._inPanel) {
                this._padY = 0;
                fontSizeTitle = '10pt';
                fontSizeArtist = '8pt';
            } else {
                let rawPadY = Math.floor(height / 10);
                this._padY = Math.max(2, Math.min(8, rawPadY));
            }

            this._padX = this._settings.get_int('edge-margin');

            if (isSidePanel) {
                let temp = this._padX;
                this._padX = this._padY;
                this._padY = temp;
            }

            let hideText = this._settings.get_boolean('hide-text');

            if (isSidePanel) {
                hideText = true;
                this._body.layout_manager.orientation = Clutter.Orientation.VERTICAL;
            } else {
                this._body.layout_manager.orientation = Clutter.Orientation.HORIZONTAL;
            }

            if (hideText) {
                this._textWrapper.hide();
            } else {
                this._textWrapper.show();
            }

            this._body.translation_y = vOffset;
            this._body.translation_x = hOffset;
            if (this._blurBackdrop) {
                this._blurBackdrop.translation_y = vOffset;
                this._blurBackdrop.translation_x = hOffset;
            }

            if (shadowEnabled) {
                this._shadowCSS = `box-shadow: 0px 2px ${shadowBlur}px rgba(0, 0, 0, ${shadowOpacity});`;
            } else {
                this._shadowCSS = `box-shadow: none;`;
            }

            let artRadius = Math.max(4, this._radius - (isSidePanel ? this._padX : this._padY));
            let maxArtDim = height - (2 * (isSidePanel ? this._padX : this._padY));
            if (maxArtDim < 10) maxArtDim = 10;
            let finalArtSize = Math.min(prefArtSize, maxArtDim);

            this._artWidget.set_width(finalArtSize);
            this._artWidget.set_height(finalArtSize);
            this._artBin.set_width(finalArtSize);
            this._artBin.set_height(finalArtSize);

            this._artWidget.setRadius(artRadius);
            this._artWidget.setShadowStyle(this._shadowCSS);
            this._visualizer.setMode(visStyle);
            this._visualizer.setHeightClamped(maxArtDim);
            this._visualizer.setSidePanel(isSidePanel, finalArtSize);

            let tabletSetting = this._settings.get_int('tablet-mode');

            if (tabletSetting > 0 && !this._gameModeActive) {
                this._tabletControls.show();
                this._prevBtn.visible = (tabletSetting === 1 || tabletSetting === 3);
                this._nextBtn.visible = (tabletSetting === 1 || tabletSetting === 3);
                if (this._playPauseBtnTablet)
                    this._playPauseBtnTablet.visible = (tabletSetting === 2 || tabletSetting === 3);
                this._repositionTabletControls();
            } else {
                this._tabletControls.hide();
            }

            if (this._isSidePanel) {
                this._tabletControls.layout_manager.orientation = Clutter.Orientation.VERTICAL;
                this._tabletControls.set_style('margin: 0px;');
            } else {
                this._tabletControls.layout_manager.orientation = Clutter.Orientation.HORIZONTAL;
                let controlsPos = this._settings.get_int('pill-controls-position');
                if (controlsPos === 0) {
                    this._tabletControls.set_style('margin-left: 6px; margin-top: 0px;');
                } else {
                    this._tabletControls.set_style('margin-left: 6px; margin-right: 4px; margin-top: 0px;');
                }
            }

            let isLightMode = this._settings.get_boolean('light-mode');
            let customTextStr = this._settings.get_boolean('use-custom-colors')
                ? `rgb(${this._settings.get_string('custom-text-color')})`
                : (isLightMode ? 'rgb(28, 28, 30)' : 'white');
            let customTextAlpha = this._settings.get_boolean('use-custom-colors')
                ? `rgba(${this._settings.get_string('custom-text-color')}, 0.7)`
                : (isLightMode ? 'rgba(28, 28, 30, 0.7)' : 'rgba(255,255,255,0.7)');

            let tabletIconCss = `color: ${customTextStr};`;
            if (this._prevBtn && this._prevBtn.get_child()) this._prevBtn.get_child().set_style(tabletIconCss);
            if (this._playPauseBtnTablet && this._playPauseBtnTablet.get_child()) this._playPauseBtnTablet.get_child().set_style(tabletIconCss);
            if (this._nextBtn && this._nextBtn.get_child()) this._nextBtn.get_child().set_style(tabletIconCss);

            let forceHideVis = this._isPopupOpen && !this._visAnimatingHide && this._settings.get_boolean('popup-hide-pill-visualizer') && this._settings.get_boolean('popup-show-visualizer');
            let isDynamic = this._settings.get_boolean('pill-dynamic-width');
            let isPlaying = (this._currentStatus === 'Playing');
            let hasActivePlayer = !!(this._controller && this._controller._getActivePlayer());
            let hasTabletPlayBtn = (tabletSetting === 2 || tabletSetting === 3) && !this._gameModeActive;
            let showStatusPlay = !hasActivePlayer && !hasTabletPlayBtn && this._isActiveState && (width >= 120 || isDynamic || hideText);

            let permanentHideVis = ((width < 220 && !hideText && !isDynamic) || visStyle === 0 || !hasActivePlayer);
            if (this._currentStatus === 'Stopped' && (!this._origTitle || this._origTitle === _('No Media') || this._origTitle === 'No Media')) {
                permanentHideVis = true;
            }

            let btnSize = finalArtSize > 0 ? finalArtSize : Math.max(20, Math.min(28, maxArtDim));
            let iconSize = Math.max(14, Math.min(18, btnSize - 8));
            if (this._statusPlayBtn && this._statusPlayBtn.get_child()) {
                this._statusPlayBtn.get_child().set_icon_size(iconSize);
                this._statusPlayBtn.get_child().set_style(tabletIconCss);
            }

            let sideMargin = hideText ? 4 : (width < 180 ? 4 : this._settings.get_int('visualizer-padding'));

            if (showStatusPlay && this._statusPlayBtn) {
                this._statusPlayBtn.show();
                if (isSidePanel) {
                    this._statusPlayBtn.set_style(`width: ${btnSize}px; height: ${btnSize}px; border-radius: ${Math.floor(btnSize / 2)}px; margin-top: ${sideMargin}px; margin-bottom: 0px;`);
                    this._statusPlayBtn.x_align = Clutter.ActorAlign.CENTER;
                } else {
                    this._statusPlayBtn.set_style(`width: ${btnSize}px; height: ${btnSize}px; border-radius: ${Math.floor(btnSize / 2)}px; margin-left: ${sideMargin}px; margin-right: 0px;`);
                    this._statusPlayBtn.y_align = Clutter.ActorAlign.CENTER;
                }
            } else if (this._statusPlayBtn) {
                this._statusPlayBtn.hide();
                this._statusPlayBtn.set_style('margin: 0px;');
            }

            if (permanentHideVis) {
                this._visBin.hide();
                this._visBin.set_width(0);
                this._visBin.set_height(0);
                this._visBin.set_style('margin: 0px;');

                let isTabletVisible = (tabletSetting > 0 && !this._gameModeActive);
                let artMargin = hideText ? 0 : (isTabletVisible ? 2 : sideMargin);
                if (isSidePanel) this._artBin.set_style(`margin-bottom: ${artMargin}px; margin-right: 0px;`);
                else this._artBin.set_style(`margin-right: ${artMargin}px; margin-bottom: 0px;`);
            } else {
                this._visBin.show();
                sideMargin = hideText ? 6 : this._settings.get_int('visualizer-padding');

                if (isSidePanel) {
                    this._visBin.set_style(`margin-top: ${sideMargin}px; margin-left: 0px;`);
                    this._visBin.set_height(-1);
                    this._visBin.set_width(finalArtSize);
                    this._visBin.x_align = Clutter.ActorAlign.CENTER;
                    this._artBin.x_align = Clutter.ActorAlign.CENTER;
                    if (this._tabletControls) this._tabletControls.x_align = Clutter.ActorAlign.CENTER;
                    this._artBin.set_style(`margin-bottom: ${sideMargin}px; margin-right: 0px;`);
                } else {
                    this._visBin.set_style(`margin-left: ${sideMargin}px; margin-top: 0px;`);
                    this._visBin.set_width(-1);
                    this._visBin.set_height(-1);
                    this._visBin.x_align = Clutter.ActorAlign.END;
                    this._artBin.x_align = Clutter.ActorAlign.START;
                    this._artBin.set_style(`margin-right: ${sideMargin}px; margin-bottom: 0px;`);
                }

                if (forceHideVis) {
                    this._visBin.opacity = 0;
                    this._visBin.reactive = false;
                } else if (!this._visAnimatingHide && !this._visAnimatingReturn && !this._visBin.get_transition('opacity')) {
                    let hidePillVis = this._settings.get_boolean('popup-hide-pill-visualizer') && this._settings.get_boolean('popup-show-visualizer');
                    if (!hidePillVis || !this._isPopupOpen) {
                        let targetOp = (this._settings.get_boolean('enable-transparency') && this._settings.get_boolean('transparency-vis'))
                            ? Math.round(this._settings.get_int('transparency-strength') * 2.55) : 255;
                        this._visBin.opacity = targetOp;
                    }
                }
            }

            if (!this._visAnimatingHide && !this._visAnimatingReturn && this._visBin && !this._visBin.get_transition('translation_x')) {
                this._visBin.translation_x = 0;
                this._visBin.translation_y = 0;
            }

            let borderOffset = this._settings.get_boolean('show-pill-border') ? 2 : 0;
            let effectiveHeight = height - borderOffset;

            let showArtist = this._settings.get_boolean('show-artist');

            if (!showArtist) {
                this._artistScroll.hide();
            } else if (effectiveHeight < 46 && !this._inPanel) {
                this._artistScroll.hide();
            } else if (this._inPanel && effectiveHeight < 30) {
                this._artistScroll.hide();
            } else {
                this._artistScroll.show();
            }

            this._titleScroll.setLabelStyle(`font-size: ${fontSizeTitle}; font-weight: 800; color: ${customTextStr}; margin: 0px; padding: 0px;`);
            this._artistScroll.setLabelStyle(`font-size: ${fontSizeArtist}; font-weight: 500; color: ${customTextAlpha}; margin: 0px; padding: 0px;`);

            this._updateTextDisplay();

            let targetWidth = confWidth;
            let targetHeight = height;

            if (isSidePanel) {
                targetWidth = height;
                let elementsH = this._padY * 2;

                if (this._artBin.visible) {
                    let isVisHidden = !this._visBin.visible && !(this._statusPlayBtn && this._statusPlayBtn.visible);
                    let artM = (!tabletSetting || this._gameModeActive) ? (isVisHidden ? ((width < 180 && !hideText) ? 4 : 8) : this._settings.get_int('visualizer-padding')) : 2;
                    elementsH += finalArtSize + artM;
                }
                if (this._visBin.visible) elementsH += this._visBin.get_preferred_height(-1)[1] + this._settings.get_int('visualizer-padding');
                if (this._statusPlayBtn && this._statusPlayBtn.visible) elementsH += this._statusPlayBtn.get_preferred_height(-1)[1] + this._settings.get_int('visualizer-padding');
                if (this._tabletControls.visible) elementsH += this._tabletControls.get_preferred_height(-1)[1];

                targetHeight = Math.max(elementsH, 60);
                this._targetHeight = targetHeight;
                this._targetWidth = targetWidth;

                if (this._isActiveState && this._body.height > 0 && this._body.height !== targetHeight) {
                    if (this._titleScroll) this._titleScroll.ignoreResizeFor(450);
                    if (this._artistScroll) this._artistScroll.ignoreResizeFor(450);
                    this._body.ease({ height: targetHeight, width: targetWidth, duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
                    if (this._blurBackdrop) this._blurBackdrop.ease({ height: targetHeight, width: targetWidth, duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
                } else {
                    this._body.set_height(targetHeight);
                    this._body.set_width(targetWidth);
                    if (this._blurBackdrop) {
                        this._blurBackdrop.set_height(targetHeight);
                        this._blurBackdrop.set_width(targetWidth);
                    }
                    if (this._blurController) {
                        this._blurController.updateDimensions(targetWidth, targetHeight);
                    }
                }
            } else {
                let startW = Math.round(this._body.width);
                if (this._settings.get_boolean('pill-dynamic-width') || hideText) {
                    let currentWidth = startW;
                    this._body.remove_transition('width');
                    if (this._blurBackdrop) this._blurBackdrop.remove_transition('width');

                    let elementsW = this._padX * 2;
                    let currentSideMargin = hideText ? 4 : this._settings.get_int('visualizer-padding');

                    if (this._artBin.visible) {
                        let isVisHidden = !this._visBin.visible && !(this._statusPlayBtn && this._statusPlayBtn.visible);
                        let artM = 0;
                        if (isVisHidden) {
                            artM = hideText ? 0 : ((!tabletSetting || this._gameModeActive) ? ((width < 180) ? 4 : 8) : 2);
                        } else {
                            artM = currentSideMargin;
                        }
                        elementsW += finalArtSize + artM;
                    }
                    if (this._tabletControls.visible) elementsW += this._tabletControls.get_preferred_width(-1)[1];
                    if (this._visBin.visible) elementsW += this._visBin.get_preferred_width(-1)[1] + currentSideMargin;
                    if (this._statusPlayBtn && this._statusPlayBtn.visible) elementsW += this._statusPlayBtn.get_preferred_width(-1)[1] + currentSideMargin;

                    let titleW = hideText ? 0 : this._titleScroll._label1.get_preferred_width(-1)[1];
                    let artistW = (hideText || !this._artistScroll.visible) ? 0 : this._artistScroll._label1.get_preferred_width(-1)[1];

                    elementsW += Math.max(titleW, artistW) + (hideText ? 0 : 12);
                    let monitor = Main.layoutManager.findMonitorForActor(this);
                    let maxAvailableW = monitor ? monitor.width - 40 : 800;

                    let isLyricActive = (this._lyricObj && this._lyricObj.content);

                    if (isLyricActive && !hideText) {
                        targetWidth = Math.min(confWidth, maxAvailableW);
                    } else {
                        targetWidth = hideText ? elementsW : Math.min(Math.max(elementsW, 120), confWidth);
                        targetWidth = Math.min(targetWidth, maxAvailableW);
                    }

                    if (currentWidth > 0 && Math.abs(targetWidth - currentWidth) < 10) {
                        targetWidth = currentWidth;
                    }
                }

                this._targetWidth = targetWidth;
                this._targetHeight = targetHeight;

                if (this._isActiveState && startW > 0 && startW !== targetWidth) {
                    if (this._titleScroll) this._titleScroll.ignoreResizeFor(450);
                    if (this._artistScroll) this._artistScroll.ignoreResizeFor(450);
                    this._body.set_width(startW);
                    if (this._blurBackdrop) {
                        this._blurBackdrop.set_width(startW);
                    }
                    this._body.ease({ width: targetWidth, height: targetHeight, duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
                    if (this._blurBackdrop) {
                        this._blurBackdrop.ease({
                            width: targetWidth,
                            height: targetHeight,
                            duration: 400,
                            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                            onStopped: (isFinished) => {
                                if (!isFinished) return;
                                if (this._blurBackdrop) {
                                    this._blurBackdrop.set_width(targetWidth);
                                    this._blurBackdrop.set_height(targetHeight);
                                }
                                if (this._blurController) {
                                    this._blurController.updateDimensions(targetWidth, targetHeight);
                                    this._blurController.invalidate();
                                }
                            }
                        });
                    }
                } else {
                    this._body.set_width(targetWidth);
                    this._body.set_height(targetHeight);
                    if (this._blurBackdrop) {
                        this._blurBackdrop.set_width(targetWidth);
                        this._blurBackdrop.set_height(targetHeight);
                    }
                    if (this._blurController) {
                        this._blurController.updateDimensions(targetWidth, targetHeight);
                    }
                }
            }

            if (this._idleDimId) { GLib.Source.remove(this._idleDimId); this._idleDimId = null; }

            this._idleDimId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                this._idleDimId = null;
                if (!this.get_parent() || !this.get_stage()) return GLib.SOURCE_REMOVE;
                if (this._titleScroll) this._titleScroll._checkResize();
                if (this._artistScroll) this._artistScroll._checkResize();

                if (this._isActiveState && this._settings.get_boolean('pill-dynamic-width')
                    && !this._isSidePanel && !this._settings.get_boolean('hide-text')) {
                    let titleW = this._titleScroll._label1.get_preferred_width(-1)[1];
                    let artistW = this._artistScroll.visible
                        ? this._artistScroll._label1.get_preferred_width(-1)[1] : 0;
                    let textW = Math.max(titleW, artistW) + 12;

                    let elementsW = this._padX * 2;
                    let confWidth = this._inPanel
                        ? this._settings.get_int('panel-pill-width')
                        : this._settings.get_int('pill-width');
                    let finalArtSize = this._artBin.visible ? this._artBin.width : 0;
                    let visStyle = this._settings.get_int('visualizer-style');
                    let sideMargin = this._settings.get_int('visualizer-padding');

                    if (finalArtSize > 0) {
                        let isVisHidden = !this._visBin.visible && !(this._statusPlayBtn && this._statusPlayBtn.visible);
                        let artM = isVisHidden ? 8 : sideMargin;
                        elementsW += finalArtSize + artM;
                    }
                    if (this._tabletControls.visible)
                        elementsW += this._tabletControls.get_preferred_width(-1)[1];
                    if (this._visBin.visible)
                        elementsW += this._visBin.get_preferred_width(-1)[1] + sideMargin;
                    if (this._statusPlayBtn && this._statusPlayBtn.visible)
                        elementsW += this._statusPlayBtn.get_preferred_width(-1)[1] + sideMargin;

                    elementsW += textW;
                    let isLyric = (this._lyricObj && this._lyricObj.content);
                    let monitor = Main.layoutManager.findMonitorForActor(this);
                    let maxAvailableW = monitor ? monitor.width - 40 : 800;

                    let newTarget;
                    if (isLyric) {
                        newTarget = Math.min(confWidth, maxAvailableW);
                    } else {
                        newTarget = Math.min(Math.max(elementsW, 120), confWidth);
                        newTarget = Math.min(newTarget, maxAvailableW);
                    }

                    if (Math.abs(newTarget - this._targetWidth) > 10) {
                        if (this._titleScroll) this._titleScroll.ignoreResizeFor(350);
                        if (this._artistScroll) this._artistScroll.ignoreResizeFor(350);
                        this._targetWidth = newTarget;
                        this._body.ease({
                            width: newTarget,
                            duration: 300,
                            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                            onStopped: (isFinished) => {
                                if (!isFinished) return;
                                if (this._titleScroll) this._titleScroll._checkResize();
                                if (this._artistScroll) this._artistScroll._checkResize();
                            }
                        });
                        if (this._isBlurActive()) {
                            this._blurBackdrop.ease({
                                width: newTarget,
                                duration: 300,
                                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                                onStopped: (isFinished) => {
                                    if (!isFinished) return;
                                    if (this._blurController) {
                                        this._blurController.updateDimensions(newTarget, this._targetHeight);
                                        this._blurController.invalidate();
                                    }
                                }
                            });
                        }
                    }
                }

                return GLib.SOURCE_REMOVE;
            });

            if (!this._isActiveState) {
                this.set_style('margin: 0px;');
                this.visible = false;
                this.set_width(0);
                this._stopVisibilityTimer();
                return;
            }

            let marginStart = this._settings.get_int('pill-margin-start');
            let marginEnd = this._settings.get_int('pill-margin-end');
            if (isSidePanel) {
                this.set_style(`margin-top: ${marginStart}px; margin-bottom: ${marginEnd}px; margin-left: 0px; margin-right: 0px;`);
            } else {
                this.set_style(`margin-left: ${marginStart}px; margin-right: ${marginEnd}px; margin-top: 0px; margin-bottom: 0px;`);
            }

            this.visible = true;
            this._ensureVisibilityTimer();
        }

        _animateSlide(offset) {
            if (!this._body || !this._settings.get_boolean('enable-scroll-animation')) return;
            this._body.ease({
                translation_x: offset, duration: 100, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                onStopped: (isFinished) => {
                    if (isFinished && this._body) {
                        this._body.ease({ translation_x: 0, duration: 250, mode: Clutter.AnimationMode.EASE_OUT_BACK });
                    }
                }
            });
            if (this._isBlurActive()) {
                this._blurBackdrop.ease({
                    translation_x: offset, duration: 100, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                    onStopped: (isFinished) => {
                        if (isFinished && this._blurBackdrop) {
                            this._blurBackdrop.ease({ translation_x: 0, duration: 250, mode: Clutter.AnimationMode.EASE_OUT_BACK });
                        }
                    }
                });
            }
        }

        setLyric(lyricObj) {
            let oldContent = this._lyricObj ? this._lyricObj.content : null;
            let newContent = lyricObj ? lyricObj.content : null;
            let oldTime = this._lyricObj ? this._lyricObj.time : null;
            let newTime = lyricObj ? lyricObj.time : null;

            let contentChanged = (oldContent !== newContent || oldTime !== newTime);
            let wasActive = !!oldContent;
            this._lyricObj = lyricObj;
            let isActive = !!newContent;

            if (!this._isActiveState) return;

            if (contentChanged) {
                this._updateTextDisplay(false);
            }

            // Word-level karaoke markup in Pill (updates text markup silently without moving text position)
            if (this._lyricObj && Array.isArray(this._lyricObj.words) && this._lyricObj.words.length > 0 && this._titleScroll) {
                let currentMs = this._lyricObj.positionMs || 0;
                let markup = "";
                for (let wIdx = 0; wIdx < this._lyricObj.words.length; wIdx++) {
                    const word = this._lyricObj.words[wIdx];
                    let rawText = word.text || "";
                    let wStr = rawText.trim();
                    if (!wStr) continue;
                    let escapedText = GLib.markup_escape_text(wStr, -1);
                    let hasSp = typeof word.hasSpace === "boolean"
                        ? word.hasSpace
                        : (/\s$/.test(rawText) || (wIdx < this._lyricObj.words.length - 1 && !/[\u3040-\u9FFF\uAC00-\uD7AF]/.test(wStr)));
                    let space = hasSp ? " " : "";
                    if (currentMs >= word.time) {
                        markup += `<b><span alpha="100%">${escapedText}</span></b>${space}`;
                    } else {
                        markup += `<span alpha="45%">${escapedText}</span>${space}`;
                    }
                }
                if (markup) {
                    this._titleScroll.updateLyricMarkup(markup.trim());
                }
            }

            if (contentChanged && wasActive !== isActive) {
                this._updateDimensions();
            }
        }

        updateDisplay(title, artist, artUrl, status, busName, isSkipActive, player = null, album = null) {
            if (!this.get_parent()) return;

            let statusChanged = this._currentStatus !== status;
            let busChanged = this._currentBusName !== busName;
            let titleChanged = this._origTitle !== title;
            let artistChanged = this._origArtist !== artist;
            let albumChanged = (this._origAlbum || '') !== (album || '');
            let artChanged = this._lastArtUrl !== artUrl;

            let forceUpdate = busChanged;
            let contentChanged = forceUpdate || statusChanged || titleChanged || artistChanged || albumChanged || artChanged;

            if (!contentChanged && this._isActiveState && this.opacity > 0) {
                this._updatePlayingStates();

                if (this._controller._expandedPlayer && this._controller._expandedPlayer.visible) {
                    if (player) this._controller._expandedPlayer.setPlayer(player);
                    this._controller._expandedPlayer.updateContent(title, artist, artUrl, status);
                }
                return;
            }

            this._currentStatus = status;

            if (statusChanged) {
                this._updatePlayingStates();
            }

            if (this._playPauseBtnTablet) {
                let icon = this._playPauseBtnTablet.get_child();
                if (icon) {
                    icon.icon_name = (status === 'Playing')
                        ? 'media-playback-pause-symbolic'
                        : 'media-playback-start-symbolic';
                }
            }


            if (busChanged) {
                this._currentBusName = busName;
                this._lastTitle = null;
                this._lastArtist = null;
                this._lastArtUrl = null;
                this._origTitle = null;
                this._origArtist = null;
                this._origAlbum = null;
                this._lyricObj = null;
                if (this._hideGraceTimer) {
                    GLib.Source.remove(this._hideGraceTimer);
                    this._hideGraceTimer = null;
                }
            }

            if (!title || status === 'Stopped') {
                if (isSkipActive) return;

                this._lyricObj = null;
                let tempTitle = title || this._origTitle;
                let tempArtist = artist || this._origArtist;
                let tempAlbum = title ? album : this._origAlbum;

                let anyPlaying = false;
                if (this._controller && this._controller._proxies) {
                    for (let p of this._controller._proxies.values()) {
                        if (p.PlaybackStatus === 'Playing') {
                            anyPlaying = true;
                            break;
                        }
                    }
                }

                let alwaysShow = this._settings.get_boolean('always-show-pill');

                let manualBus = this._settings.get_string('selected-player-bus');
                let isManuallySelected = (manualBus !== '' && busName === manualBus);

                let shouldKeepOpen = alwaysShow || anyPlaying || isManuallySelected;

                if (shouldKeepOpen && (!tempTitle || tempTitle === '')) {
                    let last = this._controller ? this._controller.getLastPlayedTrack() : null;
                    if (last && last.title) {
                        tempTitle = last.title;
                        tempArtist = last.artist || '';
                        tempAlbum = last.album || null;
                        if (!artUrl && last.artUrl) artUrl = last.artUrl;
                        if (last.avgColor) {
                            this._targetColor = last.avgColor;
                            this._applyStyle(last.avgColor.r, last.avgColor.g, last.avgColor.b);
                            this._updateVisualizerColor();
                        }
                    } else {
                        tempTitle = _('No Media');
                        tempArtist = _('Waiting for playback...');
                        tempAlbum = null;

                        let isLight = this._settings.get_boolean('light-mode');
                        this._targetColor = isLight ? { r: 242, g: 242, b: 245 } : { r: 40, g: 40, b: 40 };
                        this._updateVisualizerColor();
                        this._lastArtUrl = null;

                        if (this._interfaceSettings && this._settings.get_boolean('sync-accent-color')) {
                            this._interfaceSettings.set_string('accent-color', this._originalAccent || 'blue');
                        }
                    }
                }

                let [topLine, bottomLine] = this._composeLines(tempTitle, tempArtist, tempAlbum);
                if (this._titleScroll) this._titleScroll.setText(topLine || '', true, 0);
                if (this._artistScroll) this._artistScroll.setText(bottomLine || '', true);

                if (shouldKeepOpen) {
                    this._origTitle = tempTitle;
                    this._origArtist = tempArtist;
                    this._origAlbum = tempAlbum;

                    if (this._hideGraceTimer) {
                        GLib.Source.remove(this._hideGraceTimer);
                        this._hideGraceTimer = null;
                    }

                    this._currentStatus = 'Stopped';
                    this._updatePlayingStates();

                    this._updateDimensions();

                    if (!this._isActiveState || this.opacity === 0 || this.width <= 1) {
                        this._isActiveState = true;
                        this.reactive = true;
                        this.visible = true;
                        this._ensureVisibilityTimer();

                        this._updateDimensions();
                        let finalWidth = this._targetWidth;
                        let finalHeight = this._targetHeight;

                        // A fixed width set before: reading this.width instead measures the whole pill, an error while its dock
                        // is not in the stage yet (login, unlock).
                        if (this.natural_width_set || this.min_width_set) {
                            this.set_width(-1);
                        }
                        if (this._isSidePanel) {
                            this._body.set_height(1);
                            this._body.set_width(finalWidth);
                            if (this._isBlurActive()) {
                                this._blurBackdrop.set_height(1);
                                this._blurBackdrop.set_width(finalWidth);
                            }
                        } else {
                            this._body.set_width(1);
                            this._body.set_height(finalHeight);
                            if (this._isBlurActive()) {
                                this._blurBackdrop.set_width(1);
                                this._blurBackdrop.set_height(finalHeight);
                            }
                        }

                        this.opacity = 0;
                        this.ease({
                            opacity: 255,
                            duration: 500,
                            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                            onStopped: () => {
                                this._checkRealVisibility();
                                if (this._blurController) {
                                    this._blurController.setOpacityFactor(1.0);
                                    this._blurController.scheduleUpdateSize();
                                }
                            }
                        });
                        this._body.ease({
                            width: finalWidth,
                            height: finalHeight,
                            duration: 500,
                            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                            onStopped: () => {
                                if (this._titleScroll) this._titleScroll._checkResize();
                                if (this._artistScroll) this._artistScroll._checkResize();
                            }
                        });
                        if (this._isBlurActive()) {
                            this._blurBackdrop.opacity = 255;
                            this._blurBackdrop.show();
                            this._blurBackdrop.ease({
                                width: finalWidth,
                                height: finalHeight,
                                duration: 500,
                                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                                onStopped: (isFinished) => {
                                    if (!isFinished) return;
                                    if (this._blurBackdrop) {
                                        this._blurBackdrop.set_width(finalWidth);
                                        this._blurBackdrop.set_height(finalHeight);
                                    }
                                    if (this._blurController) {
                                        this._blurController.updateDimensions(finalWidth, finalHeight);
                                        this._blurController.invalidate();
                                    }
                                }
                            });
                        }
                    }

                    if (forceUpdate || artUrl !== this._lastArtUrl || titleChanged) {
                        this._lastArtUrl = artUrl;
                        if (artUrl) {
                            let fileExists = true;
                            if (artUrl.startsWith('file://')) {
                                fileExists = Gio.File.new_for_uri(artUrl).query_exists(null);
                            }
                            if (fileExists) {
                                if (this._artDebounceTimer) {
                                    GLib.Source.remove(this._artDebounceTimer);
                                    this._artDebounceTimer = null;
                                }
                                if (this._settings.get_boolean('show-album-art')) {
                                    this._artBin.show();
                                    this._artBin.opacity = 255;
                                } else {
                                    this._artBin.hide();
                                }
                                this._artWidget.setArt(artUrl, true);
                                this._loadColorFromArt(artUrl);
                            } else {
                                this._lastArtUrl = null;
                                this._updateArtVisibility();
                                this._startColorTransition();
                            }
                        } else {
                            this._updateArtVisibility();
                            this._startColorTransition();
                        }
                    } else {
                        this._startColorTransition();
                    }

                    if (this._controller && this._controller._expandedPlayer && this._controller._expandedPlayer.visible) {
                        this._controller._expandedPlayer.updateContent(this._origTitle, this._origArtist, this._lastArtUrl, 'Stopped');
                    }
                    return;
                }

                if (!this._hideGraceTimer && this._isActiveState) {
                    if (this._visualizer) this._visualizer.setPlaying(false);
                    this._hideGraceTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 5000, () => {
                        if (!this.get_parent()) {
                            this._hideGraceTimer = null;
                            return GLib.SOURCE_REMOVE;
                        }

                        this._isActiveState = false;
                        this.reactive = false;
                        this._stopVisibilityTimer();

                        if (this._interfaceSettings && this._settings.get_boolean('sync-accent-color')) {
                            this._interfaceSettings.set_string('accent-color', this._originalAccent || 'blue');
                        }

                        let targetW = this._isSidePanel ? this._body.width : 0;
                        let targetH = this._isSidePanel ? 0 : this._body.height;

                        this.ease({ opacity: 0, duration: 500, mode: Clutter.AnimationMode.EASE_OUT_QUAD });

                        this._body.ease({
                            width: targetW,
                            height: targetH,
                            duration: 500,
                            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                            onStopped: (isFinished) => {
                                if (!isFinished) return;
                                this._lastTitle = null;
                                this._lastArtist = null;
                                this._lastArtUrl = null;
                                this._currentBusName = null;
                                this.set_width(0);
                                this.visible = false;
                                if (this._blurController) this._blurController.disable();
                                if (this._blurBackdrop) this._blurBackdrop.visible = false;
                            }
                        });
                        if (this._isBlurActive()) {
                            this._blurBackdrop.ease({
                                width: targetW,
                                height: targetH,
                                duration: 500,
                                mode: Clutter.AnimationMode.EASE_OUT_QUAD
                            });
                        }

                        this._visualizer.setPlaying(false);
                        this._hideGraceTimer = null;
                        return GLib.SOURCE_REMOVE;
                    });
                }
                return;
            }

            if (this._hideGraceTimer) {
                GLib.Source.remove(this._hideGraceTimer);
                this._hideGraceTimer = null;
            }

            let origTitle = title;
            let origArtist = artist;
            this._origTitle = origTitle;
            this._origArtist = origArtist;
            this._origAlbum = album;
            this._updateTextDisplay(forceUpdate);

            const artNeedsUpdate = Boolean(forceUpdate || artUrl !== this._lastArtUrl || titleChanged);
            if (artNeedsUpdate) {
                this._lastArtUrl = artUrl;
                if (artUrl) {
                    if (this._artDebounceTimer) {
                        GLib.Source.remove(this._artDebounceTimer);
                        this._artDebounceTimer = null;
                    }
                    if (this._settings.get_boolean('show-album-art')) {
                        this._artBin.show();
                        this._artBin.opacity = 255;
                    } else {
                        this._artBin.hide();
                    }
                } else {
                    this._updateArtVisibility();
                }
            }

            if (!this._isActiveState || this.opacity === 0 || this.width <= 1) {
                if (this._interfaceSettings && this._settings.get_boolean('sync-accent-color')) {
                    this._originalAccent = this._interfaceSettings.get_string('accent-color');
                }

                this._isActiveState = true;
                this.reactive = true;
                this.visible = true;
                this._ensureVisibilityTimer();

                this._updatePlayingStates();
                let finalWidth = this._targetWidth;
                let finalHeight = this._targetHeight;

                // A fixed width set before: reading this.width instead measures the whole pill, an error while its dock
                // is not in the stage yet (login, unlock).
                if (this.natural_width_set || this.min_width_set) {
                    this.set_width(-1);
                }

                if (this._isSidePanel) {
                    this._body.set_height(1);
                    this._body.set_width(finalWidth);
                    if (this._isBlurActive()) {
                        this._blurBackdrop.set_height(1);
                        this._blurBackdrop.set_width(finalWidth);
                    }
                } else {
                    this._body.set_width(1);
                    this._body.set_height(finalHeight);
                    if (this._isBlurActive()) {
                        this._blurBackdrop.set_width(1);
                        this._blurBackdrop.set_height(finalHeight);
                    }
                }

                this.opacity = 0;
                this.ease({
                    opacity: 255,
                    duration: 500,
                    mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                    onStopped: () => {
                        this._checkRealVisibility();
                        if (this._blurController) {
                            this._blurController.setOpacityFactor(1.0);
                            this._blurController.scheduleUpdateSize();
                        }
                    }
                });
                this._body.ease({
                    width: finalWidth,
                    height: finalHeight,
                    duration: 500,
                    mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                    onStopped: () => {
                        if (this._titleScroll) this._titleScroll._checkResize();
                        if (this._artistScroll) this._artistScroll._checkResize();
                    }
                });
                if (this._isBlurActive()) {
                    this._blurBackdrop.opacity = 255;
                    this._blurBackdrop.show();
                    this._blurBackdrop.ease({
                        width: finalWidth,
                        height: finalHeight,
                        duration: 500,
                        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                        onStopped: (isFinished) => {
                            if (!isFinished) return;
                            if (this._blurBackdrop) {
                                this._blurBackdrop.set_width(finalWidth);
                                this._blurBackdrop.set_height(finalHeight);
                            }
                            if (this._blurController) {
                                this._blurController.updateDimensions(finalWidth, finalHeight);
                                this._blurController.invalidate();
                            }
                        }
                    });
                }
            } else {
                this._updatePlayingStates();
            }

            if (artNeedsUpdate) {
                if (artUrl) {
                    this._artWidget.setArt(artUrl, true);
                    this._loadColorFromArt(artUrl);
                }
            } else {
                if (statusChanged) {
                    this._startColorTransition();
                }
                if (this._controller && this._controller._trackHistory && this._controller._trackHistory.length > 0) {
                    let entry = this._controller._trackHistory[0];
                    if (!entry.avgColor && this._targetColor) {
                        entry.avgColor = { r: Math.round(this._targetColor.r), g: Math.round(this._targetColor.g), b: Math.round(this._targetColor.b) };
                        this._controller._settings.set_string('playback-history', JSON.stringify(this._controller._trackHistory));
                    }
                }
            }

            if (this._controller._expandedPlayer && this._controller._expandedPlayer.visible) {
                if (player) {
                    this._controller._expandedPlayer.setPlayer(player);
                }
                this._controller._expandedPlayer.updateContent(origTitle, origArtist, this._lastArtUrl, this._currentStatus);
            }
        }

        // What the two text lines show; anything the player does not report falls back to title / artist.
        _composeLines(title, artist, album) {
            const name = typeof album === 'string' ? album.trim() : '';
            if (!title || !name) return [title, artist];

            const pick = (mode, base) => {
                if (mode === 1) return name;
                if (mode === 2 && base && base !== name) return `${base} • ${name}`;
                return base;
            };
            const top = pick(this._settings.get_int('pill-top-line'), title);
            const bottom = pick(this._settings.get_int('pill-bottom-line'), artist);
            return [top, bottom === top ? artist : bottom];
        }

        _updateTextDisplay(forceUpdate = false) {
            let [t, a] = this._composeLines(this._origTitle, this._origArtist, this._origAlbum);
            let lyricTime = 0;

            let target = this._settings.get_int('target-container');
            this._inPanel = (target > 0);

            let borderOffset = this._settings.get_boolean('show-pill-border') ? 2 : 0;
            let currentHeight = this._inPanel ? this._settings.get_int('panel-pill-height') : this._settings.get_int('pill-height');
            let effectiveHeight = currentHeight - borderOffset;

            let isSqueezed = (this._inPanel && effectiveHeight < 30) || (!this._inPanel && effectiveHeight < 46);

            let showArtist = this._settings.get_boolean('show-artist');
            if (!showArtist) {
                a = null;
            }

            if (showArtist && this._settings.get_boolean('inline-artist') && isSqueezed && a && t) {
                t = `${t} • ${a}`;
                a = null;
            }

            if (this._lyricObj && this._lyricObj.content) {
                t = this._lyricObj.content;
                lyricTime = this._lyricObj.time || 0;
            }

            let titleChanged = (this._lastTitle !== t);
            let artistChanged = (this._lastArtist !== a);

            if (titleChanged || artistChanged || forceUpdate) {
                if (this._titleScroll && (titleChanged || forceUpdate)) {
                    this._titleScroll.setText(t || _('Loading...'), forceUpdate, lyricTime);
                }
                if (this._artistScroll && (artistChanged || (forceUpdate && !lyricTime && (!this._lyricObj || !this._lyricObj.content)))) {
                    this._artistScroll.setText(a || '', forceUpdate);
                }
                this._lastTitle = t;
                this._lastArtist = a;
            }
        }

        _loadColorFromArt(artUrl) {
            let file = Gio.File.new_for_uri(artUrl);
            if (this._colorCancellable) {
                this._colorCancellable.cancel();
            }
            this._colorCancellable = new Gio.Cancellable();

            file.load_contents_async(this._colorCancellable, (f, res) => {
                let ok = false;
                let bytes = null;
                try {
                    [ok, bytes] = f.load_contents_finish(res);
                } catch (e) {
                    if (!(e instanceof GLib.Error && e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))) {
                        console.debug(`[Dynamic Music Pill] Failed to load art color: ${e.message}`);
                    }
                    return;
                }
                if (!ok || !bytes || !this._visualizer || !this._settings) return;

                let stream = Gio.MemoryInputStream.new_from_bytes(bytes);
                GdkPixbuf.Pixbuf.new_from_stream_async(stream, this._colorCancellable, (source, pixRes) => {
                    let pixbuf = null;
                    try {
                        pixbuf = GdkPixbuf.Pixbuf.new_from_stream_finish(pixRes);
                    } catch (pixErr) {
                        if (!(pixErr instanceof GLib.Error && pixErr.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))) {
                            console.debug(`[Dynamic Music Pill] Failed to decode art pixbuf: ${pixErr.message}`);
                        }
                        return;
                    }
                    if (!pixbuf || !this._visualizer || !this._settings) return;

                    this._targetColor = getAverageColor(pixbuf);

                    if (this._controller && this._controller._trackHistory && this._controller._trackHistory.length > 0) {
                        let entry = this._controller._trackHistory[0];
                        if (!entry.avgColor) {
                            entry.avgColor = { r: Math.round(this._targetColor.r), g: Math.round(this._targetColor.g), b: Math.round(this._targetColor.b) };
                            this._controller._settings.set_string('playback-history', JSON.stringify(this._controller._trackHistory));
                        }
                    }

                    if (this._interfaceSettings && this._settings.get_boolean('sync-accent-color')) {
                        let closestAccent = getClosestGnomeAccent(this._targetColor.r, this._targetColor.g, this._targetColor.b);
                        this._interfaceSettings.set_string('accent-color', closestAccent);
                    }

                    if (this._visualizer && this._visualizer.setColor) {
                        this._updateVisualizerColor();
                        this._startColorTransition();
                    }
                });
            });
        }

        _updateVisualizerColor() {
            if (!this._visualizer || !this._visualizer.setColor) return;

            if (this._settings.get_boolean('use-custom-colors')) {
                let visColorStr = this._settings.get_string('custom-vis-color').split(',');
                let parseChan = (v, def) => { let n = parseInt(v); return isNaN(n) ? def : n; };
                let r = parseChan(visColorStr[0], 255);
                let g = parseChan(visColorStr[1], 255);
                let b = parseChan(visColorStr[2], 255);
                this._visualizer.setColor({ r, g, b, exact: true });
            } else if (this._settings.get_boolean('light-mode')) {
                let base = (this._lastArtUrl && this._targetColor) ? this._targetColor : { r: 65, g: 65, b: 70 };
                let r = Math.max(25, Math.min(135, Math.floor(base.r * 0.55)));
                let g = Math.max(25, Math.min(135, Math.floor(base.g * 0.55)));
                let b = Math.max(25, Math.min(135, Math.floor(base.b * 0.55)));
                this._visualizer.setColor({ r, g, b, exact: true });
            } else {
                this._visualizer.setColor(this._targetColor || { r: 40, g: 40, b: 40 });
            }
        }

        _startColorTransition() {
            if (this._colorAnimId) { GLib.Source.remove(this._colorAnimId); this._colorAnimId = null; }
            let base = this._targetColor || { r: 40, g: 40, b: 40 };
            let isLightMode = this._settings.get_boolean('light-mode');
            let targetR, targetG, targetB;
            if (isLightMode) {
                if (!this._lastArtUrl) {
                    let c = (this._currentStatus === 'Playing') ? 242 : 234;
                    targetR = c;
                    targetG = c;
                    targetB = Math.min(255, c + 3);
                } else {
                    let artWeight = (this._currentStatus === 'Playing') ? 0.28 : 0.18;
                    let whiteBase = (this._currentStatus === 'Playing') ? 248 : 238;
                    targetR = Math.min(255, Math.floor(whiteBase * (1 - artWeight) + base.r * artWeight));
                    targetG = Math.min(255, Math.floor(whiteBase * (1 - artWeight) + base.g * artWeight));
                    targetB = Math.min(255, Math.floor(whiteBase * (1 - artWeight) + base.b * artWeight));
                }
            } else {
                let factor = (this._currentStatus === 'Playing') ? 0.6 : 0.4;
                targetR = Math.floor(base.r * factor);
                targetG = Math.floor(base.g * factor);
                targetB = Math.floor(base.b * factor);
            }

            let targetBorderOp = (this._currentStatus === 'Playing') ? 0.2 : 0.1;
            let startBorderOp = (typeof this._currentBorderOp === 'number') ? this._currentBorderOp : targetBorderOp;

            let startR = this._displayedColor.r;
            let startG = this._displayedColor.g;
            let startB = this._displayedColor.b;
            let steps = 60; let count = 0;
            this._colorAnimId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 33, () => {
                if (!this.get_parent()) {
                    this._colorAnimId = null;
                    return GLib.SOURCE_REMOVE;
                }
                count++;
                let progress = count / steps;
                let t = progress * progress * (3 - 2 * progress);
                let r = Math.floor(startR + (targetR - startR) * t);
                let g = Math.floor(startG + (targetG - startG) * t);
                let b = Math.floor(startB + (targetB - startB) * t);
                this._currentBorderOp = startBorderOp + (targetBorderOp - startBorderOp) * t;
                this._applyStyle(r, g, b);
                if (count >= steps) { this._displayedColor = { r: targetR, g: targetG, b: targetB }; this._currentBorderOp = targetBorderOp; this._colorAnimId = null; return GLib.SOURCE_REMOVE; }
                return GLib.SOURCE_CONTINUE;
            });
        }

        _applyStyle(r, g, b) {
            let dynR = r, dynG = g, dynB = b;
            let isLightMode = this._settings.get_boolean('light-mode');
            let defChan = isLightMode ? 242 : 40;

            let safeDynR = (typeof dynR === 'number' && !isNaN(dynR)) ? Math.floor(dynR) : defChan;
            let safeDynG = (typeof dynG === 'number' && !isNaN(dynG)) ? Math.floor(dynG) : defChan;
            let safeDynB = (typeof dynB === 'number' && !isNaN(dynB)) ? Math.floor(dynB) : (isLightMode ? 245 : 40);

            if (this._settings.get_boolean('use-custom-colors')) {
                let customBg = this._settings.get_string('custom-bg-color').split(',');
                let parseChan = (v, def) => { let n = parseInt(v); return isNaN(n) ? def : n; };
                r = parseChan(customBg[0], 40);
                g = parseChan(customBg[1], 40);
                b = parseChan(customBg[2], 40);
            }
            if (!this._body || !this._body.get_parent()) return;

            let alpha = (typeof this._currentBgAlpha === 'number' && !isNaN(this._currentBgAlpha)) ? this._currentBgAlpha : 1.0;

            let safeR = (typeof r === 'number' && !isNaN(r)) ? Math.floor(r) : defChan;
            let safeG = (typeof g === 'number' && !isNaN(g)) ? Math.floor(g) : defChan;
            let safeB = (typeof b === 'number' && !isNaN(b)) ? Math.floor(b) : (isLightMode ? 245 : 40);

            let safePadY = (typeof this._padY === 'number' && !isNaN(this._padY)) ? Math.floor(this._padY) : 6;
            let safePadX = (typeof this._padX === 'number' && !isNaN(this._padX)) ? Math.floor(this._padX) : 14;
            let safeRadius = (typeof this._radius === 'number' && !isNaN(this._radius)) ? Math.floor(this._radius) : 28;

            let isBlurActive = this._settings.get_boolean('enable-blur-pill');
            let blurBlend = this._settings.get_boolean('blur-blend-color');

            let bgStyle;
            if (isBlurActive) {
                if (blurBlend) {
                    let blurAlpha = this._settings.get_boolean('enable-transparency') ? alpha : (isLightMode ? 0.55 : 0.40);
                    bgStyle = `background-color: rgba(${safeR}, ${safeG}, ${safeB}, ${blurAlpha});`;
                } else {
                    bgStyle = isLightMode
                        ? `background-color: rgba(242, 242, 245, 0.62);`
                        : `background-color: rgba(25, 25, 25, 0.45);`;
                }
            } else {
                bgStyle = `background-color: rgba(${safeR}, ${safeG}, ${safeB}, ${alpha});`;
            }

            let borderStyle = '';
            if (this._settings.get_boolean('show-pill-border') || isBlurActive) {
                let borderOp = isBlurActive ? (isLightMode ? 0.45 : 0.22) : ((typeof this._currentBorderOp === 'number') ? this._currentBorderOp : ((this._currentStatus === 'Playing') ? 0.2 : 0.1));
                let borderRgb = (isLightMode && !isBlurActive && !this._settings.get_boolean('use-custom-colors')) ? '0, 0, 0' : '255, 255, 255';
                if (isLightMode && !isBlurActive && !this._settings.get_boolean('use-custom-colors')) {
                    borderOp = Math.min(0.14, borderOp * 0.7);
                }
                borderStyle = `border-width: 1px; border-style: solid; border-color: rgba(${borderRgb}, ${borderOp});`;
            } else {
                borderStyle = `border-width: 0px; border-color: transparent;`;
            }

            let paddingStyle = `padding: ${safePadY}px ${safePadX}px;`;

            let radiusStyle = `border-radius: ${safeRadius}px;`;
            let shadow = isBlurActive ? 'box-shadow: none;' : (this._shadowCSS ? this._shadowCSS : 'box-shadow: none;');

            let css = `${bgStyle} ${borderStyle} ${paddingStyle} ${radiusStyle} ${shadow}`;

            if (this._lastBodyCss !== css) {
                this._lastBodyCss = css;
                this._body.set_style(css);
            }
            if (this._blurBackdrop) {
                let shouldBlur = isBlurActive && this.visible && !this._gameModeActive;
                if (shouldBlur) {
                    this._blurBackdrop.opacity = 255;
                    this._blurBackdrop.visible = true;
                    this._blurBackdrop.set_style(`border-radius: ${safeRadius}px; background-color: transparent;`);
                    if (this._blurController) {
                        this._blurController.setOpacityFactor(1.0);
                        this._blurController.enable();
                        this._blurController.updateRadius(safeRadius);
                        this._blurController.scheduleUpdateSize();
                    }
                } else {
                    this._blurBackdrop.visible = false;
                    if (this._blurController) this._blurController.disable();
                }
            }
            this._displayedColor = { r: safeDynR, g: safeDynG, b: safeDynB };

            if (this._controller && this._controller._expandedPlayer &&
                this._controller._expandedPlayer.visible && this._controller._expandedPlayer._pill === this) {
                this._controller._expandedPlayer.updateStyle(safeDynR, safeDynG, safeDynB, alpha);
            }
        }
    });
