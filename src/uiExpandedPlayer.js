import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GdkPixbuf from 'gi://GdkPixbuf';
import St from 'gi://St';
import Pango from 'gi://Pango';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { formatTime, smartUnpack, disableDockAutohide, restoreDockAutohide, getPlayerIcon } from './utils.js';
import {
    COPY_ICON_RESET_DELAY, COPY_ICON_FADE_IN_DURATION, COPY_ICON_FADE_OUT_DURATION,
    SUBPAGE_ANIM_IN_DURATION, SUBPAGE_ANIM_OUT_DURATION, SUBPAGE_BACK_BTN_WIDTH, SUBPAGE_HEADER_ICON_SIZE,
} from './constants.js';
import { gettext as _ } from 'resource:///org/gnome/shell/extensions/extension.js';
import { getMixerControl } from 'resource:///org/gnome/shell/ui/status/volume.js';
import { PixelSnappedBox, ScrollLabel, CrossfadeArt, _addBtnPressAnim } from './uiWidgets.js';
import { WaveformVisualizer } from './uiVisualizers.js';
import { parseChannel } from './colorChannel.js';
import { LyricsClient } from './LyricsClient.js';
import { LyricsWidget } from './uiLyricsWidget.js';
import { ActorBlurController, checkBlurRequirements } from './blurHelper.js';

export const ExpandedPlayer = GObject.registerClass(
    class ExpandedPlayer extends St.Widget {
        _init(controller, pill = null) {
            let [bgW, bgH] = global.display.get_size();

            super._init({
                name: 'music-pill-expanded-player',
                width: bgW,
                height: bgH,
                reactive: true,
                can_focus: true,
                visible: false,
                x: 0,
                y: 0
            });

            this._controller = controller;
            this._pill = pill || controller._pill;
            this._settings = controller._settings;
            this._player = null;
            this._updateTimer = null;
            this._seekLockTime = 0;
            this._currentArtUrl = null;
            this._lastArtUrl = null;
            this._lastPopupCss = null;
            this._isSpinning = false;

            this._backgroundBtn = new Clutter.Actor({
                name: 'popup-modal-background',
                reactive: true,
                x_expand: true,
                y_expand: true,
                width: bgW,
                height: bgH
            });
            this._backgroundBtn.connectObject('touch-event', (actor, event) => {
                let t = event.type();
                if (t === Clutter.EventType.TOUCH_BEGIN || t === Clutter.EventType.TOUCH_END) {
                    this.hide();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);
            this._backgroundBtn.connectObject('button-press-event', (actor, event) => {
                let btn = event.get_button();
                if (btn === 1 || btn === 2 || btn === 3) {
                    this.hide();
                    return Clutter.EVENT_STOP;
                } else if (btn === 8) {
                    if (this._currentSubPage) this._popPage();
                    else this.hide();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);
            this._backgroundBtn.connectObject('button-release-event', (actor, event) => {
                let btn = event.get_button();
                if (btn === 1 || btn === 2 || btn === 3 || btn === 8) {
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);
            this.connectObject(
                'key-press-event', (actor, event) => {
                    if (event.get_key_symbol() === Clutter.KEY_Escape) {
                        if (this._currentSubPage) this._popPage();
                        else this.hide();
                        return Clutter.EVENT_STOP;
                    }
                    return Clutter.EVENT_PROPAGATE;
                },
                'button-press-event', (actor, event) => {
                    let source = event ? event.get_source() : null;
                    let isInsideBox = Boolean(this._box && source && (source === this._box || this._box.contains(source)));
                    if (!isInsideBox) {
                        let btn = event ? event.get_button() : 1;
                        if (btn === 8 && this._currentSubPage) {
                            this._popPage();
                        } else {
                            this.hide();
                        }
                        return Clutter.EVENT_STOP;
                    }
                    return Clutter.EVENT_PROPAGATE;
                },
                'touch-event', (actor, event) => {
                    let source = event ? event.get_source() : null;
                    let isInsideBox = Boolean(this._box && source && (source === this._box || this._box.contains(source)));
                    if (!isInsideBox) {
                        let t = event ? event.type() : null;
                        if (t === Clutter.EventType.TOUCH_BEGIN || t === Clutter.EventType.TOUCH_END) {
                            this.hide();
                            return Clutter.EVENT_STOP;
                        }
                    }
                    return Clutter.EVENT_PROPAGATE;
                },
                this
            );
            this.add_child(this._backgroundBtn);

            this._box = new PixelSnappedBox({
                name: 'popup-main-box',
                style_class: 'music-pill-expanded',
                reactive: true,
                clip_to_allocation: false
            });
            this._box.layout_manager.orientation = Clutter.Orientation.VERTICAL;
            const _boxEventOverHint = (event) => {
                if (!this._firstHintBox || !this._firstHintBox.visible) return false;
                let [hx, hy] = this._firstHintBox.get_transformed_position();
                let [hw, hh] = this._firstHintBox.get_transformed_size();
                let [ex, ey] = event.get_coords();
                return ex >= hx && ex <= hx + hw && ey >= hy && ey <= hy + hh;
            };
            this._box.connectObject('button-press-event', (actor, event) => {
                if (_boxEventOverHint(event)) return Clutter.EVENT_PROPAGATE;
                return Clutter.EVENT_STOP;
            }, this);
            this._box.connectObject('button-release-event', (actor, event) => {
                if (_boxEventOverHint(event)) return Clutter.EVENT_PROPAGATE;
                if (event.get_button() === 8) {
                    if (this._currentSubPage) this._popPage();
                    else this.hide();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_STOP;
            }, this);
            this._box.connectObject('touch-event', (actor, event) => {
                if (!this._firstHintBox || !this._firstHintBox.visible) return Clutter.EVENT_STOP;
                let [hx, hy] = this._firstHintBox.get_transformed_position();
                let [hw, hh] = this._firstHintBox.get_transformed_size();
                let [ex, ey] = event.get_coords();
                if (ex >= hx && ex <= hx + hw && ey >= hy && ey <= hy + hh) return Clutter.EVENT_PROPAGATE;
                return Clutter.EVENT_STOP;
            }, this);
            this._box.connectObject('scroll-event', (actor, event) => {
                let dir = event.get_scroll_direction();
                let doBack = false;
                if (dir === Clutter.ScrollDirection.SMOOTH) {
                    let [dx, dy] = event.get_scroll_delta();
                    if (Math.abs(dx) > Math.abs(dy) && dx > 0.3) doBack = true;
                } else if (dir === Clutter.ScrollDirection.RIGHT) {
                    doBack = true;
                }
                if (doBack) {
                    if (this._currentSubPage) this._popPage();
                    else this.hide();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);
            this._currentSubPage = null;
            this._blurBackdrop = new St.Widget({
                name: 'popup-blur-backdrop',
                reactive: false,
                visible: false
            });
            this.add_child(this._blurBackdrop);
            this.add_child(this._box);

            this._blurBackdrop.add_constraint(new Clutter.BindConstraint({
                source: this._box,
                coordinate: Clutter.BindCoordinate.ALL,
            }));

            this._box.connectObject(
                'notify::translation-x', () => {
                    if (this._blurBackdrop && this._box) {
                        this._blurBackdrop.translation_x = this._box.translation_x;
                    }
                },
                'notify::translation-y', () => {
                    if (this._blurBackdrop && this._box) {
                        this._blurBackdrop.translation_y = this._box.translation_y;
                    }
                },
                'notify::scale-x', () => {
                    if (this._blurBackdrop && this._box) {
                        this._blurBackdrop.scale_x = this._box.scale_x;
                    }
                },
                'notify::scale-y', () => {
                    if (this._blurBackdrop && this._box) {
                        this._blurBackdrop.scale_y = this._box.scale_y;
                    }
                },
                'notify::opacity', () => {
                    if (this._blurController && this._box) {
                        this._blurController.setOpacityFactor(this._box.opacity / 255.0);
                    }
                },
                this
            );

            this._blurController = new ActorBlurController(
                this._blurBackdrop,
                () => {
                    let followRadius = this._settings.get_boolean('popup-follow-radius');
                    let rawRadius = followRadius ? this._settings.get_int('border-radius') : 24;
                    return (typeof rawRadius === 'number' && !isNaN(rawRadius)) ? rawRadius : 24;
                },
                () => this._settings.get_int('blur-sigma'),
                () => 'popup',
                () => this._settings.get_boolean('bms-follow-pipeline')
            );
            if (this._settings.get_boolean('enable-blur-popup')) {
                if (!checkBlurRequirements()) {
                    this._settings.set_boolean('enable-blur-popup', false);
                }
            }

            this._settings.connectObject(
                'changed::enable-blur-popup', () => {
                    let en = this._settings.get_boolean('enable-blur-popup');
                    if (en) {
                        if (!checkBlurRequirements()) {
                            this._settings.set_boolean('enable-blur-popup', false);
                            return;
                        }
                        if (this.visible) {
                            if (this._blurBackdrop) {
                                this._blurBackdrop.opacity = 255;
                                this._blurBackdrop.show();
                            }
                            if (this._blurController) {
                                this._blurController.setOpacityFactor(this._box ? this._box.opacity / 255.0 : 1.0);
                                this._blurController.enable();
                            }
                        }
                    } else {
                        if (this._blurBackdrop) this._blurBackdrop.hide();
                        if (this._blurController) this._blurController.disable();
                    }
                    if (this.visible && this._controller && this._controller._pill) {
                        let c = this._controller._pill._displayedColor;
                        this.updateStyle(c.r, c.g, c.b);
                    }
                },
                'changed::blur-blend-color', () => {
                    if (this.visible && this._controller && this._controller._pill) {
                        let c = this._controller._pill._displayedColor;
                        this.updateStyle(c.r, c.g, c.b);
                    }
                },
                'changed::blur-sigma', () => {
                    if (this._blurController) this._blurController.updateSigma(this._settings.get_int('blur-sigma'));
                },
                'changed::bms-follow-pipeline', () => {
                    if (this._blurController) this._blurController._refreshEffect();
                },
                'changed::popup-follow-radius', () => {
                    if (this._blurController) this._blurController.updateRadius();
                },
                'changed::border-radius', () => {
                    if (this._blurController) this._blurController.updateRadius();
                },
                'changed::popup-keep-dock-visible', () => {
                    if (this.visible && !this._isHiding) this._acquireAutohideInhibit();
                    else this._releaseAutohideInhibit();
                },
                'changed::target-container', () => {
                    if (this.visible && !this._isHiding) this._acquireAutohideInhibit();
                },
                this
            );

            this._mainPage = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true });
            this._box.add_child(this._mainPage);

            this._playerSelectorBox = new PixelSnappedBox({
                orientation: Clutter.Orientation.HORIZONTAL,
                x_align: Clutter.ActorAlign.CENTER,
                style: 'margin-bottom: 12px; spacing: 10px;'
            });
            // _playerSelectorBox placement is handled by _updatePlayerSelector() at the end of init

            // _centerContent holds the main popup content; _middleRow wraps it horizontally
            // so the selector can be placed to the left or right
            this._centerContent = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true });
            this._middleRow = new St.BoxLayout({ orientation: Clutter.Orientation.HORIZONTAL, x_expand: true });
            this._middleRow.add_child(this._centerContent);
            this._mainPage.add_child(this._middleRow);

            this._settings.connectObject('changed::popup-show-player-selector', () => {
                this._updatePlayerSelector();
                if (this.visible) this.animateResize();
            }, this);
            this._settings.connectObject('changed::popup-player-selector-position', () => {
                this._updatePlayerSelector();
                if (this.visible) this.animateResize();
            }, this);
            this._settings.connectObject('changed::popup-vinyl-shadow', () => {
                if (this.visible && this._player) {
                    let artUrl = this._lastArtUrl || this._currentArtUrl;
                    this.updateContent(this._lastTrackTitle, '', artUrl, this._lastStatus);
                }
            }, this);
            this._settings.connectObject('changed::popup-vinyl-square', () => {
                if (this.visible && this._player) {
                    let artUrl = this._lastArtUrl || this._currentArtUrl;
                    this.updateContent(this._lastTrackTitle, '', artUrl, this._lastStatus);
                    if (this._settings.get_boolean('popup-vinyl-square'))
                        this._stopVinyl();
                    else if (this._lastStatus === 'Playing')
                        this._startVinyl(true);
                }
            }, this);
            this._settings.connectObject('changed::popup-vinyl-rotate', () => {
                if (!this.visible) return;
                if (this._settings.get_boolean('popup-vinyl-rotate')) {
                    if (this._lastStatus === 'Playing') this._startVinyl(true);
                } else {
                    this._stopVinyl();
                }
            }, this);
            this._settings.connectObject('changed::popup-vinyl-speed', () => {
                if (this.visible && this._isSpinning) {
                    this._startVinyl(true);
                }
            }, this);
            this._settings.connectObject('changed::popup-show-vinyl', () => {
                if (this.visible && this._player) {
                    let artUrl = this._lastArtUrl || this._currentArtUrl;
                    this.updateContent(this._lastTrackTitle, '', artUrl, this._lastStatus);
                    this.animateResize();
                }
            }, this);
            this._settings.connectObject('changed::popup-show-visualizer', () => {
                if (this.visible) {
                    let visStyle = this._settings.get_int('visualizer-style');
                    let showVis = this._settings.get_boolean('popup-show-visualizer') && visStyle !== 0;
                    this._visBin.visible = showVis;
                    this._visualizer.visible = showVis;
                    this._visualizer.setMode(visStyle);
                    this._visualizer.setPlaying(this._lastStatus === 'Playing');
                    this.animateResize();
                }
            }, this);
            this._settings.connectObject('changed::popup-vertical-offset', () => {
                if (this.visible && !this._isHiding) this.animateResize();
            }, this);
            this._settings.connectObject('changed::popup-horizontal-offset', () => {
                if (this.visible && !this._isHiding) this.animateResize();
            }, this);
            this._settings.connectObject('changed::visualizer-style', () => {
                if (this.visible) {
                    let visStyle = this._settings.get_int('visualizer-style');
                    let showVis = this._settings.get_boolean('popup-show-visualizer') && visStyle !== 0;
                    this._visBin.visible = showVis;
                    this._visualizer.visible = showVis;
                    this._visualizer.setMode(visStyle);
                    this._visualizer.setPlaying(this._lastStatus === 'Playing');
                    this.animateResize();
                }
            }, this);

            let topRow = new PixelSnappedBox({
                style_class: 'expanded-top-row',
                orientation: Clutter.Orientation.HORIZONTAL,
                y_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
                clip_to_allocation: true,
            });

            this._vinyl = new St.Widget({
                name: 'popup-vinyl',
                style_class: 'vinyl-container',
                layout_manager: new Clutter.BinLayout(),
                width: 100,
                height: 100,
                offscreen_redirect: Clutter.OffscreenRedirect.ALWAYS
            });
            this._vinyl.set_pivot_point(0.5, 0.5);
            this._vinyl.connectObject('notify::mapped', () => {
                if (this._vinyl && this._vinyl.mapped && this.visible && this._lastStatus === 'Playing' && !this._isSpinning) {
                    this._startVinyl(true);
                }
            }, this);

            this._coverArtWidget = new CrossfadeArt({
                width: 100,
                height: 100,
                x_expand: true,
                y_expand: true,
                x_align: Clutter.ActorAlign.FILL,
                y_align: Clutter.ActorAlign.FILL
            });
            this._coverArtWidget.set_size(100, 100);
            this._vinyl.add_child(this._coverArtWidget);

            this._vinylBin = new St.Bin({
                child: this._vinyl,
                width: 100,
                height: 100,
                x_expand: false,
                y_expand: false,
                x_align: Clutter.ActorAlign.START,
                y_align: Clutter.ActorAlign.CENTER
            });
            this._vinylBin.set_pivot_point(0.5, 0.5);
            topRow.add_child(this._vinylBin);

            this._vinylBin.reactive = true;
            this._vinylBin.track_hover = true;
            this._vinyl.reactive = true;

            this._vinylBin.connectObject('enter-event', () => {
                this._vinylBin.ease({ scale_x: 0.96, scale_y: 0.96, duration: 150, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
                return Clutter.EVENT_PROPAGATE;
            }, this);
            this._vinylBin.connectObject('leave-event', () => {
                this._vinylBin.ease({ scale_x: 1.0, scale_y: 1.0, duration: 200, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
                return Clutter.EVENT_PROPAGATE;
            }, this);
            this._vinylBin.connectObject('button-release-event', (actor, event) => {
                if (event.get_button() !== 1) return Clutter.EVENT_PROPAGATE;
                if (this._currentSubPage) { this._popPage(); return Clutter.EVENT_STOP; }
                this._showLyricsPage();
                return Clutter.EVENT_STOP;
            }, this);
            this._vinylBin.connectObject('touch-event', (actor, event) => {
                if (event.type() === Clutter.EventType.TOUCH_END) {
                    if (this._currentSubPage) { this._popPage(); return Clutter.EVENT_STOP; }
                    this._showLyricsPage();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);

            this._infoBox = new PixelSnappedBox({
                style_class: 'track-info-box',
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
                clip_to_allocation: true,
                style: 'min-width: 0px; margin-left: 15px;'
            });
            this._infoBox.layout_manager.orientation = Clutter.Orientation.VERTICAL;

            this._titleLabel = new ScrollLabel('expanded-title', this._settings, true);
            this._titleLabel.setForceScroll(true);
            this._artistLabel = new ScrollLabel('expanded-artist', this._settings, true);
            this._artistLabel.setForceScroll(true);

            this._visualizer = new WaveformVisualizer(80, this._settings, true);

            this._visBin = new St.Bin({
                child: this._visualizer,
                x_expand: false,
                x_align: Clutter.ActorAlign.END,
                y_align: Clutter.ActorAlign.CENTER
            });

            this._infoBox.add_child(this._titleLabel);
            this._infoBox.add_child(this._artistLabel);

            // Spotify: which of your playlists this song is in (only when a Spotify button is enabled).
            this._inPlaylistsLabel = new St.Label({ text: '', visible: false, style: 'font-size: 8pt; margin-top: 2px;' });
            this._inPlaylistsLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            this._infoBox.add_child(this._inPlaylistsLabel);

            topRow.add_child(this._infoBox);
            topRow.add_child(this._visBin);

            this._centerContent.add_child(topRow);

            let progressBox = new PixelSnappedBox({ style_class: 'progress-container', orientation: Clutter.Orientation.HORIZONTAL, y_align: Clutter.ActorAlign.CENTER });

            this._currentTimeLabel = new St.Label({
                style_class: 'progress-time',
                text: '0:00',
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.START,
                style: 'text-align: left; margin-right: 0px;'
            });

            this._totalTimeLabel = new St.Label({
                style_class: 'progress-time',
                text: '0:00',
                y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.END,
                style: 'text-align: right;'
            });

            this._sliderBin = new St.Widget({
                name: 'popup-slider-bin',
                style_class: 'progress-slider-bg',
                x_expand: true,
                reactive: true,
                y_align: Clutter.ActorAlign.CENTER
            });
            this._sliderBin.set_style('margin: 0; padding: 0;');

            this._sliderFill = new St.Widget({
                name: 'popup-slider-fill',
                style_class: 'progress-slider-fill'
            });
            this._sliderFill.set_position(0, 0);
            this._sliderBin.add_child(this._sliderFill);

            this._sliderBin.connectObject('button-release-event', (actor, event) => {
                if (event.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                this._handleSeek(event);
                return Clutter.EVENT_STOP;
            }, this);

            this._sliderBin.connectObject('touch-event', (actor, event) => {
                if (event.type() === Clutter.EventType.TOUCH_END) {
                    this._handleSeek(event);
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);

            progressBox.add_child(this._currentTimeLabel);
            progressBox.add_child(this._sliderBin);
            progressBox.add_child(this._totalTimeLabel);
            this._centerContent.add_child(progressBox);

            let controlsRow = new PixelSnappedBox({ style_class: 'controls-row', orientation: Clutter.Orientation.HORIZONTAL, x_align: Clutter.ActorAlign.CENTER, reactive: true });

            this._shuffleIcon = new St.Icon({ icon_name: 'media-playlist-shuffle-symbolic', icon_size: 16 });
            this._shuffleBtn = new St.Button({ style_class: 'control-btn-secondary', child: this._shuffleIcon, reactive: true, can_focus: false });
            _addBtnPressAnim(this._shuffleBtn);
            this._shuffleBtn.connectObject('button-release-event', (a, e) => {
                if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                this._controller.toggleShuffle();
                return Clutter.EVENT_STOP;
            }, this);
            this._shuffleBtn.connectObject('touch-event', (actor, event) => {
                if (event.type() === Clutter.EventType.TOUCH_END) {
                    this._controller.toggleShuffle();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);

            this._prevBtn = new St.Button({ style_class: 'control-btn', child: new St.Icon({ icon_name: 'media-skip-backward-symbolic', icon_size: 24 }), reactive: true, can_focus: false });
            _addBtnPressAnim(this._prevBtn);
            this._prevBtn.connectObject('button-release-event', (a, e) => {
                if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                this._controller.previous();
                return Clutter.EVENT_STOP;
            }, this);
            this._prevBtn.connectObject('touch-event', (actor, event) => {
                if (event.type() === Clutter.EventType.TOUCH_END) {
                    this._controller.previous();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);

            this._playPauseIcon = new St.Icon({ icon_name: 'media-playback-start-symbolic', icon_size: 24 });
            this._playPauseBtn = new St.Button({ style_class: 'control-btn', child: this._playPauseIcon, reactive: true, can_focus: false });
            _addBtnPressAnim(this._playPauseBtn);
            this._playPauseBtn.connectObject('button-release-event', (a, e) => {
                if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                this._controller.togglePlayback();
                return Clutter.EVENT_STOP;
            }, this);
            this._playPauseBtn.connectObject('touch-event', (actor, event) => {
                if (event.type() === Clutter.EventType.TOUCH_END) {
                    this._controller.togglePlayback();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);

            this._nextBtn = new St.Button({ style_class: 'control-btn', child: new St.Icon({ icon_name: 'media-skip-forward-symbolic', icon_size: 24 }), reactive: true, can_focus: false });
            _addBtnPressAnim(this._nextBtn);
            this._nextBtn.connectObject('button-release-event', (a, e) => {
                if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                this._controller.next();
                return Clutter.EVENT_STOP;
            }, this);
            this._nextBtn.connectObject('touch-event', (actor, event) => {
                if (event.type() === Clutter.EventType.TOUCH_END) {
                    this._controller.next();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);

            this._repeatIcon = new St.Icon({ icon_name: 'media-playlist-repeat-symbolic', icon_size: 16 });
            this._repeatBtn = new St.Button({ style_class: 'control-btn-secondary', child: this._repeatIcon, reactive: true, can_focus: false });
            _addBtnPressAnim(this._repeatBtn);
            this._repeatBtn.connectObject('button-release-event', (a, e) => {
                if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                this._controller.toggleLoop();
                return Clutter.EVENT_STOP;
            }, this);
            this._repeatBtn.connectObject('touch-event', (actor, event) => {
                if (event.type() === Clutter.EventType.TOUCH_END) {
                    this._controller.toggleLoop();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);

            this._customBtn1 = new St.Button({
                style_class: 'control-btn-secondary',
                child: new St.Icon({ icon_name: 'view-more-symbolic', icon_size: 16 }),
                reactive: true,
                can_focus: false,
                visible: false
            });
            _addBtnPressAnim(this._customBtn1);
            this._customBtn2 = new St.Button({
                style_class: 'control-btn-secondary',
                child: new St.Icon({ icon_name: 'view-more-symbolic', icon_size: 16 }),
                reactive: true,
                can_focus: false,
                visible: false
            });
            _addBtnPressAnim(this._customBtn2);


            const _makeCustomBtnHandler = (getActionFn, isBtn1) => {
                return (actor, event) => {
                    if (event.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                    let action = getActionFn();
                    if (action === 'seek_step' && this._bothButtonsAreSeekStep()) {

                        this._controller.seekStep(!isBtn1);
                    } else {
                        this._openCustomAction(action, null);
                    }
                    return Clutter.EVENT_STOP;
                };
            };

            const _makeCustomBtnTouchHandler = (getActionFn, isBtn1) => {
                return (actor, event) => {
                    if (event.type() === Clutter.EventType.TOUCH_END) {
                        let action = getActionFn();
                        if (action === 'seek_step' && this._bothButtonsAreSeekStep()) {
                            this._controller.seekStep(!isBtn1);
                        } else {
                            this._openCustomAction(action, null);
                        }
                        return Clutter.EVENT_STOP;
                    }
                    return Clutter.EVENT_PROPAGATE;
                };
            };

            this._customBtn1.connectObject('button-release-event',
                _makeCustomBtnHandler(() => this._settings.get_string('custom-button-1'), true), this);
            this._customBtn1.connectObject('touch-event',
                _makeCustomBtnTouchHandler(() => this._settings.get_string('custom-button-1'), true), this);

            this._customBtn2.connectObject('button-release-event',
                _makeCustomBtnHandler(() => this._settings.get_string('custom-button-2'), false), this);
            this._customBtn2.connectObject('touch-event',
                _makeCustomBtnTouchHandler(() => this._settings.get_string('custom-button-2'), false), this);

            controlsRow.add_child(this._shuffleBtn);
            controlsRow.add_child(this._customBtn1);
            controlsRow.add_child(this._prevBtn);
            controlsRow.add_child(this._playPauseBtn);
            controlsRow.add_child(this._nextBtn);
            controlsRow.add_child(this._customBtn2);
            controlsRow.add_child(this._repeatBtn);

            this._settings.connectObject('changed::popup-show-album-title', () => {
                if (this.visible && this._player) {
                    let m = this._player.Metadata;
                    let title = m ? smartUnpack(m['xesam:title']) : null;
                    let artist = m ? smartUnpack(m['xesam:artist']) : null;
                    if (Array.isArray(artist)) artist = artist.join(', ');
                    let artUrl = this._currentArtUrl;
                    this.updateContent(title, artist, artUrl, this._lastStatus);
                }
            }, this);
            this._settings.connectObject('changed::enable-custom-buttons', () => { this._updateCustomButtons(); this._updateInPlaylists(true); }, this);
            this._settings.connectObject('changed::custom-button-1', () => { this._updateCustomButtons(); this._updateInPlaylists(true); }, this);
            this._settings.connectObject('changed::custom-button-2', () => { this._updateCustomButtons(); this._updateInPlaylists(true); }, this);
            this._settings.connectObject('changed::show-in-playlists', () => this._updateInPlaylists(true), this);
            this._settings.connectObject('changed::light-mode', () => {
                let c = (this._pill && this._pill._displayedColor) ? this._pill._displayedColor : null;
                this.updateStyle(c ? c.r : undefined, c ? c.g : undefined, c ? c.b : undefined);
                this._updatePlayerSelector();
            }, this);

            this._centerContent.add_child(controlsRow);

            // Now place the player selector in its initial position
            this._updatePlayerSelector();

            this._firstHintBox = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                x_expand: true,
                reactive: true,
                track_hover: true,
                style: 'spacing: 8px; margin-top: 12px; padding: 8px 10px; border-radius: 10px; background-color: rgba(255,255,255,0.08);',
                y_align: Clutter.ActorAlign.CENTER
            });
            this._firstHintLabelBtn = new St.Button({
                child: new St.Label({
                    text: _('First time? Check settings for custom buttons, scroll actions & more'),
                    style: 'font-size: 9pt; color: rgba(255,255,255,0.85);'
                }),
                x_expand: true,
                reactive: true,
                can_focus: false,
                style_class: 'hint-label-btn',
                style: 'border: none; background-color: transparent; padding: 0; min-width: 0;',
                y_align: Clutter.ActorAlign.CENTER
            });
            this._firstHintSettingsBtn = new St.Button({
                child: new St.Icon({ icon_name: 'preferences-system-symbolic', icon_size: 18 }),
                style_class: 'control-btn-secondary',
                reactive: true,
                can_focus: false,
                y_align: Clutter.ActorAlign.CENTER
            });
            this._firstHintCloseBtn = new St.Button({
                child: new St.Icon({ icon_name: 'window-close-symbolic', icon_size: 16 }),
                style_class: 'control-btn-secondary',
                reactive: true,
                can_focus: false,
                y_align: Clutter.ActorAlign.CENTER
            });
            _addBtnPressAnim(this._firstHintSettingsBtn);
            _addBtnPressAnim(this._firstHintCloseBtn);
            const _dismissHint = (openSettings) => {
                this._settings.set_boolean('has-seen-first-hint', true);
                this._firstHintBox.hide();
                if (openSettings) {
                    this.hide();
                    if (this._hintSettingsTimeoutId)
                        GLib.Source.remove(this._hintSettingsTimeoutId);
                    this._hintSettingsTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
                        this._hintSettingsTimeoutId = null;
                        this._controller.openSettings();
                        return GLib.SOURCE_REMOVE;
                    });
                }
            };
            this._firstHintBox.add_child(this._firstHintLabelBtn);
            this._firstHintBox.add_child(this._firstHintSettingsBtn);
            this._firstHintBox.add_child(this._firstHintCloseBtn);
            this._firstHintLabelBtn.connectObject('clicked', () => _dismissHint(false), this);
            this._firstHintLabelBtn.connectObject('button-release-event', (a, e) => {
                if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                _dismissHint(false);
                return Clutter.EVENT_STOP;
            }, this);
            this._firstHintLabelBtn.connectObject('touch-event', (a, e) => {
                if (e.type() === Clutter.EventType.TOUCH_END) { _dismissHint(false); return Clutter.EVENT_STOP; }
                return Clutter.EVENT_PROPAGATE;
            }, this);
            this._firstHintSettingsBtn.connectObject('clicked', () => _dismissHint(true), this);
            this._firstHintSettingsBtn.connectObject('button-release-event', (a, e) => {
                if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                _dismissHint(true);
                return Clutter.EVENT_STOP;
            }, this);
            this._firstHintSettingsBtn.connectObject('touch-event', (a, e) => {
                if (e.type() === Clutter.EventType.TOUCH_END) { _dismissHint(true); return Clutter.EVENT_STOP; }
                return Clutter.EVENT_PROPAGATE;
            }, this);
            this._firstHintCloseBtn.connectObject('clicked', () => _dismissHint(false), this);
            this._firstHintCloseBtn.connectObject('button-release-event', (a, e) => {
                if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                _dismissHint(false);
                return Clutter.EVENT_STOP;
            }, this);
            this._firstHintCloseBtn.connectObject('touch-event', (a, e) => {
                if (e.type() === Clutter.EventType.TOUCH_END) { _dismissHint(false); return Clutter.EVENT_STOP; }
                return Clutter.EVENT_PROPAGATE;
            }, this);
            this._centerContent.add_child(this._firstHintBox);

            this._box.connectObject('enter-event', () => {
                if (this._leaveHideTimeoutId) {
                    GLib.Source.remove(this._leaveHideTimeoutId);
                    this._leaveHideTimeoutId = null;
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);

            this._box.connectObject('leave-event', () => {
                if (this._settings.get_boolean('popup-hide-on-leave')) {
                    if (this._leaveHideTimeoutId) GLib.Source.remove(this._leaveHideTimeoutId);
                    this._leaveHideTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
                        this._leaveHideTimeoutId = null;
                        this.hide();
                        return GLib.SOURCE_REMOVE;
                    });
                }
                return Clutter.EVENT_PROPAGATE;
            }, this);

            this._historyCancellable = null;
            this._historyThumbTimerId = 0;
            this._historyThumbIdleId = 0;
            this._subpageSources = new Set();
            this.connect('destroy', () => this._cleanup());
        }

        vfunc_allocate(box) {
            this.set_allocation(box);
            let boxW = box.get_width();
            let boxH = box.get_height();
            if (typeof boxW !== 'number' || isNaN(boxW) || boxW <= 0) boxW = 1;
            if (typeof boxH !== 'number' || isNaN(boxH) || boxH <= 0) boxH = 1;

            if (this._backgroundBtn && this._backgroundBtn.visible) {
                let bgBox = new Clutter.ActorBox();
                bgBox.init_rect(0, 0, Math.max(1, Math.round(boxW)), Math.max(1, Math.round(boxH)));
                this._backgroundBtn.allocate(bgBox);
            }
            if (this._box && this._box.visible) {
                let bx = Math.round(this._box.x);
                let by = Math.round(this._box.y);
                if (typeof bx !== 'number' || isNaN(bx)) bx = 0;
                if (typeof by !== 'number' || isNaN(by)) by = 0;

                let [, natW] = this._box.get_preferred_width(-1);
                let prefW = (typeof natW === 'number' && !isNaN(natW) && natW > 0) ? natW : 320;

                let curBoxW = this._box.width;
                let bw = Math.max(1, Math.round((typeof curBoxW === 'number' && curBoxW > 0) ? curBoxW : prefW));
                if (typeof bw !== 'number' || isNaN(bw) || bw <= 0) bw = 320;

                let bh;
                let curBoxH = this._box.height;
                if (this._box.get_transition('height') || (this._currentSubPage && curBoxH > 0) ||
                    (curBoxH > 0 && (this._isOpening || this._isHiding || this._box.get_transition('scale-x')))) {
                    bh = Math.max(1, Math.round(curBoxH));
                } else {
                    let [, h] = this._box.get_preferred_height(bw);
                    let natH = (typeof h === 'number' && !isNaN(h) && h > 0) ? h : 260;
                    bh = Math.max(1, Math.round(natH));
                }
                if (typeof bh !== 'number' || isNaN(bh) || bh <= 0) bh = 260;

                let boxActorBox = new Clutter.ActorBox();
                boxActorBox.init_rect(bx, by, bw, bh);
                this._box.allocate(boxActorBox);

                if (this._blurBackdrop && this._blurBackdrop.visible) {
                    let blurBox = new Clutter.ActorBox();
                    blurBox.init_rect(bx, by, bw, bh);
                    this._blurBackdrop.allocate(blurBox);
                }
            }
        }

        _updatePlayerSelector() {
            // Remove the selector box from wherever it currently lives
            let selectorParent = this._playerSelectorBox.get_parent();
            if (selectorParent) selectorParent.remove_child(this._playerSelectorBox);

            // Rebuild button contents
            this._playerSelectorBox.destroy_all_children();

            if (!this._settings.get_boolean('popup-show-player-selector')) {
                this._playerSelectorBox.hide();
                return;
            }
            this._playerSelectorBox.show();

            // Position: 0=Top, 1=Bottom, 2=Left, 3=Right
            let pos = this._settings.get_int('popup-player-selector-position');
            let isVertical = (pos === 2 || pos === 3);

            this._playerSelectorBox.orientation = isVertical ? Clutter.Orientation.VERTICAL : Clutter.Orientation.HORIZONTAL;
            if (isVertical) {
                this._playerSelectorBox.y_align = Clutter.ActorAlign.CENTER;
                this._playerSelectorBox.x_align = Clutter.ActorAlign.CENTER;
                let margin = pos === 2 ? 'margin-right: 12px;' : 'margin-left: 12px;';
                this._playerSelectorBox.set_style(`${margin} spacing: 10px;`);
            } else {
                this._playerSelectorBox.x_align = Clutter.ActorAlign.CENTER;
                let margin = pos === 1 ? 'margin-top: 12px;' : 'margin-bottom: 12px;';
                this._playerSelectorBox.set_style(`${margin} spacing: 10px;`);
            }

            // Insert into the correct slot
            switch (pos) {
                case 1: // Bottom — after _middleRow in _mainPage
                    this._mainPage.add_child(this._playerSelectorBox);
                    break;
                case 2: // Left — before _centerContent in _middleRow
                    this._middleRow.insert_child_at_index(this._playerSelectorBox, 0);
                    break;
                case 3: // Right — after _centerContent in _middleRow
                    this._middleRow.add_child(this._playerSelectorBox);
                    break;
                default: // Top (0) — before _middleRow in _mainPage
                    this._mainPage.insert_child_at_index(this._playerSelectorBox, 0);
                    break;
            }

            let currentSelected = this._settings.get_string('selected-player-bus');
            let { tc, isLight } = this._getPageColors();
            let selBg = isLight ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.2)';
            let hovBg = isLight ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.15)';
            let normBg = isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.05)';
            let iconStyle = `color: ${tc};`;

            if (!this._settings.get_boolean('hide-auto-smart-selection')) {
                let autoIcon = new St.Icon({ icon_name: 'emblem-system-symbolic', icon_size: 20, style: iconStyle });
                let autoBtn = new St.Button({
                    child: autoIcon,
                    reactive: true,
                    can_focus: false,
                    track_hover: true,
                    style_class: 'player-selector-btn',
                    style: `border-radius: 12px; padding: 8px; background-color: ${currentSelected === '' ? selBg : normBg}; transition-duration: 150ms;`
                });

                const selectAuto = () => {
                    this._settings.set_string('selected-player-bus', '');
                    this._controller._updateUI();
                    this._updatePlayerSelector();
                };

                autoBtn.connectObject('button-release-event', (a, e) => {
                    if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                    selectAuto();
                    return Clutter.EVENT_STOP;
                }, this);
                autoBtn.connectObject('touch-event', (actor, event) => {
                    let type = event.type();
                    if (type === Clutter.EventType.TOUCH_BEGIN) return Clutter.EVENT_PROPAGATE;
                    if (type === Clutter.EventType.TOUCH_END) { selectAuto(); return Clutter.EVENT_STOP; }
                    return Clutter.EVENT_PROPAGATE;
                }, this);
                autoBtn.connect('notify::hover', () => {
                    if (this._settings.get_string('selected-player-bus') === '') return;
                    autoBtn.set_style(`border-radius: 12px; padding: 8px; background-color: ${autoBtn.hover ? hovBg : normBg}; transition-duration: 150ms;`);
                });
                this._playerSelectorBox.add_child(autoBtn);
            }

            for (let [busName, proxy] of this._controller._proxies) {
                let isSelected = (currentSelected === busName);

                let icon = new St.Icon({
                    gicon: proxy._gicon || getPlayerIcon(proxy, busName),
                    fallback_icon_name: 'audio-x-generic-symbolic',
                    icon_size: 20,
                    style: iconStyle
                });

                let btn = new St.Button({
                    child: icon,
                    reactive: true,
                    can_focus: false,
                    track_hover: true,
                    style_class: 'player-selector-btn',
                    style: `border-radius: 12px; padding: 8px; background-color: ${isSelected ? selBg : normBg}; transition-duration: 150ms;`
                });

                const selectPlayer = (bus) => {
                    this._settings.set_string('selected-player-bus', bus);
                    this._controller._updateUI();
                    this._updatePlayerSelector();
                };

                btn.connectObject('button-release-event', (a, e) => {
                    if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                    selectPlayer(busName);
                    return Clutter.EVENT_STOP;
                }, this);
                btn.connectObject('touch-event', (actor, event) => {
                    let type = event.type();
                    if (type === Clutter.EventType.TOUCH_BEGIN) return Clutter.EVENT_PROPAGATE;
                    if (type === Clutter.EventType.TOUCH_END) { selectPlayer(busName); return Clutter.EVENT_STOP; }
                    return Clutter.EVENT_PROPAGATE;
                }, this);
                btn.connect('notify::hover', () => {
                    if (this._settings.get_string('selected-player-bus') === busName) return;
                    btn.set_style(`border-radius: 12px; padding: 8px; background-color: ${btn.hover ? hovBg : normBg}; transition-duration: 150ms;`);
                });

                this._playerSelectorBox.add_child(btn);
            }
        }

        _syncBlurBackdropGeometry(targetX, targetY, targetW, targetH, force = false) {
            if (!this._blurBackdrop || !this._box) return;
            if (!force && (
                this._box.get_transition('width') ||
                this._box.get_transition('height') ||
                this._box.get_transition('x') ||
                this._box.get_transition('y') ||
                this._blurBackdrop.get_transition('width') ||
                this._blurBackdrop.get_transition('height') ||
                this._blurBackdrop.get_transition('x') ||
                this._blurBackdrop.get_transition('y')
            )) {
                return;
            }
            let bx = (typeof targetX === 'number') ? Math.round(targetX) : Math.round(this._box.x);
            let by = (typeof targetY === 'number') ? Math.round(targetY) : Math.round(this._box.y);
            let bw = (typeof targetW === 'number') ? Math.round(targetW) : Math.round(this._box.width);
            let bh = (typeof targetH === 'number') ? Math.round(targetH) : Math.round(this._box.height);
            if (bw > 0 && bh > 0) {
                if (this._blurBackdrop.x !== bx || this._blurBackdrop.y !== by) {
                    this._blurBackdrop.set_position(bx, by);
                }
                if (this._blurBackdrop.width !== bw || this._blurBackdrop.height !== bh) {
                    this._blurBackdrop.set_size(bw, bh);
                }
            }
        }

        setPosition(x, y, w, h) {
            let sx = Math.round(x);
            let sy = Math.round(y);
            if (this._box) this._box.set_position(sx, sy);
            if (this._blurBackdrop) this._blurBackdrop.set_position(sx, sy);
            if (typeof w === 'number' && typeof h === 'number' && w > 0 && h > 0) {
                let sw = Math.round(w);
                let sh = Math.round(h);
                if (this._box) {
                    this._box.set_width(sw);
                    this._box.set_height(-1);
                }
                if (this._blurBackdrop) this._blurBackdrop.set_size(sw, sh);
            }
        }

        setPlayer(player) {
            if (this._player !== player) {
                this._player = player;
            }
        }

        updateStyle(r, g, b, alpha) {
            if (!this._box) return;

            let useShadow = this._settings.get_boolean('popup-enable-shadow');
            let followTrans = this._settings.get_boolean('popup-follow-transparency');
            let followRadius = this._settings.get_boolean('popup-follow-radius');
            let isBlurActive = this._settings.get_boolean('enable-blur-popup');
            let blurBlend = this._settings.get_boolean('blur-blend-color');
            let isLightMode = this._settings.get_boolean('light-mode');
            let defChan = isLightMode ? 242 : 40;

            let rawRadius = followRadius ? this._settings.get_int('border-radius') : 24;
            let radius = (typeof rawRadius === 'number' && !isNaN(rawRadius)) ? rawRadius : 24;

            let finalAlpha = 0.95;
            let enableTrans = this._settings.get_boolean('enable-transparency');

            if (isBlurActive) {
                if (blurBlend) {
                    finalAlpha = isLightMode ? 0.58 : 0.45;
                } else {
                    finalAlpha = isLightMode ? 0.65 : 0.50;
                }
            } else if (followTrans) {
                if (enableTrans) {
                    finalAlpha = this._settings.get_int('transparency-strength') / 100.0;
                } else {
                    finalAlpha = 1.0;
                }
            }

            let safeR = (typeof r === 'number' && !isNaN(r)) ? Math.floor(r) : defChan;
            let safeG = (typeof g === 'number' && !isNaN(g)) ? Math.floor(g) : defChan;
            let safeB = (typeof b === 'number' && !isNaN(b)) ? Math.floor(b) : (isLightMode ? 245 : 40);

            let parseChan = (v, def) => { let n = parseInt(v); return isNaN(n) ? def : n; };

            if (!isBlurActive || blurBlend) {
                if (this._settings.get_boolean('use-custom-colors') && this._settings.get_boolean('popup-follow-custom-bg')) {
                    let customBg = this._settings.get_string('custom-bg-color').split(',');
                    safeR = parseChan(customBg[0], 40);
                    safeG = parseChan(customBg[1], 40);
                    safeB = parseChan(customBg[2], 40);
                }
            } else {
                safeR = isLightMode ? 242 : 25;
                safeG = isLightMode ? 242 : 25;
                safeB = isLightMode ? 245 : 25;
            }

            let bgStyle = `background-color: rgba(${safeR}, ${safeG}, ${safeB}, ${finalAlpha});`;

            let shadowStyle = 'box-shadow: none;';

            let brightness = (safeR * 299 + safeG * 587 + safeB * 114) / 1000;
            let isLightBg = brightness > 160;
            let borderRgb = (isLightBg && !isBlurActive) ? '0,0,0' : '255,255,255';
            let borderOp = isBlurActive ? (isLightBg ? 0.45 : 0.22) : (isLightBg ? 0.12 : Math.min(0.1, finalAlpha * 0.2));
            let borderStyle = `border-width: 1px; border-style: solid; border-color: rgba(${borderRgb},${borderOp});`;

            let minWLimit = this._computeMinControlsWidth();
            let css = `${bgStyle} ${borderStyle} border-radius: ${radius}px; padding: 20px; ${shadowStyle} min-width: ${minWLimit}px; max-width: 600px;`;

            if (this._lastPopupCss !== css) {
                this._lastPopupCss = css;
                this._box.set_style(css);
            }

            if (this._blurBackdrop) {
                if (isBlurActive) {
                    this._blurBackdrop.set_style(`border-radius: ${radius}px; background-color: transparent;`);
                    if (this.visible && !this._isOpening) {
                        this._blurBackdrop.opacity = 255;
                        this._blurBackdrop.show();
                        if (this._blurController) {
                            this._blurController.enable();
                            this._blurController.updateRadius(radius);
                            this._blurController.updateSigma();
                        }
                        this._syncBlurBackdropGeometry();
                    } else if (this._blurController) {
                        this._blurController.updateRadius(radius);
                    }
                } else {
                    this._blurBackdrop.hide();
                    if (this._blurController) this._blurController.disable();
                }
            }

            if (this._visualizer) {
                if (this._settings.get_boolean('use-custom-colors')) {
                    let customVis = this._settings.get_string('custom-vis-color').split(',');
                    let vr = parseChan(customVis[0], 255);
                    let vg = parseChan(customVis[1], 255);
                    let vb = parseChan(customVis[2], 255);
                    this._visualizer.setColor({ r: vr, g: vg, b: vb, exact: true });
                } else {
                    let rawR = (typeof r === 'number' && !isNaN(r)) ? Math.floor(r) : null;
                    let rawG = (typeof g === 'number' && !isNaN(g)) ? Math.floor(g) : null;
                    let rawB = (typeof b === 'number' && !isNaN(b)) ? Math.floor(b) : null;

                    if (rawR !== null && rawG !== null && rawB !== null) {
                        let br = (rawR * 299 + rawG * 587 + rawB * 114) / 1000;
                        if (isLightBg) {
                            if (br > 130) {
                                rawR = Math.max(25, Math.floor(rawR * 0.45));
                                rawG = Math.max(25, Math.floor(rawG * 0.45));
                                rawB = Math.max(25, Math.floor(rawB * 0.45));
                            }
                        } else if (br < 160) {
                            let boost = 160 - br;
                            rawR = Math.min(255, rawR + boost);
                            rawG = Math.min(255, rawG + boost);
                            rawB = Math.min(255, rawB + boost);
                        }
                        this._visualizer.setColor({ r: rawR, g: rawG, b: rawB, exact: true });
                    } else {
                        let defVis = isLightBg ? 45 : 255;
                        this._visualizer.setColor({ r: defVis, g: defVis, b: defVis, exact: true });
                    }
                }
            }

            let fgR = 255, fgG = 255, fgB = 255;

            if (this._settings.get_boolean('use-custom-colors') && this._settings.get_boolean('popup-follow-custom-text')) {
                let customTextStr = this._settings.get_string('custom-text-color').split(',');
                fgR = parseChan(customTextStr[0], 255);
                fgG = parseChan(customTextStr[1], 255);
                fgB = parseChan(customTextStr[2], 255);
            } else if (isLightBg) {
                fgR = 28; fgG = 28; fgB = 30;
            }

            let textColor = `rgb(${fgR}, ${fgG}, ${fgB})`;
            let textAlpha = `rgba(${fgR}, ${fgG}, ${fgB}, 0.7)`;
            let iconCss = `color: ${textColor};`;

            if (this._titleLabel) this._titleLabel.setLabelStyle(`color: ${textColor};`);
            if (this._artistLabel) this._artistLabel.setLabelStyle(`color: ${textAlpha};`);
            if (this._inPlaylistsLabel) this._inPlaylistsLabel.set_style(`color: ${textAlpha}; font-size: 8pt; margin-top: 2px;`);
            if (this._currentTimeLabel) this._currentTimeLabel.set_style(`color: ${textColor}; font-weight: bold;`);
            if (this._totalTimeLabel) this._totalTimeLabel.set_style(`color: ${textAlpha}; font-weight: bold;`);

            if (this._prevBtn) this._prevBtn.set_style(iconCss);
            if (this._playPauseBtn) this._playPauseBtn.set_style(iconCss);
            if (this._nextBtn) this._nextBtn.set_style(iconCss);
            if (this._shuffleBtn) this._shuffleBtn.set_style(iconCss);
            if (this._repeatBtn) this._repeatBtn.set_style(iconCss);
            if (this._customBtn1) this._customBtn1.set_style(iconCss);
            if (this._customBtn2) this._customBtn2.set_style(iconCss);

            if (this._sliderFill) this._sliderFill.set_style(`background-color: ${textColor};`);
            if (this._sliderBin) this._sliderBin.set_style(`background-color: rgba(${fgR}, ${fgG}, ${fgB}, 0.2);`);

            if (this._firstHintBox) {
                let hintBg = isLightBg ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)';
                this._firstHintBox.set_style(`spacing: 8px; margin-top: 12px; padding: 8px 10px; border-radius: 10px; background-color: ${hintBg};`);
                if (this._firstHintLabelBtn && this._firstHintLabelBtn.get_child()) {
                    this._firstHintLabelBtn.get_child().set_style(`font-size: 9pt; color: rgba(${fgR}, ${fgG}, ${fgB}, 0.85);`);
                }
                if (this._firstHintSettingsBtn) this._firstHintSettingsBtn.set_style(iconCss);
                if (this._firstHintCloseBtn) this._firstHintCloseBtn.set_style(iconCss);
            }

            if (this._lastPopupLightBg !== isLightBg) {
                this._lastPopupLightBg = isLightBg;
                this._updatePlayerSelector();
            }

        }

        updateContent(title, artist, artUrl, status) {
            let isPaused = status !== 'Playing';
            if (this._titleLabel) this._titleLabel.setPlayerPaused(isPaused);
            if (this._artistLabel) this._artistLabel.setPlayerPaused(isPaused);

            let displayArtist = artist || _('Unknown Artist');
            if (this._settings.get_boolean('popup-show-album-title') && this._player) {
                let m = this._player.Metadata;
                let album = m ? smartUnpack(m['xesam:album']) : null;
                if (album) displayArtist = `${displayArtist}  •  ${album}`;
            }

            let titleChanged = (this._lastTrackTitle !== title);
            let artistChanged = (this._lastDisplayArtist !== displayArtist);
            let textChanged = titleChanged || artistChanged;
            let artChanged = (this._lastArtUrl !== artUrl);
            let isFirst = !this._lastTrackTitle;
            let trackChanged = textChanged || isFirst;

            this._lastArtUrl = artUrl;
            this._lastTrackTitle = title;
            this._lastDisplayArtist = displayArtist;
            if (trackChanged && this._player) {
                this._seekLockTime = 0;
                this._player._lastPosition = 0;
                this._player._lastPositionTime = Date.now();

                // Reset stale detection and seeker state for new track
                this._lastTickPosition = undefined;
                this._lastTickTime = undefined;
                this._lastPositionSync = 0;
                this._lastTickLength = 0;

                // Force slider to start and recalculate time label widths
                if (this._sliderFill) this._sliderFill.width = 6;
                if (this._currentTimeLabel) {
                    this._currentTimeLabel.text = '0:00';
                    this._currentTimeLabel.set_width(-1);
                }
                if (this._totalTimeLabel) {
                    this._totalTimeLabel.text = '0:00';
                    this._totalTimeLabel.set_width(-1);
                }
                if (this._lyricsWidget && this._currentSubPage) {
                    this._loadLyricsForCurrentTrack(this._currentSubPage, this._lyricsWidget);
                }
            }

            if (status === 'Playing') {
                this._playPauseIcon.icon_name = 'media-playback-pause-symbolic';
                if (this._visualizer) this._visualizer.setPlaying(true);
                if (this._lastStatus !== 'Playing' || trackChanged) {
                    this._startVinyl();
                }
            } else {
                this._playPauseIcon.icon_name = 'media-playback-start-symbolic';
                if (this._visualizer) this._visualizer.setPlaying(false);
                if (this._lastStatus === 'Playing') {
                    this._stopVinyl();
                }
            }
            this._lastStatus = status;

            let caps = this._controller.getPlayerCapabilities();
            this._lastCaps = caps;

            if (this._prevBtn) {
                this._prevBtn.reactive = caps.canGoPrevious;
                this._prevBtn.opacity = caps.canGoPrevious ? 255 : 80;
            }
            if (this._nextBtn) {
                this._nextBtn.reactive = caps.canGoNext;
                this._nextBtn.opacity = caps.canGoNext ? 255 : 80;
            }

            if (this._player) {
                let shuffle = this._player.Shuffle;
                let loop = this._player.LoopStatus;

                if (this._shuffleBtn) {
                    if (!caps.canShuffle) {
                        this._shuffleBtn.reactive = false;
                        this._shuffleIcon.opacity = 40;
                    } else {
                        this._shuffleBtn.reactive = true;
                        this._shuffleIcon.opacity = shuffle ? 255 : 100;
                    }
                }

                if (this._repeatBtn) {
                    if (!caps.canLoop) {
                        this._repeatBtn.reactive = false;
                        this._repeatIcon.icon_name = 'media-playlist-repeat-symbolic';
                        this._repeatIcon.opacity = 40;
                    } else {
                        this._repeatBtn.reactive = true;
                        if (loop === 'Track') {
                            this._repeatIcon.icon_name = 'media-playlist-repeat-song-symbolic';
                            this._repeatIcon.opacity = 255;
                        } else if (loop === 'Playlist') {
                            this._repeatIcon.icon_name = 'media-playlist-repeat-symbolic';
                            this._repeatIcon.opacity = 255;
                        } else {
                            this._repeatIcon.icon_name = 'media-playlist-repeat-symbolic';
                            this._repeatIcon.opacity = 100;
                        }
                    }
                }
            }
            let showShufLoop = this._settings.get_boolean('show-shuffle-loop');
            if (this._shuffleBtn) this._shuffleBtn.visible = showShufLoop;
            if (this._repeatBtn) this._repeatBtn.visible = showShufLoop;

            this._updateCustomButtons();
            this._updatePlayerSelector();

            let isLiveTrackChange = textChanged && this.visible && !this._isOpening && !isFirst;

            let currentTitle = this._titleLabel ? this._titleLabel._text : '';
            let currentArtist = this._artistLabel ? this._artistLabel._text : '';
            let hasRealTextChange = (currentTitle !== (title || _('Unknown Title'))) ||
                                    (currentArtist !== displayArtist);

            if (this._titleLabel && currentTitle !== (title || _('Unknown Title'))) {
                this._titleLabel.setText(title || _('Unknown Title'), false);
            }
            if (this._artistLabel && currentArtist !== displayArtist) {
                this._artistLabel.setText(displayArtist, false);
            }
            this._setCoverArt(artUrl);
            this._updateInPlaylists();

            if (this.visible && !this._isOpening && (isLiveTrackChange || hasRealTextChange)) {
                this.animateResize(false);
            }
        }


        static _ACTION_META = {
            'none': { icon: 'view-more-symbolic' },
            'volume': { icon: 'audio-volume-high-symbolic' },
            'seek_step': { icon: 'media-seek-forward-symbolic' },
            'output_switch': { icon: 'audio-card-symbolic' },
            'sleep_timer': { icon: 'alarm-symbolic' },
            'playback_speed': { icon: 'power-profile-performance-symbolic' },
            'history': { icon: 'document-open-recent-symbolic' },
            'add_to_playlist': { icon: 'list-add-symbolic' },
            'play_playlist': { icon: 'view-list-bullet-symbolic' },
        };


        _bothButtonsAreSeekStep() {
            return this._settings.get_boolean('enable-custom-buttons') &&
                this._settings.get_string('custom-button-1') === 'seek_step' &&
                this._settings.get_string('custom-button-2') === 'seek_step';
        }

        _getPageColors() {
            let isLightMode = this._settings.get_boolean('light-mode');
            let isBlurActive = this._settings.get_boolean('enable-blur-popup');
            let blurBlend = this._settings.get_boolean('blur-blend-color');
            let defChan = isLightMode ? 242 : 30;
            let col = (this._controller._pill && this._controller._pill._displayedColor)
                ? this._controller._pill._displayedColor
                : { r: defChan, g: defChan, b: isLightMode ? 245 : 30 };

            let r = col.r, g = col.g, b = col.b;
            if (!isBlurActive || blurBlend) {
                if (this._settings.get_boolean('use-custom-colors') && this._settings.get_boolean('popup-follow-custom-bg')) {
                    let customBg = this._settings.get_string('custom-bg-color').split(',');
                    r = parseChannel(customBg[0], 40);
                    g = parseChannel(customBg[1], 40);
                    b = parseChannel(customBg[2], 40);
                }
            } else {
                r = isLightMode ? 242 : 25;
                g = isLightMode ? 242 : 25;
                b = isLightMode ? 245 : 25;
            }

            let br = (r * 299 + g * 587 + b * 114) / 1000;
            let isLight = br > 160;
            if (this._settings.get_boolean('use-custom-colors') && this._settings.get_boolean('popup-follow-custom-text')) {
                let customTextStr = this._settings.get_string('custom-text-color').split(',');
                let tr = parseChannel(customTextStr[0], 255);
                let tg = parseChannel(customTextStr[1], 255);
                let tb = parseChannel(customTextStr[2], 255);
                return {
                    tc: `rgb(${tr},${tg},${tb})`,
                    ta: `rgba(${tr},${tg},${tb},0.6)`,
                    isLight,
                    fgR: tr, fgG: tg, fgB: tb,
                };
            }
            return {
                tc: isLight ? 'rgb(28,28,30)' : 'rgb(255,255,255)',
                ta: isLight ? 'rgba(28,28,30,0.6)' : 'rgba(255,255,255,0.6)',
                isLight,
                fgR: isLight ? 28 : 255,
                fgG: isLight ? 28 : 255,
                fgB: isLight ? 30 : 255,
            };
        }

        _clearSubpageAsync() {
            if (this._historyCancellable) {
                this._historyCancellable.cancel();
                this._historyCancellable = null;
            }
            if (this._historyThumbTimerId) {
                GLib.Source.remove(this._historyThumbTimerId);
                this._historyThumbTimerId = 0;
            }
            if (this._historyThumbIdleId) {
                GLib.Source.remove(this._historyThumbIdleId);
                this._historyThumbIdleId = 0;
            }
            if (this._subpageSources) {
                for (const id of this._subpageSources) {
                    GLib.Source.remove(id);
                }
                this._subpageSources.clear();
            }
        }

        _pushPage(title, iconName, buildFn) {
            if (this._currentSubPage) {
                this._currentSubPage.destroy();
                this._currentSubPage = null;
            }

            this._savedBoxHeight = this._box.height;
            this._box.set_height(this._savedBoxHeight);
            if (this._blurBackdrop) {
                this._blurBackdrop.set_height(this._savedBoxHeight);
            }

            if (this._mainPage) this._mainPage.hide();

            let { tc, ta, isLight } = this._getPageColors();

            let pageStyle = 'padding: 2px 4px 4px 4px; margin: 0; background-color: transparent; border: none; box-shadow: none;';

            let page = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL, x_expand: true, y_expand: true,
                clip_to_allocation: false,
                style: pageStyle
            });
            this._currentSubPage = page;
            page.opacity = 255;
            page.translation_x = 16;

            let headerWrapper = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL, x_expand: true, y_expand: false,
                y_align: Clutter.ActorAlign.START,
                style: 'spacing: 4px; margin-bottom: 6px; min-height: 0;'
            });
            let header = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL, x_expand: true, y_expand: false,
                y_align: Clutter.ActorAlign.CENTER,
                style: 'min-height: 0;'
            });

            let backBtn = new St.Button({
                reactive: true, can_focus: false,
                style_class: 'subpage-back-btn',
                child: new St.Icon({ icon_name: 'go-previous-symbolic', icon_size: 14, style: `color: ${tc};` }),
                y_align: Clutter.ActorAlign.CENTER
            });
            _addBtnPressAnim(backBtn);
            const _doBack = () => this._popPage();
            backBtn.connectObject('button-press-event', () => Clutter.EVENT_STOP, page);
            backBtn.connectObject('button-release-event', () => { _doBack(); return Clutter.EVENT_STOP; }, page);
            backBtn.connectObject('touch-event', (a, e) => {
                if (e.type() === Clutter.EventType.TOUCH_END) { _doBack(); return Clutter.EVENT_STOP; }
                return Clutter.EVENT_PROPAGATE;
            }, page);
            header.add_child(backBtn);

            let titleGroup = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
                style: 'spacing: 5px;'
            });
            if (iconName) titleGroup.add_child(new St.Icon({ icon_name: iconName, icon_size: SUBPAGE_HEADER_ICON_SIZE, style: `color:${tc};` }));
            titleGroup.add_child(new St.Label({
                text: title, y_align: Clutter.ActorAlign.CENTER,
                style: `font-weight: bold; font-size: 11pt; color: ${tc};`
            }));
            let titleBin = new St.Bin({
                x_expand: true, y_align: Clutter.ActorAlign.CENTER,
                x_align: Clutter.ActorAlign.CENTER,
                child: titleGroup
            });
            header.add_child(titleBin);

            let mirrorSpacer = new St.Widget({
                name: 'subpage-mirror-spacer',
                reactive: false,
                y_align: Clutter.ActorAlign.CENTER,
                width: SUBPAGE_BACK_BTN_WIDTH
            });
            header.add_child(mirrorSpacer);

            headerWrapper.add_child(header);
            headerWrapper.add_child(new St.Widget({
                name: 'subpage-header-line',
                x_expand: true,
                height: 1,
                style: `background-color: ${isLight ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.13)'};`
            }));
            page.add_child(headerWrapper);

            let contentScroll = new St.ScrollView({
                x_expand: true, y_expand: true,
                reactive: true,
                hscrollbar_policy: St.PolicyType.NEVER,
                vscrollbar_policy: St.PolicyType.AUTOMATIC,
                overlay_scrollbars: true,
                style: 'background-color: transparent; border: none; box-shadow: none;'
            });
            let contentBox = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true, style: 'spacing: 10px;' });
            contentScroll.set_child(contentBox);
            page.add_child(contentScroll);

            buildFn(contentBox, tc, ta, page);
            page.connect('destroy', () => {
                if (this._subpageActionTimeoutId) {
                    GLib.Source.remove(this._subpageActionTimeoutId);
                    this._subpageActionTimeoutId = null;
                }
            });
            this._box.add_child(page);

            page.ease({
                translation_x: 0,
                duration: 160,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD
            });
        }

        _popPage() {
            if (!this._currentSubPage) return;
            let p = this._currentSubPage;
            this._currentSubPage = null;
            p.ease({
                translation_x: 16,
                duration: 120,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                onStopped: () => {
                    if (!this._box || !this._settings || !this.get_parent()) return;
                    if (this._lyricsWidget) {
                        this._lyricsWidget.destroy();
                        this._lyricsWidget = null;
                    }
                    if (p.get_parent()) p.get_parent().remove_child(p);
                    p.destroy();
                    if (this._mainPage) this._mainPage.show();
                    this._box.set_height(-1);
                    if (this._sliderFill) this._sliderFill.set_width(-1);
                    let [, natH] = this._box.get_preferred_height(this._box.width > 0 ? this._box.width : -1);
                    let targetH = natH > 0 ? natH : (this._savedBoxHeight > 0 ? this._savedBoxHeight : this._box.height);
                    if (this._blurBackdrop) {
                        this._blurBackdrop.remove_all_transitions();
                        if (this._settings.get_boolean('enable-blur-popup')) {
                            this._blurBackdrop.show();
                            this._blurBackdrop.opacity = 255;
                            if (this._blurController) this._blurController.enable();
                        }
                    }
                    this.animateResize();
                }
            });
        }

        _showLyricsPage() {
            if (this._currentSubPage) return;

            this._savedBoxHeight = this._box.height;
            this._box.set_height(this._savedBoxHeight);
            if (this._blurBackdrop) {
                this._blurBackdrop.set_height(this._savedBoxHeight);
            }
            if (this._mainPage) this._mainPage.hide();

            let { tc, isLight, fgR, fgG, fgB } = this._getPageColors();
            let iconClr = tc;

            let followRadius = this._settings.get_boolean('popup-follow-radius');
            let rawRadius = followRadius ? this._settings.get_int('border-radius') : 24;
            let dynRadius = (typeof rawRadius === 'number' && !isNaN(rawRadius)) ? rawRadius : 24;

            let pageStyle = 'background-color: transparent; border: none; box-shadow: none;';

            let page = new St.Widget({
                name: 'subpage-wrapper',
                layout_manager: new Clutter.BinLayout(),
                x_expand: true,
                y_expand: true,
                clip_to_allocation: false,
                style: pageStyle
            });
            this._currentSubPage = page;
            page.opacity = 255;
            page.translation_x = 16;

            const seekCb = (timeMs) => {
                if (!this._player) return;
                let m = this._player.Metadata;
                if (!m) return;
                let trackId = '/org/mpris/MediaPlayer2/TrackList/NoTrack';
                let tid = smartUnpack(m['mpris:trackid']);
                if (tid) trackId = tid;
                let positionMicro = Math.round(timeMs * 1000);
                this._player._lastPosition = positionMicro;
                this._player._lastPositionTime = Date.now();
                if (this._controller && this._controller._connection) {
                    this._controller._connection.call(
                        this._player._busName,
                        '/org/mpris/MediaPlayer2',
                        'org.mpris.MediaPlayer2.Player',
                        'SetPosition',
                        new GLib.Variant('(ox)', [trackId, positionMicro]),
                        null, Gio.DBusCallFlags.NONE, -1, null,
                        (conn, res) => {
                            try {
                                conn.call_finish(res);
                            } catch (e) {
                                console.debug(`[Dynamic Music Pill] SetPosition error: ${e.message}`);
                            }
                        }
                    );
                }
            };

            let lyricsWidget = new LyricsWidget(seekCb);
            lyricsWidget.showLoading();

            lyricsWidget.x_expand = true;
            lyricsWidget.y_expand = true;

            lyricsWidget.setTextColor(fgR, fgG, fgB);
            page.add_child(lyricsWidget);

            let backIcon = new St.Icon({ icon_name: 'go-previous-symbolic', icon_size: 16, style: `color: ${iconClr};` });
            backIcon.set_x_align(Clutter.ActorAlign.CENTER);
            backIcon.set_y_align(Clutter.ActorAlign.CENTER);

            let backBtn = new St.Button({
                reactive: true,
                can_focus: false,
                child: backIcon,
                style_class: 'subpage-back-btn'
            });

            let backBtnWrapper = new St.Bin({
                x_expand: true,
                y_expand: true,
                x_align: Clutter.ActorAlign.START,
                y_align: Clutter.ActorAlign.START,
                child: backBtn
            });

            _addBtnPressAnim(backBtn);
            backBtn.connectObject('button-press-event', () => Clutter.EVENT_STOP, page);

            const _doBack = () => {
                this._popPage();
            };

            backBtn.connectObject('button-release-event', () => { _doBack(); return Clutter.EVENT_STOP; }, page);
            backBtn.connectObject('touch-event', (a, e) => {
                if (e.type() === Clutter.EventType.TOUCH_END) { _doBack(); return Clutter.EVENT_STOP; }
                return Clutter.EVENT_PROPAGATE;
            }, page);

            page.add_child(backBtnWrapper);

            this._lyricsWidget = lyricsWidget;
            this._box.add_child(page);

            page.ease({
                translation_x: 0,
                duration: 160,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD
            });

            this._loadLyricsForCurrentTrack(page, lyricsWidget);

            this._lyricsTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
                if (page !== this._currentSubPage || !page.get_parent()) {
                    this._lyricsTimerId = null;
                    return GLib.SOURCE_REMOVE;
                }
                if (this._lyricsWidget)
                    this._lyricsWidget.updatePosition(this._getCurrentPositionMs());
                return GLib.SOURCE_CONTINUE;
            });

            page.connect('destroy', () => {
                if (this._lyricsTimerId) {
                    GLib.Source.remove(this._lyricsTimerId);
                    this._lyricsTimerId = null;
                }
                this._lyricsWidget = null;
            });
        }

        _loadLyricsForCurrentTrack(page, lyricsWidget) {
            if (!lyricsWidget || !lyricsWidget.get_parent()) return;
            lyricsWidget.showLoading();

            if (!this._lyricsClient) {
                this._lyricsClient = (this._controller && this._controller._lyricsClient)
                    ? this._controller._lyricsClient
                    : new LyricsClient();
            }

            if (!this._player) {
                lyricsWidget.showEmpty();
                return;
            }

            let m = this._player.Metadata;
            if (!m) {
                lyricsWidget.showEmpty();
                return;
            }

            let metaObj = m instanceof GLib.Variant ? m.deep_unpack() : m;
            let fetchTitle = smartUnpack(metaObj['xesam:title']) || '';
            let fetchArtist = smartUnpack(metaObj['xesam:artist']) || '';
            if (Array.isArray(fetchArtist)) fetchArtist = fetchArtist.join(', ');
            fetchArtist = fetchArtist ? fetchArtist.trim() : '';
            let fetchAlbum = smartUnpack(metaObj['xesam:album']) || '';
            let lengthMicro = smartUnpack(metaObj['mpris:length']) || 0;
            let durationSec = lengthMicro > 0 ? Math.round(lengthMicro / 1_000_000) : 0;
            let trackUrl = smartUnpack(metaObj['xesam:url']) || '';
            let rawAsText = smartUnpack(metaObj['xesam:asText']);
            if (Array.isArray(rawAsText)) rawAsText = rawAsText.filter(x => typeof x === 'string').join('\n');
            let mprisLyrics = (typeof rawAsText === 'string' && rawAsText.trim().length > 0) ? rawAsText.trim() : null;

            let trackKey = `${fetchTitle}||${fetchArtist}`;
            if (this._controller &&
                this._controller._fetchedTrackKey === trackKey &&
                Array.isArray(this._controller._fetchedLyricsData) &&
                this._controller._fetchedLyricsData.length > 0) {
                lyricsWidget.setLyrics(
                    this._controller._fetchedLyricsData, this._controller._fetchedLyricsProvider, this._controller._fetchedLyricsSynced);
                lyricsWidget.updatePosition(this._getCurrentPositionMs());
                return;
            }

            this._lyricsClient.getLyrics(
                fetchTitle, fetchArtist, fetchAlbum, durationSec, this._settings, mprisLyrics, trackUrl
            ).then(result => {
                if (page !== this._currentSubPage || !page.get_parent()) return;
                if (!lyricsWidget || !lyricsWidget.get_parent()) return;
                let lines = Array.isArray(result) ? result : (result ? result.lines : null);
                let provider = (result && result.provider) ? result.provider : null;
                let isSynced = Array.isArray(result) ? true : (result ? result.isSynced !== false : false);
                if (lines && lines.length > 0) {
                    if (this._controller && this._controller._fetchedTrackKey === trackKey && !this._controller._fetchedLyricsData) {
                        this._controller._fetchedLyricsData = lines;
                        this._controller._fetchedLyricsProvider = provider || 'LRCLib';
                        this._controller._fetchedLyricsSynced = isSynced;
                        if (isSynced) {
                            this._controller._startLyricsTimer();
                            this._controller._onLyricsTick();
                        }
                    }
                    lyricsWidget.setLyrics(lines, provider, isSynced);
                    lyricsWidget.updatePosition(this._getCurrentPositionMs());
                } else {
                    lyricsWidget.showEmpty();
                }
            }).catch(() => {
                if (page === this._currentSubPage && page.get_parent() && lyricsWidget && lyricsWidget.get_parent())
                    lyricsWidget.showError();
            });
        }

        _getCurrentPositionMs() {
            if (!this._player) return 0;
            let now = Date.now();
            let cachedPos = this._player._lastPosition || 0;
            let lastUpdate = this._player._lastPositionTime || now;
            let posUs = cachedPos;
            if (this._player.PlaybackStatus === 'Playing')
                posUs += (now - lastUpdate) * 1000;
            return posUs / 1000;
        }

        _applyCustomButton(btn, enabled, action, isBtn1) {
            if (!btn) return;
            if (!enabled || !action || action === 'none') { btn.visible = false; return; }
            btn.visible = true;
            let meta = ExpandedPlayer._ACTION_META[action] || ExpandedPlayer._ACTION_META['none'];
            let icon = btn.get_child();
            if (action === 'seek_step') {
                if (this._bothButtonsAreSeekStep()) {
                    if (icon) icon.icon_name = isBtn1 ? 'media-skip-backward-symbolic' : 'media-skip-forward-symbolic';
                } else {
                    if (icon) icon.icon_name = 'media-seek-forward-symbolic';
                }
            } else {
                if (icon) icon.icon_name = meta.icon;
            }
            if (action === 'sleep_timer' && this._controller._sleepTimerActive)
                if (icon) icon.icon_name = 'alarm-symbolic';

            let caps = this._lastCaps;
            if (caps) {
                let supported = true;
                if (action === 'seek_step') supported = caps.canSeek;
                else if (action === 'playback_speed') supported = caps.canChangeRate;
                if (icon) icon.opacity = supported ? 255 : 80;
            }
        }

        _updateCustomButtons() {
            let enabled = this._settings.get_boolean('enable-custom-buttons');
            let action1 = this._settings.get_string('custom-button-1');
            let action2 = this._settings.get_string('custom-button-2');
            this._applyCustomButton(this._customBtn1, enabled, action1, true);
            this._applyCustomButton(this._customBtn2, enabled, action2, false);
        }
        _openCustomAction(action, _sourceBtn) {
            if (this._currentSubPage) { this._popPage(); return; }
            switch (action) {
                case 'volume': this._showVolumePopup(); break;
                case 'seek_step': this._showSeekStepPopup(); break;
                case 'output_switch': this._showOutputPopup(); break;
                case 'sleep_timer': this._showSleepTimerPopup(); break;
                case 'playback_speed': this._showSpeedPopup(); break;
                case 'history': this._showHistoryPopup(); break;
                case 'add_to_playlist': this._showPlaylistPage(); break;
                case 'play_playlist': this._showPlayPlaylistPage(); break;
            }
        }
        // True when the user put a Spotify playlist button in one of the custom-button slots.
        _spotifyButtonsEnabled() {
            if (!this._settings.get_boolean('enable-custom-buttons')) return false;
            return ['custom-button-1', 'custom-button-2'].some(k =>
                ['add_to_playlist', 'play_playlist'].includes(this._settings.get_string(k)));
        }

        // Show "In: Playlist A · Playlist B" under the artist. force=true re-checks the same song.
        _updateInPlaylists(force = false) {
            const pm = this._controller?._playlistMenu;
            const label = this._inPlaylistsLabel;
            if (!pm || !label) return;
            if (!this._settings.get_boolean('show-in-playlists') || !this._spotifyButtonsEnabled()) {
                this._inPlaylistsKey = null;
                if (label.visible) {
                    label.visible = false;
                    if (this.visible && !this._isOpening) this.animateResize(false);
                }
                return;
            }
            const track = pm.currentTrack();
            const key = track?.uri || '';
            if (!force && key === this._inPlaylistsKey) return;
            this._inPlaylistsKey = key;
            if (!key) { label.visible = false; return; }
            pm.playlistsContaining(track).then(names => {
                if (this._inPlaylistsKey !== key || !this._inPlaylistsLabel) return;
                const wasVisible = label.visible;
                label.text = names.length ? `${_('In')}: ${names.join(' · ')}` : '';
                label.visible = names.length > 0;
                if (label.visible !== wasVisible && this.visible && !this._isOpening) this.animateResize(false);
            }).catch(() => {
                if (this._inPlaylistsKey === key && this._inPlaylistsLabel) label.visible = false;
            });
        }

        // Shared row for the playlist pages: icon, label (+ optional sublabel), state icon on the right.
        _makeListRow(contentBox, page, tc, ta, label, icon, onClick, sublabel = null, insertAt = -1) {
            const inner = new St.BoxLayout({ style: 'spacing: 10px;', x_expand: true });
            inner.add_child(new St.Icon({ icon_name: icon, icon_size: 16, style: `color:${tc};`, y_align: Clutter.ActorAlign.CENTER }));
            const lb = new St.Label({ text: label, x_expand: true, y_align: Clutter.ActorAlign.CENTER, style: `color:${tc};font-weight:600;font-size:9.5pt;` });
            lb.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            if (sublabel) {
                const col = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true, y_align: Clutter.ActorAlign.CENTER });
                col.add_child(lb);
                const sl = new St.Label({ text: sublabel, style: `color:${ta};font-size:8pt;` });
                sl.clutter_text.ellipsize = Pango.EllipsizeMode.END;
                col.add_child(sl);
                inner.add_child(col);
            } else {
                inner.add_child(lb);
            }
            const stateIcon = new St.Icon({ icon_name: 'list-add-symbolic', icon_size: 14, style: `color:${ta};`, opacity: 150, y_align: Clutter.ActorAlign.CENTER });
            inner.add_child(stateIcon);
            const btn = new St.Button({
                child: inner, x_expand: true, reactive: true, can_focus: false,
                style_class: 'subpage-action-btn',
                style: 'background-color: rgba(128,128,128,0.12); border-radius:10px; padding:8px 10px;',
            });
            _addBtnPressAnim(btn);
            const fire = () => onClick(stateIcon, btn);
            btn.connectObject('button-press-event', () => Clutter.EVENT_STOP, page);
            btn.connectObject('button-release-event', (a, e) => {
                if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                fire();
                return Clutter.EVENT_STOP;
            }, page);
            btn.connectObject('touch-event', (a, e) => {
                if (e.type() === Clutter.EventType.TOUCH_END) { fire(); return Clutter.EVENT_STOP; }
                return Clutter.EVENT_PROPAGATE;
            }, page);
            btn._stateIcon = stateIcon;
            btn._label = lb;
            if (insertAt >= 0) contentBox.insert_child_at_index(btn, insertAt);
            else contentBox.add_child(btn);
            return btn;
        }

        // Spotify: pick a playlist to play.
        _showPlayPlaylistPage() {
            const pm = this._controller._playlistMenu;
            if (!pm) return;
            this._pushPage(_('Play a Playlist'), 'view-list-bullet-symbolic', (contentBox, tc, ta, page) => {
                contentBox.set_style('spacing: 4px;');
                const makeRow = (...args) => this._makeListRow(contentBox, page, tc, ta, ...args);
                const status = new St.Label({ text: '', style: `color:${ta};font-size:8.5pt;`, x_align: Clutter.ActorAlign.CENTER });
                status.clutter_text.ellipsize = Pango.EllipsizeMode.END;
                contentBox.add_child(status);

                if (pm.state !== 'ok') {
                    makeRow(pm.state === 'no_client' ? _('Set up Spotify…') : _('Connect Spotify…'), 'system-users-symbolic', () => {
                        pm.startLogin();
                        status.text = _('Finish logging in in your browser, then open this again');
                    });
                    return;
                }

                const play = (p) => (stateIcon, btn) => {
                    if (btn._busy) return;
                    btn._busy = true;
                    stateIcon.icon_name = 'content-loading-symbolic';
                    pm.playPlaylist(p).then(() => {
                        if (this._currentSubPage !== page) return;
                        stateIcon.icon_name = 'media-playback-start-symbolic';
                        stateIcon.opacity = 255;
                        status.text = `${_('Playing')} ${p.name}`;
                        if (this._subpageActionTimeoutId) GLib.Source.remove(this._subpageActionTimeoutId);
                        this._subpageActionTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 600, () => {
                            this._subpageActionTimeoutId = null;
                            if (this._currentSubPage === page) this._popPage();
                            return GLib.SOURCE_REMOVE;
                        });
                    }).catch(e => {
                        if (this._currentSubPage !== page) return;
                        btn._busy = false;
                        stateIcon.icon_name = 'dialog-warning-symbolic';
                        status.text = e.message;
                    });
                };

                const loading = new St.Label({ text: _('Loading playlists…'), style: `color:${ta};font-size:9pt;padding:6px;` });
                contentBox.add_child(loading);
                pm.getAllPlaylists().then(playlists => {
                    if (this._currentSubPage !== page) return;
                    loading.destroy();
                    if (playlists.length === 0)
                        contentBox.add_child(new St.Label({ text: _('No playlists yet'), style: `color:${ta};padding:6px;` }));
                    for (const p of playlists) {
                        const count = p.items?.total ?? p.tracks?.total;
                        const sub = count !== undefined ? `${count} ${count === 1 ? _('song') : _('songs')}` : null;
                        const row = makeRow(p.name || _('Untitled'), 'view-list-symbolic', play(p), sub);
                        row._stateIcon.icon_name = 'media-playback-start-symbolic';
                    }
                }).catch(e => {
                    if (this._currentSubPage !== page) return;
                    loading.text = e.message === 'NOT_LOGGED_IN' ? _('Login expired — reopen to reconnect') : e.message;
                    if (e.message === 'NOT_LOGGED_IN') pm.startLogin();
                });
            });
        }

        // Spotify: inline "Add to playlist" page backed by src/spotifyPlaylists.js
        _showPlaylistPage() {
            const pm = this._controller._playlistMenu;
            if (!pm) return;
            this._pushPage(_('Add to Playlist'), 'list-add-symbolic', (contentBox, tc, ta, page) => {
                contentBox.set_style('spacing: 4px;');
                const track = pm.currentTrack();

                const status = new St.Label({
                    text: track ? `${track.title}${track.artist ? ` — ${track.artist}` : ''}` : _('Nothing playing'),
                    style: `color:${ta};font-size:8.5pt;margin-bottom:4px;`,
                    x_align: Clutter.ActorAlign.CENTER,
                });
                status.clutter_text.ellipsize = Pango.EllipsizeMode.END;
                contentBox.add_child(status);
                if (!track) return;

                const makeRow = (...args) => this._makeListRow(contentBox, page, tc, ta, ...args);

                if (pm.state !== 'ok') {
                    makeRow(pm.state === 'no_client' ? _('Set up Spotify…') : _('Connect Spotify…'), 'system-users-symbolic', () => {
                        pm.startLogin();
                        status.text = _('Finish logging in in your browser, then open this again');
                    });
                    return;
                }

                const addTo = (target) => (stateIcon, btn) => {
                    if (btn._busy) return;
                    btn._busy = true;
                    stateIcon.icon_name = 'content-loading-symbolic';
                    pm.addTrack(target, track).then(msg => {
                        if (this._currentSubPage !== page) return;
                        stateIcon.icon_name = 'object-select-symbolic';
                        stateIcon.opacity = 255;
                        status.text = msg;
                        this._updateInPlaylists(true);
                        if (this._subpageActionTimeoutId) GLib.Source.remove(this._subpageActionTimeoutId);
                        this._subpageActionTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 800, () => {
                            this._subpageActionTimeoutId = null;
                            if (this._currentSubPage === page) this._popPage();
                            return GLib.SOURCE_REMOVE;
                        });
                    }).catch(e => {
                        if (this._currentSubPage !== page) return;
                        btn._busy = false;
                        stateIcon.icon_name = 'dialog-warning-symbolic';
                        status.text = e.message;
                    });
                };

                const likedRow = makeRow(_('Liked Songs'), 'emblem-favorite-symbolic', addTo('liked'));
                const loading = new St.Label({ text: _('Loading playlists…'), style: `color:${ta};font-size:9pt;padding:6px;` });
                contentBox.add_child(loading);
                pm.getPlaylists().then(playlists => {
                    if (this._currentSubPage !== page) return;
                    loading.destroy();
                    if (playlists.length === 0)
                        contentBox.add_child(new St.Label({ text: _('No playlists you can edit'), style: `color:${ta};padding:6px;` }));
                    const rows = new Map();
                    for (const p of playlists)
                        rows.set(p.id, makeRow(p.name || _('Untitled'), 'view-list-symbolic', addTo(p)));

                    const finding = new St.Label({ text: _('Finding the best playlist…'), style: `color:${ta};font-size:8pt;padding:2px 6px;` });
                    contentBox.insert_child_above(finding, likedRow);
                    return pm.suggest(track, playlists).then(({ suggestions, alreadyIn, liked }) => {
                        if (this._currentSubPage !== page) return;
                        finding.destroy();
                        if (liked) {
                            likedRow._busy = true;
                            likedRow.opacity = 140;
                            likedRow._stateIcon.icon_name = 'object-select-symbolic';
                            likedRow._label.text += `  ·  ${_('already liked')}`;
                        }
                        for (const id of alreadyIn) {
                            const row = rows.get(id);
                            if (!row) continue;
                            row._busy = true;
                            row.opacity = 140;
                            row._stateIcon.icon_name = 'object-select-symbolic';
                            row._label.text += `  ·  ${_('already added')}`;
                        }
                        // Suggested rows go right under Liked Songs, best first.
                        let at = contentBox.get_children().indexOf(likedRow) + 1;
                        for (const sg of suggestions)
                            makeRow(sg.playlist.name, 'starred-symbolic', addTo(sg.playlist), `${_('Suggested')} · ${sg.reason}`, at++);
                    }).catch(e => {
                        if (finding.get_parent()) finding.text = '';
                        console.debug(`[Dynamic Music Pill] suggestions failed: ${e.message}`);
                    });
                }).catch(e => {
                    if (this._currentSubPage !== page) return;
                    loading.text = e.message === 'NOT_LOGGED_IN' ? _('Login expired — reopen to reconnect') : e.message;
                    if (e.message === 'NOT_LOGGED_IN') pm.startLogin();
                });
            });
        }

        _showVolumePopup() {
            this._pushPage(_('Volume'), 'audio-volume-high-symbolic', (contentBox, tc, ta, subpage) => {
                let mixer = getMixerControl();
                let maxVol = mixer ? mixer.get_vol_max_norm() : 65536;

                let streamsToShow = [];
                if (mixer) {
                    let masterStream = mixer.get_default_sink();
                    if (masterStream) {
                        streamsToShow.push({ stream: masterStream, title: _('System Volume'), isMaster: true });
                    }
                }

                let addedStreamIds = new Set();
                if (streamsToShow.length > 0) addedStreamIds.add(streamsToShow[0].stream.id || streamsToShow[0].stream);

                let proxies = Array.from(this._controller._proxies.values());
                for (let p of proxies) {
                    let { stream } = this._controller._getAppStream(p);
                    if (stream && !addedStreamIds.has(stream.id || stream)) {
                        addedStreamIds.add(stream.id || stream);
                        let name = p._identity || _('Player');
                        streamsToShow.push({ stream, title: name, isMaster: false });
                    }
                }

                if (streamsToShow.length === 0) {
                    contentBox.add_child(new St.Label({ text: _('No audio stream available'), style: `color:${ta};` }));
                    return;
                }

                let allSliders = [];

                for (let item of streamsToShow) {
                    let { stream, title, isMaster } = item;
                    let wrapper = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, style: 'margin-bottom: 12px;' });
                    
                    let titleBox = new St.BoxLayout({ orientation: Clutter.Orientation.HORIZONTAL, style: 'margin-bottom: 6px;', x_align: Clutter.ActorAlign.START });
                    titleBox.add_child(new St.Icon({
                        icon_name: isMaster ? 'audio-speakers-symbolic' : 'audio-x-generic-symbolic',
                        icon_size: 14,
                        style: `color:${ta};margin-right:6px;`,
                        y_align: Clutter.ActorAlign.CENTER,
                    }));
                    titleBox.add_child(new St.Label({ text: title, style: `color:${ta};font-size:9pt;font-weight:bold;`, y_align: Clutter.ActorAlign.CENTER }));
                    wrapper.add_child(titleBox);

                    let frac0 = stream.is_muted ? 0 : Math.min(1, stream.volume / maxVol);
                    let sliderRow = new St.BoxLayout({ orientation: Clutter.Orientation.HORIZONTAL, style: 'spacing: 10px;', x_expand: true });
                    let sliderBg = new St.Widget({
                        name: 'subpage-slider-bg',
                        style: `background-color:rgba(128,128,128,0.25);border-radius:5px;`,
                        x_expand: true,
                        y_align: Clutter.ActorAlign.CENTER,
                        reactive: true,
                        height: 10
                    });
                    let sliderFill = new St.Widget({
                        name: 'subpage-slider-fill',
                        style: `background-color:${tc};border-radius:5px;`,
                        height: 10,
                        reactive: false
                    });
                    sliderFill.set_position(0, 0);
                    sliderBg.add_child(sliderFill);
                    let volLabel = new St.Label({ text: `${Math.round(frac0 * 100)}%`, style: `color:${tc};min-width:38px;text-align:right;`, y_align: Clutter.ActorAlign.CENTER });

                    const upd = (f) => {
                        f = Math.max(0, Math.min(1, f));
                        if (!sliderBg.has_allocation()) {
                            volLabel.text = `${Math.round(f * 100)}%`;
                            return;
                        }
                        let w = sliderBg.get_width();
                        if (w > 0) sliderFill.width = Math.round(w * f);
                        volLabel.text = `${Math.round(f * 100)}%`;
                    };
                    const applyVol = (f) => {
                        f = Math.max(0, Math.min(1, f));
                        stream.volume = Math.round(f * maxVol);
                        stream.push_volume();
                        if (stream.is_muted && f > 0) stream.change_is_muted(false);
                    };

                    let _lastApplyTime = 0;
                    const applyVolThrottled = (f) => {
                        sliderBg._dragFrac = f;
                        let now = Date.now();
                        if (now - _lastApplyTime < 30) return;
                        _lastApplyTime = now;
                        applyVol(f);
                    };

                    const drag = (ev) => {
                        let [ex, ey] = ev.get_coords();
                        let [ok, relX, relY] = sliderBg.transform_stage_point(ex, ey);
                        if (ok) {
                            let sw = sliderBg.get_width();
                            if (sw <= 0) return;
                            let f = Math.max(0, Math.min(1, relX / sw));
                            upd(f);
                            applyVolThrottled(f);
                        }
                    };

                    const syncFromStream = () => {
                        if (!sliderBg.get_parent()) return;
                        if (sliderBg._drag) return;
                        let f = stream.is_muted ? 0 : Math.min(1, stream.volume / maxVol);
                        upd(f);
                    };

                    stream.connectObject('notify::volume', syncFromStream, subpage);
                    stream.connectObject('notify::is-muted', syncFromStream, subpage);
                    sliderBg.connectObject('notify::allocation', syncFromStream, subpage);

                    sliderBg.connectObject('button-press-event', (a, e) => {
                        if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                        sliderBg._drag = true;
                        sliderBg._dragFrac = stream.is_muted ? 0 : Math.min(1, stream.volume / maxVol);
                        drag(e);
                        return Clutter.EVENT_STOP;
                    }, subpage);
                    sliderBg.connectObject('button-release-event', (a, e) => {
                        if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                        sliderBg._drag = false;
                        applyVol(sliderBg._dragFrac || 0);
                        return Clutter.EVENT_STOP;
                    }, subpage);
                    sliderBg.connectObject('motion-event', (a, e) => {
                        if (sliderBg._drag) drag(e);
                        return Clutter.EVENT_STOP;
                    }, subpage);
                    sliderBg.connectObject('touch-event', (a, e) => {
                        let t = e.type();
                        if (t === Clutter.EventType.TOUCH_BEGIN || t === Clutter.EventType.TOUCH_UPDATE) {
                            drag(e);
                            return Clutter.EVENT_STOP;
                        }
                        if (t === Clutter.EventType.TOUCH_END) {
                            applyVol(sliderBg._dragFrac || 0);
                            return Clutter.EVENT_STOP;
                        }
                        return Clutter.EVENT_PROPAGATE;
                    }, subpage);

                    sliderRow.add_child(sliderBg);
                    sliderRow.add_child(volLabel);
                    wrapper.add_child(sliderRow);

                    allSliders.push({ sliderBg, drag, applyVol });
                    contentBox.add_child(wrapper);
                }

                global.stage.connectObject('captured-event', (stage, ev) => {
                    let t = ev.type();
                    if (t === Clutter.EventType.MOTION) {
                        for (let s of allSliders) if (s.sliderBg._drag) s.drag(ev);
                    } else if (t === Clutter.EventType.BUTTON_RELEASE) {
                        for (let s of allSliders) {
                            if (s.sliderBg._drag) { s.sliderBg._drag = false; s.applyVol(s.sliderBg._dragFrac || 0); }
                        }
                    }
                    return Clutter.EVENT_PROPAGATE;
                }, subpage);

                let muteAllBtn = new St.Button({
                    label: _('Toggle Mute All'),
                    reactive: true, can_focus: false, x_expand: true,
                    style_class: 'subpage-action-btn',
                    style: `padding:9px 12px;margin-top:4px;color:${tc};`
                });
                _addBtnPressAnim(muteAllBtn);
                const doMuteAll = () => {
                    let anyUnmuted = streamsToShow.some(item => !item.stream.is_muted);
                    for (let item of streamsToShow) {
                        item.stream.change_is_muted(anyUnmuted);
                    }
                };
                muteAllBtn.connectObject('button-press-event', () => Clutter.EVENT_STOP, subpage);
                muteAllBtn.connectObject('button-release-event', (a, e) => { if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE; doMuteAll(); return Clutter.EVENT_STOP; }, subpage);
                muteAllBtn.connectObject('touch-event', (a, e) => {
                    if (e.type() === Clutter.EventType.TOUCH_END) { doMuteAll(); return Clutter.EVENT_STOP; }
                    return Clutter.EVENT_PROPAGATE;
                }, subpage);
                contentBox.add_child(muteAllBtn);

            });
        }

        _showSeekStepPopup() {
            this._pushPage(_('Seek'), 'media-seek-forward-symbolic', (contentBox, tc, ta, subpage) => {
                let { isLight } = this._getPageColors();
                let btnBg = isLight ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.1)';
                let caps = this._controller.getPlayerCapabilities();
                if (!caps.canSeek) {
                    contentBox.add_child(new St.Label({
                        text: _('This player does not support seeking'),
                        style: `color:${ta};font-size:9pt;margin-bottom:4px;`,
                        x_align: Clutter.ActorAlign.CENTER
                    }));
                }
                let row = new St.BoxLayout({ orientation: Clutter.Orientation.HORIZONTAL, style: 'spacing: 12px;', x_align: Clutter.ActorAlign.CENTER, x_expand: true });
                const mkBtn = (icon, fwd) => {
                    let btn = new St.Button({
                        child: new St.Icon({ icon_name: icon, icon_size: 28, style: `color:${tc};opacity:${caps.canSeek ? 1 : 0.35};` }),
                        reactive: caps.canSeek, can_focus: false, x_expand: true,
                        style_class: 'subpage-action-btn',
                        style: `border-radius:14px;padding:12px 10px;background-color:${btnBg};`
                    });
                    _addBtnPressAnim(btn);
                    const doIt = () => { this._controller.seekStep(fwd); this._popPage(); };
                    btn.connectObject('button-press-event', () => Clutter.EVENT_STOP, subpage);
                    btn.connectObject('button-release-event', (a, e) => { if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE; doIt(); return Clutter.EVENT_STOP; }, subpage);
                    btn.connectObject('touch-event', (a, e) => { if (e.type() === Clutter.EventType.TOUCH_END) { doIt(); return Clutter.EVENT_STOP; } return Clutter.EVENT_PROPAGATE; }, subpage);
                    return btn;
                };
                row.add_child(mkBtn('media-seek-backward-symbolic', false));
                row.add_child(mkBtn('media-seek-forward-symbolic', true));
                contentBox.add_child(row);
            });
        }

        _showOutputPopup() {
            this._pushPage(_('Audio Output'), 'audio-card-symbolic', (contentBox, tc, ta, subpage) => {
                let { isLight } = this._getPageColors();
                let defBg = isLight ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.18)';
                let normBg = isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.07)';
                let mixer = getMixerControl();
                if (!mixer) { contentBox.add_child(new St.Label({ text: _('Audio control unavailable'), style: `color:${ta};` })); return; }
                let defaultSink = mixer.get_default_sink();
                let sinks = mixer.get_sinks();
                if (!sinks || sinks.length === 0) { contentBox.add_child(new St.Label({ text: _('No output devices found'), style: `color:${ta};` })); return; }
                sinks.forEach(sink => {
                    let isDef = defaultSink && (sink.id === defaultSink.id);
                    let desc = sink.get_description() || sink.get_name() || _('Unknown Device');
                    if (desc.length > 46) desc = desc.substring(0, 44) + '\u2026';
                    let row = new St.BoxLayout({ orientation: Clutter.Orientation.HORIZONTAL, style: 'spacing: 10px;', x_expand: true });
                    row.add_child(new St.Icon({ icon_name: isDef ? 'audio-speakers-symbolic' : 'audio-card-symbolic', icon_size: 18, style: `color:${tc};` }));
                    row.add_child(new St.Label({ text: desc, y_align: Clutter.ActorAlign.CENTER, style: `color:${tc};`, x_expand: true }));
                    if (isDef) row.add_child(new St.Icon({ icon_name: 'object-select-symbolic', icon_size: 14, style: `color:${tc};` }));
                    let btn = new St.Button({
                        child: row,
                        x_expand: true,
                        reactive: true,
                        can_focus: false,
                        style_class: 'subpage-action-btn',
                        style: `border-radius:12px;padding:10px 12px;margin-bottom:4px;background-color:${isDef ? defBg : normBg};`,
                    });
                    _addBtnPressAnim(btn);
                    const doIt = () => { mixer.set_default_sink(sink); this._popPage(); };
                    btn.connectObject('button-press-event', () => Clutter.EVENT_STOP, subpage);
                    btn.connectObject('button-release-event', (a, e) => { if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE; doIt(); return Clutter.EVENT_STOP; }, subpage);
                    btn.connectObject('touch-event', (a, e) => { if (e.type() === Clutter.EventType.TOUCH_END) { doIt(); return Clutter.EVENT_STOP; } return Clutter.EVENT_PROPAGATE; }, subpage);
                    contentBox.add_child(btn);
                });
            });
        }

        _showSleepTimerPopup() {
            let ctrl = this._controller;
            let isActive = ctrl._sleepTimerActive;
            let remaining = ctrl.getSleepTimerRemaining();
            let title = isActive ? (_('Sleep Timer') + ' (' + Math.ceil(remaining / 60) + ' ' + _('min left') + ')') : _('Sleep Timer');
            this._pushPage(title, 'alarm-symbolic', (contentBox, tc, ta, subpage) => {
                let { isLight } = this._getPageColors();
                let btnBg = isLight ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.1)';
                let actBg = isLight ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.38)';
                if (isActive) {
                    let cancelBtn = new St.Button({
                        label: _('Cancel Timer'),
                        x_expand: true,
                        reactive: true,
                        can_focus: false,
                        style_class: 'subpage-action-btn subpage-danger-btn',
                        style: 'border-radius:12px;padding:9px 12px;margin-bottom:8px;background-color:rgba(210,50,50,0.35);color:' + tc + ';',
                    });
                    _addBtnPressAnim(cancelBtn);
                    const doCancel = () => { ctrl.cancelSleepTimer(); this._updateCustomButtons(); this._popPage(); };
                    cancelBtn.connectObject('button-press-event', () => Clutter.EVENT_STOP, subpage);
                    cancelBtn.connectObject('button-release-event', (a, e) => {
                        if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                        doCancel();
                        return Clutter.EVENT_STOP;
                    }, subpage);
                    cancelBtn.connectObject('touch-event', (a, e) => {
                        if (e.type() === Clutter.EventType.TOUCH_END) { doCancel(); return Clutter.EVENT_STOP; }
                        return Clutter.EVENT_PROPAGATE;
                    }, subpage);
                    contentBox.add_child(cancelBtn);
                }
                let presets = [5, 10, 15, 20, 30, 45, 60, 90];
                [[0, 4], [4, 8]].forEach(([s, e]) => {
                    let row = new St.BoxLayout({ orientation: Clutter.Orientation.HORIZONTAL, style: 'spacing: 8px;', x_align: Clutter.ActorAlign.CENTER });
                    presets.slice(s, e).forEach(min => {
                        let btnLabel = new St.Label({ text: min + 'm', y_align: Clutter.ActorAlign.CENTER, style: 'color:' + tc + ';' });
                        let btn = new St.Button({
                            child: btnLabel,
                            reactive: true,
                            can_focus: false,
                            style_class: 'subpage-action-btn',
                            style: `border-radius:12px;padding:8px 12px;min-width:42px;background-color:${btnBg};`,
                        });
                        _addBtnPressAnim(btn);
                        const doTimer = (m, b, lbl) => {
                            lbl.text = '\u2713';
                            b.set_style(`border-radius:12px;padding:8px 12px;min-width:42px;background-color:${actBg};`);
                            if (this._subpageActionTimeoutId)
                                GLib.Source.remove(this._subpageActionTimeoutId);
                            this._subpageActionTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
                                this._subpageActionTimeoutId = null;
                                if (!this.get_parent()) return GLib.SOURCE_REMOVE;
                                ctrl.startSleepTimer(m);
                                this._updateCustomButtons();
                                this._popPage();
                                return GLib.SOURCE_REMOVE;
                            });
                        };
                        btn.connectObject('button-press-event', () => Clutter.EVENT_STOP, subpage);
                        btn.connectObject('button-release-event', (a, e) => {
                            if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                            doTimer(min, btn, btnLabel);
                            return Clutter.EVENT_STOP;
                        }, subpage);
                        btn.connectObject('touch-event', (a, ev) => {
                            if (ev.type() === Clutter.EventType.TOUCH_END) { doTimer(min, btn, btnLabel); return Clutter.EVENT_STOP; }
                            return Clutter.EVENT_PROPAGATE;
                        }, subpage);
                        row.add_child(btn);
                    });
                    contentBox.add_child(row);
                });
                contentBox.add_child(new St.Label({
                    text: _('Runs inside the shell \u2014 works on lock screen'),
                    style: 'color:' + ta + ';font-size:8pt;margin-top:2px;',
                    x_align: Clutter.ActorAlign.CENTER,
                }));
            });
        }

        _showSpeedPopup() {
            this._pushPage(_('Playback Speed'), 'power-profile-performance-symbolic', (contentBox, tc, ta, subpage) => {
                let { isLight } = this._getPageColors();
                let actBtnBg = isLight ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.28)';
                let normBtnBg = isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)';
                let flashBtnBg = isLight ? 'rgba(0,0,0,0.24)' : 'rgba(255,255,255,0.38)';
                let caps = this._controller.getPlayerCapabilities();
                let rates = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];
                let currentRate = this._controller.getPlaybackRate();

                if (!caps.canChangeRate) {
                    contentBox.add_child(new St.Label({
                        text: _('This player does not support playback speed'),
                        style: 'color:' + ta + ';font-size:9pt;margin-bottom:4px;',
                        x_align: Clutter.ActorAlign.CENTER
                    }));
                }

                [[0, 4], [4, 7]].forEach(([s, e]) => {
                    let row = new St.BoxLayout({ orientation: Clutter.Orientation.HORIZONTAL, style: 'spacing: 8px;', x_align: Clutter.ActorAlign.CENTER });
                    rates.slice(s, e).forEach(rate => {
                        let isAct = Math.abs(rate - currentRate) < 0.05;
                        let btnLabel = new St.Label({ text: rate + '\u00d7', y_align: Clutter.ActorAlign.CENTER, style: 'color:' + tc + ';font-weight:' + (isAct ? 'bold' : 'normal') + ';' });
                        let btnBox = new St.BoxLayout({ orientation: Clutter.Orientation.HORIZONTAL, style: 'spacing:4px;', y_align: Clutter.ActorAlign.CENTER, x_align: Clutter.ActorAlign.CENTER });
                        if (isAct) {
                            let checkIco = new St.Icon({ icon_name: 'object-select-symbolic', icon_size: 12, style: 'color:' + tc + ';' });
                            btnBox.add_child(checkIco);
                        }
                        btnBox.add_child(btnLabel);
                        let btn = new St.Button({
                            child: btnBox, can_focus: false,
                            reactive: caps.canChangeRate,
                            style_class: 'subpage-action-btn',
                            style: 'border-radius:12px;padding:8px 14px;min-width:42px;background-color:' + (isAct ? actBtnBg : normBtnBg) + ';opacity:' + (caps.canChangeRate ? 1 : 0.35) + ';'
                        });
                        _addBtnPressAnim(btn);
                        const doRate = (r, b, lbl) => {
                            lbl.text = '\u2713';
                            b.set_style(`border-radius:12px;padding:8px 14px;min-width:42px;background-color:${flashBtnBg};`);
                            if (this._subpageActionTimeoutId)
                                GLib.Source.remove(this._subpageActionTimeoutId);
                            this._subpageActionTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
                                this._subpageActionTimeoutId = null;
                                if (!this.get_parent()) return GLib.SOURCE_REMOVE;
                                this._controller.setPlaybackRate(r);
                                this._popPage();
                                return GLib.SOURCE_REMOVE;
                            });
                        };
                        btn.connectObject('button-press-event', () => Clutter.EVENT_STOP, subpage);
                        btn.connectObject('button-release-event', (a, e) => {
                            if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                            doRate(rate, btn, btnLabel);
                            return Clutter.EVENT_STOP;
                        }, subpage);
                        btn.connectObject('touch-event', (a, ev) => {
                            if (ev.type() === Clutter.EventType.TOUCH_END) { doRate(rate, btn, btnLabel); return Clutter.EVENT_STOP; }
                            return Clutter.EVENT_PROPAGATE;
                        }, subpage);
                        row.add_child(btn);
                    });
                    contentBox.add_child(row);
                });
                let hint = caps.canChangeRate ? _('Player must support MPRIS Rate') : _('Not supported by this player');
                contentBox.add_child(new St.Label({ text: hint, style: 'color:' + ta + ';font-size:8pt;margin-top:2px;', x_align: Clutter.ActorAlign.CENTER }));
            });
        }

        _showHistoryPopup() {
            this._pushPage(_('Recently Played'), 'document-open-recent-symbolic', (contentBox, tc, ta, subpage) => {
                let history = this._controller.getTrackHistory();
                if (!history || history.length === 0) { contentBox.add_child(new St.Label({ text: _('No history yet'), style: `color:${ta};` })); return; }

                this._clearSubpageAsync();
                let copyIcons = [];
                const historyCancellable = new Gio.Cancellable();
                this._historyCancellable = historyCancellable;
                const pendingThumbs = [];

                const fmtTime = (ms) => {
                    if (!ms) return '';
                    let d = new Date(ms);
                    let now = new Date();
                    let diffH = (now - d) / 3600000;
                    if (diffH < 24) {
                        let hh = d.getHours().toString().padStart(2, '0');
                        let mm = d.getMinutes().toString().padStart(2, '0');
                        return hh + ':' + mm;
                    } else {
                        let mo = (d.getMonth() + 1).toString().padStart(2, '0');
                        let dd = d.getDate().toString().padStart(2, '0');
                        return mo + '.' + dd;
                    }
                };

                const items = history.slice(0, 20);
                const thumbCacheDir = GLib.build_filenamev([GLib.get_user_cache_dir(), 'dynamic-music-pill', 'art']);

                const appendRow = (track) => {
                    let c = track.avgColor;
                    let rowBg = (c && typeof c.r === 'number')
                        ? ('background-color:rgba(' + c.r + ',' + c.g + ',' + c.b + ',0.28);')
                        : 'background-color:rgba(128,128,128,0.10);';

                    let innerRow = new St.BoxLayout({ orientation: Clutter.Orientation.HORIZONTAL, style: 'spacing: 10px;', x_expand: true });
                    let thumb = new St.Widget({
                        name: 'history-item-thumb',
                        width: 38,
                        height: 38,
                        style: 'background-color:rgba(128,128,128,0.2);border-radius:6px;'
                    });
                    if (track.artUrl) pendingThumbs.push({ thumb, artUrl: track.artUrl });
                    innerRow.add_child(thumb);

                    let infoBox = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true, style: 'spacing:1px;', y_align: Clutter.ActorAlign.CENTER });
                    infoBox.add_child(new St.Label({ text: (track.title || _('Unknown')).substring(0, 38), style: 'color:' + tc + ';font-weight:600;font-size:9.5pt;', x_expand: true }));
                    let art = (track.artist || '').substring(0, 34);
                    if (art) infoBox.add_child(new St.Label({ text: art, style: 'color:' + ta + ';font-size:8.5pt;' }));
                    innerRow.add_child(infoBox);

                    let rightCol = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, y_align: Clutter.ActorAlign.CENTER, style: 'spacing:4px;' });
                    let tsLabel = new St.Label({ text: fmtTime(track.time), style: 'color:' + ta + ';font-size:7.5pt;', x_align: Clutter.ActorAlign.END });
                    let copyIcon = new St.Icon({ icon_name: 'edit-copy-symbolic', icon_size: 13, style: 'color:' + ta + ';', x_align: Clutter.ActorAlign.END });
                    rightCol.add_child(tsLabel);
                    rightCol.add_child(copyIcon);
                    innerRow.add_child(rightCol);

                    let rowBtn = new St.Button({
                        child: innerRow, x_expand: true, reactive: true, can_focus: false,
                        style_class: 'subpage-action-btn',
                        style: rowBg + ' border-radius:10px; padding:8px 10px; margin-bottom:4px;'
                    });
                    _addBtnPressAnim(rowBtn);

                    copyIcons.push(copyIcon);
                    const doCopy = () => {
                        let text = track.title || '';
                        if (track.artist) text += ' - ' + track.artist;
                        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
                        copyIcon.icon_name = 'object-select-symbolic';
                        copyIcon.opacity = 0;
                        copyIcon.ease({ opacity: 255, duration: COPY_ICON_FADE_IN_DURATION, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
                        let tid = GLib.timeout_add(GLib.PRIORITY_DEFAULT, COPY_ICON_RESET_DELAY, () => {
                            this._subpageSources?.delete(tid);
                            if (!copyIcon.get_parent()) return GLib.SOURCE_REMOVE;
                            copyIcon.ease({
                                opacity: 0, duration: COPY_ICON_FADE_OUT_DURATION, mode: Clutter.AnimationMode.EASE_IN_QUAD, onStopped: () => {
                                    if (copyIcon.get_parent()) { copyIcon.icon_name = 'edit-copy-symbolic'; copyIcon.opacity = Math.round(255 * 0.6); }
                                }
                            });
                            return GLib.SOURCE_REMOVE;
                        });
                        this._subpageSources?.add(tid);
                    };
                    rowBtn.connectObject('button-press-event', () => Clutter.EVENT_STOP, contentBox);
                    rowBtn.connectObject('button-release-event', (a, e) => {
                        if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                        doCopy();
                        return Clutter.EVENT_STOP;
                    }, contentBox);
                    rowBtn.connectObject('touch-event', (a, e) => {
                        if (e.type() === Clutter.EventType.TOUCH_END) { doCopy(); return Clutter.EVENT_STOP; }
                        return Clutter.EVENT_PROPAGATE;
                    }, contentBox);
                    contentBox.add_child(rowBtn);
                };

                const initialBatch = items.slice(0, 7);
                initialBatch.forEach(appendRow);

                let clearBtn = new St.Button({
                    label: _('Clear History'), x_expand: true, reactive: true, can_focus: false,
                    style_class: 'subpage-action-btn subpage-danger-btn',
                    style: 'border-radius:12px;padding:9px 12px;margin-top:6px;background-color:rgba(210,50,50,0.35);color:' + tc + ';'
                });
                _addBtnPressAnim(clearBtn);
                const doClear = () => { this._controller.clearTrackHistory(); this._popPage(); };
                clearBtn.connectObject('button-press-event', () => Clutter.EVENT_STOP, contentBox);
                clearBtn.connectObject('button-release-event', (a, e) => {
                    if (e.get_button() === 8) return Clutter.EVENT_PROPAGATE;
                    doClear();
                    return Clutter.EVENT_STOP;
                }, contentBox);
                clearBtn.connectObject('touch-event', (a, e) => {
                    if (e.type() === Clutter.EventType.TOUCH_END) { doClear(); return Clutter.EVENT_STOP; }
                    return Clutter.EVENT_PROPAGATE;
                }, contentBox);
                if (items.length <= 7) contentBox.add_child(clearBtn);

                const applyThumbArt = (thumb, uri) => {
                    if (historyCancellable.is_cancelled() || !thumb.get_parent()) return;
                    const safeUri = uri.replace(/"/g, '%22');
                    thumb.set_style(`background-image:url("${safeUri}");background-size:cover;border-radius:6px;`);
                };

                const loadSmallThumb = (thumb, artUrl) => {
                    if (!artUrl.startsWith('file://')) {
                        applyThumbArt(thumb, artUrl);
                        return;
                    }
                    const srcFile = Gio.File.new_for_uri(artUrl);
                    const hash = GLib.compute_checksum_for_string(GLib.ChecksumType.MD5, artUrl, -1);
                    const thumbFile = Gio.File.new_for_path(GLib.build_filenamev([thumbCacheDir, `thumb_${hash}.png`]));

                    thumbFile.query_info_async('standard::size', Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_LOW, historyCancellable, (tf, res) => {
                        if (historyCancellable.is_cancelled() || !thumb.get_parent()) return;
                        try {
                            const info = tf.query_info_finish(res);
                            if (info && info.get_size() > 0) {
                                applyThumbArt(thumb, tf.get_uri());
                                return;
                            }
                        } catch { /* Build compact cached thumb lazily */ }

                        srcFile.read_async(GLib.PRIORITY_LOW, historyCancellable, (sf, rRes) => {
                            let stream;
                            try { stream = sf.read_finish(rRes); } catch { return; }
                            GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, 112, 112, true, historyCancellable, (_s, pixRes) => {
                                stream.close_async(GLib.PRIORITY_LOW, null, null);
                                let pb;
                                try { pb = GdkPixbuf.Pixbuf.new_from_stream_finish(pixRes); } catch { return; }
                                if (!pb || historyCancellable.is_cancelled() || !thumb.get_parent()) return;
                                let ok, buf;
                                try { [ok, buf] = pb.save_to_bufferv('png', ['compression'], ['6']); } catch { return; }
                                if (!ok || !buf) return;
                                GLib.mkdir_with_parents(thumbCacheDir, 0o755);
                                thumbFile.replace_contents_bytes_async(
                                    GLib.Bytes.new(buf), null, false, Gio.FileCreateFlags.NONE, historyCancellable,
                                    (dest, wRes) => {
                                        try {
                                            dest.replace_contents_finish(wRes);
                                            applyThumbArt(thumb, dest.get_uri());
                                        } catch { /* Cancelled or write error */ }
                                    }
                                );
                            });
                        });
                    });
                };

                if (items.length > 7 || pendingThumbs.length > 0) {
                    this._historyThumbTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT_IDLE, SUBPAGE_ANIM_IN_DURATION + 20, () => {
                        this._historyThumbTimerId = 0;
                        if (historyCancellable.is_cancelled()) return GLib.SOURCE_REMOVE;
                        let rowIdx = 7;
                        let thumbIdx = 0;
                        this._historyThumbIdleId = GLib.idle_add(GLib.PRIORITY_LOW, () => {
                            if (historyCancellable.is_cancelled()) {
                                this._historyThumbIdleId = 0;
                                return GLib.SOURCE_REMOVE;
                            }
                            if (rowIdx < items.length) {
                                const endRow = Math.min(rowIdx + 4, items.length);
                                for (; rowIdx < endRow; rowIdx++) appendRow(items[rowIdx]);
                                if (rowIdx >= items.length) contentBox.add_child(clearBtn);
                                return GLib.SOURCE_CONTINUE;
                            }
                            if (thumbIdx < pendingThumbs.length) {
                                const endThumb = Math.min(thumbIdx + 2, pendingThumbs.length);
                                for (; thumbIdx < endThumb; thumbIdx++) {
                                    const { thumb, artUrl } = pendingThumbs[thumbIdx];
                                    loadSmallThumb(thumb, artUrl);
                                }
                                if (thumbIdx < pendingThumbs.length) return GLib.SOURCE_CONTINUE;
                            }
                            this._historyThumbIdleId = 0;
                            return GLib.SOURCE_REMOVE;
                        });
                        return GLib.SOURCE_REMOVE;
                    });
                }

                subpage.connect('destroy', () => {
                    this._clearSubpageAsync();
                    copyIcons.forEach(icon => { icon.remove_transition('opacity'); });
                });
            });
        }

        _acquireAutohideInhibit() {
            if (!this._settings || !this._settings.get_boolean('popup-keep-dock-visible')) {
                this._releaseAutohideInhibit();
                return;
            }
            const mode = this._settings.get_int('target-container') === 0 ? 'dock' : 'panel';
            if (this._autohideInhibitMode === mode)
                return;
            this._releaseAutohideInhibit();
            disableDockAutohide(mode);
            this._autohideInhibitMode = mode;
        }

        _releaseAutohideInhibit() {
            if (!this._autohideInhibitMode)
                return;
            const mode = this._autohideInhibitMode;
            this._autohideInhibitMode = null;
            restoreDockAutohide(mode);
        }

        showFor(player, artUrl) {
            this._acquireAutohideInhibit();
            this.setPlayer(player);
            this._isOpening = true;
            this._isHiding = false;
            this._initialWidthSet = false;
            this.reactive = true;
            if (this._backgroundBtn) {
                this._backgroundBtn.reactive = true;
            }

            let status = player.PlaybackStatus;
            let m = player.Metadata;
            let title = m ? smartUnpack(m['xesam:title']) : null;
            let artist = m ? smartUnpack(m['xesam:artist']) : null;
            if (Array.isArray(artist)) artist = artist.join(', ');

            let visStyle = this._settings.get_int('visualizer-style');
            this._visualizer.setMode(visStyle);
            this._visualizer.setPlaying(status === 'Playing');

            let showVis = this._settings.get_boolean('popup-show-visualizer') && visStyle !== 0;
            this._visBin.visible = showVis;
            this._visualizer.visible = showVis;

            if (showVis && this._settings.get_boolean('popup-hide-pill-visualizer')) {
                this._visBin.opacity = 0;
                if (this._pill) this._pill._setPopupOpen(true);
            } else if (showVis) {
                this._visBin.opacity = 255;
            }

            if (this._settings.get_boolean('has-seen-first-hint')) {
                this._firstHintBox.hide();
            } else {
                this._firstHintBox.show();
            }

            this.visible = true;
            this.opacity = 255;
            if (this._box) this._box.opacity = 0;

            this.updateContent(title, artist, artUrl, status);

            this._startTimer();

            // Synchronously compute final dimensions, position, and directional pivot before first frame
            this.animateResize(true);

            if (status === 'Playing') {
                this._startVinyl(true);
            }

            let startTx = this._openOffsetX || 0;
            let startTy = this._openOffsetY || 12;

            if (this._settings.get_boolean('enable-blur-popup')) {
                if (this._blurBackdrop) {
                    this._blurBackdrop.remove_all_transitions();
                    this._blurBackdrop.opacity = 255;
                    this._blurBackdrop.scale_x = 0.88;
                    this._blurBackdrop.scale_y = 0.88;
                    this._blurBackdrop.translation_x = startTx;
                    this._blurBackdrop.translation_y = startTy;
                    this._blurBackdrop.show();
                }
                if (this._blurController) {
                    this._blurController.setOpacityFactor(0);
                    this._blurController.enable();
                    this._blurController.updateRadius();
                }
            }

            if (this._box) {
                this._box.remove_all_transitions();
                this._box.opacity = 0;
                this._box.scale_x = 0.88;
                this._box.scale_y = 0.88;
                this._box.translation_x = startTx;
                this._box.translation_y = startTy;

                this._box.ease({
                    opacity: 255,
                    scale_x: 1.0,
                    scale_y: 1.0,
                    translation_x: 0,
                    translation_y: 0,
                    duration: 230,
                    mode: Clutter.AnimationMode.EASE_OUT_EXPO,
                    onStopped: () => {
                        if (this._blurController) this._blurController.setOpacityFactor(1.0);
                    }
                });

                if (this._blurBackdrop && this._blurBackdrop.visible) {
                    this._blurBackdrop.ease({
                        scale_x: 1.0,
                        scale_y: 1.0,
                        translation_x: 0,
                        translation_y: 0,
                        duration: 230,
                        mode: Clutter.AnimationMode.EASE_OUT_EXPO
                    });
                }

                if (showVis && this._settings.get_boolean('popup-hide-pill-visualizer')) {
                    this._visBin.remove_all_transitions();
                    this._visBin.set_pivot_point(0.5, 0.5);
                    this._visBin.opacity = 0;
                    this._visBin.scale_x = 0.5;
                    this._visBin.scale_y = 0.5;
                    this._visBin.translation_x = Math.round(startTx * 1.5);
                    this._visBin.translation_y = Math.round(startTy * 1.5);

                    this._visBin.ease({
                        opacity: 255,
                        duration: 230,
                        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                    });
                    this._visBin.ease({
                        scale_x: 1.0,
                        scale_y: 1.0,
                        translation_x: 0,
                        translation_y: 0,
                        duration: 280,
                        mode: Clutter.AnimationMode.EASE_OUT_BACK,
                    });
                }
            }

            this.grab_key_focus();

            this._controller._connection.call(
                player._busName, '/org/mpris/MediaPlayer2', 'org.freedesktop.DBus.Properties', 'Get',
                new GLib.Variant('(ss)', ['org.mpris.MediaPlayer2.Player', 'Position']),
                null, Gio.DBusCallFlags.NONE, -1, null,
                (conn, res) => {
                    let result;
                    try {
                        result = conn.call_finish(res);
                    } catch (e) {
                        console.debug(`[Dynamic Music Pill] Failed to fetch position: ${e.message}`);
                        return;
                    }
                    if (result) {
                        let val = smartUnpack(result.deep_unpack()[0]);
                        if (typeof val === 'number' && val >= 0) {
                            player._lastPosition = val;
                            player._lastPositionTime = Date.now();
                        }
                    }
                }
            );
        }

        hide() {
            if (this._isHiding) return;
            this._isHiding = true;
            this._isOpening = false;
            this._initialWidthSet = false;

            // Immediately disable modal background to prevent trapping mouse clicks
            this.reactive = false;
            if (this._backgroundBtn) {
                this._backgroundBtn.reactive = false;
            }
            let kf = global.stage.key_focus;
            if (kf && (kf === this || this.contains(kf))) {
                global.stage.set_key_focus(null);
            }

            if (this._leaveHideTimeoutId) {
                GLib.Source.remove(this._leaveHideTimeoutId);
                this._leaveHideTimeoutId = null;
            }
            if (this._resizeDebounceId) {
                GLib.Source.remove(this._resizeDebounceId);
                this._resizeDebounceId = null;
            }

            this._releaseAutohideInhibit();
            this._stopTimer();
            this._stopVinyl();
            if (this._visualizer) {
                this._visualizer.setPlaying(false);
            }
            if (this._visBin && this._visBin.visible && this._settings.get_boolean('popup-hide-pill-visualizer')) {
                let closeTx = Math.round((this._openOffsetX || 0) * 1.5);
                let closeTy = Math.round((this._openOffsetY || 12) * 1.5);
                this._visBin.remove_all_transitions();
                this._visBin.ease({
                    opacity: 0,
                    scale_x: 0.5,
                    scale_y: 0.5,
                    translation_x: closeTx,
                    translation_y: closeTy,
                    duration: 160,
                    mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                });
            }
            if (this._pill && this._controller && this._controller._pills().includes(this._pill)) {
                this._pill._setPopupOpen(false);
            }

            // Safety fallback timer: guarantee popup closure within 350ms no matter what
            if (this._safetyTimeoutId) {
                GLib.Source.remove(this._safetyTimeoutId);
                this._safetyTimeoutId = null;
            }
            this._safetyTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 350, () => {
                this._safetyTimeoutId = null;
                this._finalizeClose();
                return GLib.SOURCE_REMOVE;
            });

            if (this._box) {
                let closeTx = Math.round((this._openOffsetX || 0) * 0.8);
                let closeTy = Math.round((this._openOffsetY || 12) * 0.8);

                this._box.remove_all_transitions();
                if (this._blurBackdrop && this._blurBackdrop.visible) {
                    this._blurBackdrop.remove_all_transitions();
                    this._blurBackdrop.ease({
                        scale_x: 0.90,
                        scale_y: 0.90,
                        translation_x: closeTx,
                        translation_y: closeTy,
                        duration: 170,
                        mode: Clutter.AnimationMode.EASE_OUT_CUBIC
                    });
                }

                this._box.ease({
                    opacity: 0,
                    scale_x: 0.90,
                    scale_y: 0.90,
                    translation_x: closeTx,
                    translation_y: closeTy,
                    duration: 170,
                    mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                    onStopped: () => {
                        this._finalizeClose();
                    }
                });
            } else {
                this._finalizeClose();
            }
        }

        _finalizeClose() {
            if (!this._box) return;
            if (this._safetyTimeoutId) {
                GLib.Source.remove(this._safetyTimeoutId);
                this._safetyTimeoutId = null;
            }
            this.visible = false;
            this.reactive = false;
            this._isHiding = false;
            if (this._backgroundBtn) this._backgroundBtn.reactive = false;
            if (this._blurController) {
                this._blurController.disable();
            }
            if (this._blurBackdrop) {
                this._blurBackdrop.hide();
            }
            if (this._currentSubPage) {
                if (this._lyricsTimerId) {
                    GLib.Source.remove(this._lyricsTimerId);
                    this._lyricsTimerId = null;
                }
                if (this._lyricsWidget) {
                    this._lyricsWidget.destroy();
                    this._lyricsWidget = null;
                }
                if (this._currentSubPage.get_parent())
                    this._currentSubPage.get_parent().remove_child(this._currentSubPage);
                this._currentSubPage.destroy();
                this._currentSubPage = null;
                if (this._mainPage) this._mainPage.show();
            }
            if (this._controller) {
                this._controller.closeMenu();
            }
        }

        _cleanup() {
            this._isSpinning = false;
            this._releaseAutohideInhibit();
            this._clearSubpageAsync();
            this._inPlaylistsLabel = null;
            this._inPlaylistsKey = null;
            if (this._currentSubPage) {
                this._currentSubPage.remove_all_transitions();
                this._currentSubPage = null;
            }
            if (this._settings) {
                this._settings.disconnectObject(this);
                this._settings = null;
            }
            this.disconnectObject(this);
            const box = this._box;
            this._box = null;
            this._mainPage = null;
            this._sliderFill = null;
            if (box) box.remove_all_transitions();
            if (this._blurBackdrop) this._blurBackdrop.remove_all_transitions();
            if (this._updateTimer) { GLib.Source.remove(this._updateTimer); this._updateTimer = null; }
            if (this._resizeDebounceId) { GLib.Source.remove(this._resizeDebounceId); this._resizeDebounceId = null; }
            if (this._leaveHideTimeoutId) { GLib.Source.remove(this._leaveHideTimeoutId); this._leaveHideTimeoutId = null; }
            if (this._safetyTimeoutId) { GLib.Source.remove(this._safetyTimeoutId); this._safetyTimeoutId = null; }
            if (this._artVisibilityTimer) { GLib.Source.remove(this._artVisibilityTimer); this._artVisibilityTimer = null; }
            if (this._hintSettingsTimeoutId) { GLib.Source.remove(this._hintSettingsTimeoutId); this._hintSettingsTimeoutId = null; }
            if (this._subpageActionTimeoutId) { GLib.Source.remove(this._subpageActionTimeoutId); this._subpageActionTimeoutId = null; }
            if (this._vinyl) {
                const vinyl = this._vinyl;
                this._vinyl = null;
                vinyl.remove_transition('rotation-angle-z');
            }
            this._coverArtWidget = null;
            if (this._lyricsTimerId) { GLib.Source.remove(this._lyricsTimerId); this._lyricsTimerId = null; }
            this._lyricsWidget = null;
            if (this._lyricsClient) {
                if (!this._controller || this._lyricsClient !== this._controller._lyricsClient) {
                    this._lyricsClient.destroy();
                }
                this._lyricsClient = null;
            }
            this._controller = null;
            this._visualizer = null;
            if (this._blurController) {
                this._blurController.destroy();
                this._blurController = null;
            }
            this._blurBackdrop = null;
        }

        _startTimer() {
            if (this._updateTimer) GLib.Source.remove(this._updateTimer);
            // Reset stale detection state for fresh popup session
            this._lastTickPosition = undefined;
            this._lastTickTime = undefined;
            this._lastPositionSync = 0;
            this._lastTickLength = 0;
            this._updateTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
                this._tick();
                return GLib.SOURCE_CONTINUE;
            });
            this._tick();
        }

        _stopTimer() {
            if (this._updateTimer) { GLib.Source.remove(this._updateTimer); this._updateTimer = null; }
        }

        _tick() {
            if (!this._player || !this.get_parent()) return GLib.SOURCE_REMOVE;

            let meta = this._player.Metadata;
            let length = meta ? smartUnpack(meta['mpris:length']) : 0;
            if (length <= 0) return;

            let now = Date.now();
            if (now - this._seekLockTime < 2000) return GLib.SOURCE_CONTINUE;

            // Periodically sync position from DBus to keep _lastPositionTime fresh
            // Most MPRIS players don't push Position updates, only send Seeked on seek
            if (this._player.PlaybackStatus === 'Playing' &&
                (!this._lastPositionSync || now - this._lastPositionSync > 5000)) {
                this._lastPositionSync = now;
                if (this._controller) this._controller._syncPosition(this._player);
            }

            let cachedPos = this._player._lastPosition || 0;
            let lastUpdate = this._player._lastPositionTime || now;

            // Stale position detection for KDE Connect / GS Connect
            // Only triggers when position hasn't been updated by DBus for >6s
            // AND the raw cached position hasn't changed (rules out normal interpolation)
            let isStale = false;
            if (this._player.PlaybackStatus === 'Playing') {
                if (cachedPos === (this._lastTickPosition || 0) && (now - lastUpdate) > 6000
                    && this._lastTickTime && (now - this._lastTickTime) > 6000) {
                    isStale = true;
                }
                if (cachedPos !== (this._lastTickPosition || 0)) this._lastTickPosition = now;
                this._lastTickPosition = cachedPos;
            }

            let currentPos = cachedPos;
            if (this._player.PlaybackStatus === 'Playing' && !isStale) {
                currentPos += (now - lastUpdate) * 1000;
            }
            if (currentPos > length) currentPos = length;

            let useHours = length >= 3600000000 && this._settings.get_boolean('show-hours-format');

            // Detect track length change (format switch mm:ss <-> hh:mm:ss)
            // Force label width recalculation when format changes
            if (this._lastTickLength && this._lastTickLength !== length) {
                let prevUseHours = this._lastTickLength >= 3600000000 && this._settings.get_boolean('show-hours-format');
                if (prevUseHours !== useHours) {
                    // Format changed - force width recalc by clearing fixed widths
                    this._currentTimeLabel.set_width(-1);
                    this._totalTimeLabel.set_width(-1);
                }
            }
            this._lastTickLength = length;

            let newCurrentText = isStale ? '--:--' : formatTime(currentPos, useHours);
            if (this._currentTimeLabel.text !== newCurrentText) {
                this._currentTimeLabel.text = newCurrentText;
                this._currentTimeLabel.set_width(-1);
                let [, natWC] = this._currentTimeLabel.get_preferred_width(-1);
                this._currentTimeLabel.set_width(Math.ceil(natWC) + 2);
            }
            let newTotalText = isStale ? '--:--' : formatTime(length, useHours);
            if (this._totalTimeLabel.text !== newTotalText) {
                this._totalTimeLabel.text = newTotalText;
                this._totalTimeLabel.set_width(-1);
                let [, natWT] = this._totalTimeLabel.get_preferred_width(-1);
                this._totalTimeLabel.set_width(Math.ceil(natWT) + 2);
            }

            if (isStale) return;

            let percent = Math.min(1, Math.max(0, currentPos / length));
            let totalW = Math.round(this._sliderBin.get_width());

            if (totalW > 0) {
                let targetWidth = Math.max(6, Math.min(totalW, Math.round(totalW * percent)));
                if (Math.abs(this._sliderFill.width - targetWidth) >= 1) {
                    this._sliderFill.width = targetWidth;
                }
            }
        }

        _handleSeek(event) {
            if (!this._player) return;
            let meta = this._player.Metadata;
            let length = meta ? smartUnpack(meta['mpris:length']) : 0;
            if (length <= 0) return;

            let [x, y] = event.get_coords();
            let [ok, relX, relY] = this._sliderBin.transform_stage_point(x, y);
            if (!ok) return;
            let width = this._sliderBin.get_width();

            if (width <= 0) return;
            let percent = Math.min(1, Math.max(0, relX / width));
            let targetPos = Math.floor(length * percent);

            this._seekLockTime = Date.now();
            this._player._lastPosition = targetPos;
            this._player._lastPositionTime = Date.now();

            let useHours = length >= 3600000000 && this._settings.get_boolean('show-hours-format');
            this._currentTimeLabel.text = formatTime(targetPos, useHours);
            let totalW = Math.round(this._sliderBin.get_width());

            if (totalW > 0) {
                let targetWidth = Math.round(totalW * percent);
                this._sliderFill.width = Math.max(6, targetWidth);
            }

            let trackId = '/org/mpris/MediaPlayer2/TrackList/NoTrack';
            if (meta && meta['mpris:trackid']) {
                let tid = smartUnpack(meta['mpris:trackid']);
                if (tid) trackId = tid;
            }

            if (this._controller && this._controller._connection) {
                this._controller._connection.call(
                    this._player._busName,
                    '/org/mpris/MediaPlayer2',
                    'org.mpris.MediaPlayer2.Player',
                    'SetPosition',
                    new GLib.Variant('(ox)', [trackId, targetPos]),
                    null, Gio.DBusCallFlags.NONE, -1, null,
                    (conn, res) => {
                        try { conn.call_finish(res); } catch (e) { console.debug(e.message); }
                    }
                );
            }
        }

        _setCoverArt(artUrl) {
            if (!this._vinyl || !this._coverArtWidget) return;

            let showVinyl = this._settings.get_boolean('popup-show-vinyl');
            if (!showVinyl) {
                if (this._artVisibilityTimer) {
                    GLib.Source.remove(this._artVisibilityTimer);
                    this._artVisibilityTimer = null;
                }
                this._vinylBin.hide();
                this._vinyl.hide();
                this._stopVinyl();
                this._currentArtUrl = null;
                this._coverArtWidget.setArt(null);
                if (this._infoBox) {
                    this._infoBox.x_expand = false;
                    this._infoBox.set_style('min-width: 0px; margin-left: 0px; margin-right: 15px;');
                    let tr = this._infoBox.get_parent();
                    if (tr) tr.x_align = Clutter.ActorAlign.CENTER;
                }
                return;
            }

            if (!artUrl) {
                if (!this._artVisibilityTimer && !this._currentArtUrl) {
                    this._vinylBin.hide();
                    this._vinyl.hide();
                    this._stopVinyl();
                    this._coverArtWidget.setArt(null);
                } else if (!this._artVisibilityTimer && this._currentArtUrl) {
                    this._artVisibilityTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => {
                        this._artVisibilityTimer = null;
                        this._currentArtUrl = null;
                        this._vinylBin.hide();
                        this._vinyl.hide();
                        this._stopVinyl();
                        this._coverArtWidget.setArt(null);
                        if (this._infoBox) {
                            this._infoBox.x_expand = false;
                            this._infoBox.set_style('min-width: 0px; margin-left: 0px; margin-right: 15px;');
                            let tr = this._infoBox.get_parent();
                            if (tr) tr.x_align = Clutter.ActorAlign.CENTER;
                        }
                        return GLib.SOURCE_REMOVE;
                    });
                }
                return;
            }

            if (this._artVisibilityTimer) {
                GLib.Source.remove(this._artVisibilityTimer);
                this._artVisibilityTimer = null;
            }

            this._currentArtUrl = artUrl;
            this._vinylBin.show();
            this._vinyl.show();

            if (this._infoBox) {
                this._infoBox.x_expand = true;
                this._infoBox.set_style('min-width: 0px; margin-left: 15px; margin-right: 0px;');
                let tr = this._infoBox.get_parent();
                if (tr) tr.x_align = Clutter.ActorAlign.FILL;
            }

            let isSquare = this._settings.get_boolean('popup-vinyl-square');
            let radius = isSquare ? 12 : 50;
            let newClass = isSquare ? 'vinyl-container-square' : 'vinyl-container';

            if (this._vinyl.get_style_class_name() !== newClass) {
                this._vinyl.set_style_class_name(newClass);
            }

            let shadowCss = 'box-shadow: none;';
            if (this._vinyl._lastShadowCss !== shadowCss) {
                this._vinyl._lastShadowCss = shadowCss;
                this._vinyl.set_style(shadowCss);
            }

            this._coverArtWidget.setRadius(radius);
            this._coverArtWidget.setArt(artUrl);
        }

        _easeVinylRotation(targetAngle, duration, mode, onDone = null) {
            if (!this._vinyl || !this._vinyl.mapped || !this._vinyl.visible) return false;
            // Use ease_property('rotation-angle-z', ...) so GNOME 45-46's environment.js
            // replace('_', '-', 'g') quirk doesn't look up 'rotation-angle_z' and fire onStopped synchronously.
            let finishedSync = false;
            let inEase = true;
            this._vinyl.ease_property('rotation-angle-z', targetAngle, {
                duration,
                mode,
                onStopped: isFinished => {
                    if (!isFinished || !this._vinyl) return;
                    if (inEase) {
                        finishedSync = true;
                        return;
                    }
                    if (onDone) onDone();
                }
            });
            inEase = false;
            return !finishedSync;
        }

        _startVinyl(skipSpinUp = false) {
            if (!this._vinyl || !this._vinyl.visible || !this._settings || !this._settings.get_boolean('popup-vinyl-rotate')) return;
            if (this._settings.get_boolean('popup-vinyl-square')) return;

            let speedVal = this._settings.get_int('popup-vinyl-speed') || 10;
            let durationFactor = 10 / speedVal;
            let oneTurnDuration = Math.round(3500 * durationFactor);
            let loopDuration = oneTurnDuration * 100;
            let totalDegrees = 360 * 100;

            if (this._isSpinning && this._vinyl.get_transition('rotation-angle-z')) {
                return;
            }

            this._vinyl.remove_transition('rotation-angle-z');
            if (!this._vinyl.mapped) {
                this._isSpinning = false;
                return;
            }

            this._isSpinning = true;
            let currentAngle = (this._vinyl.rotation_angle_z || 0) % 360;
            this._vinyl.rotation_angle_z = currentAngle;

            const runLoop = () => {
                if (!this._isSpinning || !this._vinyl || !this._vinyl.visible) {
                    this._isSpinning = false;
                    return;
                }
                let cur = (this._vinyl.rotation_angle_z || 0) % 360;
                this._vinyl.rotation_angle_z = cur;
                if (!this._easeVinylRotation(cur + totalDegrees, loopDuration, Clutter.AnimationMode.LINEAR, () => {
                    if (!this._isSpinning || !this._vinyl || !this._vinyl.visible) return;
                    runLoop();
                })) {
                    this._isSpinning = false;
                }
            };

            if (skipSpinUp) {
                runLoop();
            } else {
                let initialDuration = Math.round(1200 * durationFactor);
                let spinUpAngle = Math.round(62 * (10 / speedVal));
                if (!this._easeVinylRotation(currentAngle + spinUpAngle, initialDuration, Clutter.AnimationMode.EASE_IN_QUAD, () => {
                    if (!this._isSpinning || !this._vinyl || !this._vinyl.visible) return;
                    runLoop();
                })) {
                    this._isSpinning = false;
                }
            }
        }

        _stopVinyl() {
            if (!this._vinyl || !this._isSpinning || !this._settings) return;
            this._isSpinning = false;

            let speedVal = this._settings.get_int('popup-vinyl-speed') || 10;
            let durationFactor = 10 / speedVal;
            let stopDuration = Math.round(1200 * durationFactor);

            this._vinyl.remove_transition('rotation-angle-z');
            let currentAngle = (this._vinyl.rotation_angle_z || 0) % 360;
            this._vinyl.rotation_angle_z = currentAngle;

            let stopAngle = Math.round(62 * (10 / speedVal));

            this._easeVinylRotation(currentAngle + stopAngle, stopDuration, Clutter.AnimationMode.EASE_OUT_QUAD, () => {
                if (this._vinyl) {
                    this._vinyl.rotation_angle_z = (this._vinyl.rotation_angle_z || 0) % 360;
                }
            });
        }


        _computeMinControlsWidth() {
            let controlsRow = null;
            if (this._centerContent) {
                controlsRow = this._centerContent.get_children().find(c => c.style_class === 'controls-row');
            }
            if (!controlsRow && this._mainPage) {
                controlsRow = this._mainPage.get_children().find(c => c.style_class === 'controls-row');
            }

            if (controlsRow) {
                let [, natW] = controlsRow.get_preferred_width(-1);
                if (natW > 0) return Math.ceil(natW) + 40;
            }

            const SEC = 36, PRI = 48, GAP = 20;
            let visCount = 3;
            let widthSum = PRI * 3;

            const showShufLoop = this._settings.get_boolean('show-shuffle-loop');
            if (showShufLoop) { visCount += 2; widthSum += SEC * 2; }

            const customEnabled = this._settings.get_boolean('enable-custom-buttons');
            const a1 = this._settings.get_string('custom-button-1');
            const a2 = this._settings.get_string('custom-button-2');
            if (customEnabled && a1 && a1 !== 'none') { visCount++; widthSum += SEC; }
            if (customEnabled && a2 && a2 !== 'none') { visCount++; widthSum += SEC; }

            return widthSum + (visCount - 1) * GAP + 40;
        }

        animateResize(immediate = false, onFinished = null) {
            if (!this._box || !this._controller) {
                if (onFinished) onFinished();
                return;
            }
            if (!this._pill || !this._controller._pills().includes(this._pill)) {
                this._pill = this._controller._getAnchorPill();
            }
            if (!this._pill) {
                if (onFinished) onFinished();
                return;
            }
            if (this._currentSubPage) {
                if (onFinished) onFinished();
                return;
            }

            if (this._resizeDebounceId) {
                GLib.Source.remove(this._resizeDebounceId);
                this._resizeDebounceId = null;
            }

            const executeResize = () => {
                this._resizeDebounceId = null;
                if (!this._box) {
                    if (onFinished) onFinished();
                    return GLib.SOURCE_REMOVE;
                }

                let currentW = Math.round(this._box.width);
                let currentH = Math.round(this._box.height);
                let currentX = Math.round(this._box.x);
                let currentY = Math.round(this._box.y);

                let baseMinW = this._computeMinControlsWidth();

                let actualVisW = 0;
                if (this._settings.get_boolean('popup-show-visualizer') && this._settings.get_int('visualizer-style') !== 0) {
                    let bCount = this._settings.get_int('popup-visualizer-bars') || 10;
                    let bWidth = this._settings.get_int('popup-visualizer-bar-width') || 2;
                    actualVisW = bCount * (bWidth + 2) - 2;

                    if (this._visBin) {
                        this._visBin.set_width(-1);
                        this._visBin.show();
                    }
                } else {
                    if (this._visBin) {
                        this._visBin.hide();
                    }
                }
                if (this._vinylBin) this._vinylBin.set_width(100);

                let titleW = (this._titleLabel && this._titleLabel.visible)
                    ? this._titleLabel.getNaturalTextWidth()
                    : 0;
                let artistW = (this._artistLabel && this._artistLabel.visible)
                    ? this._artistLabel.getNaturalTextWidth()
                    : 0;
                let textW = Math.max(titleW, artistW);

                let showVinyl = this._settings.get_boolean('popup-show-vinyl') && this._vinylBin && this._vinylBin.visible;
                let vinylW = showVinyl ? 130 : 0;
                let visW = (actualVisW > 0) ? (actualVisW + 15) : 0;

                // 16px safety breathing room so text never gets truncated with ... due to rounding
                let topRowW = vinylW + textW + visW + 16;
                let minWLimit = Math.max(baseMinW, 320);

                if (this._playerSelectorBox && this._playerSelectorBox.visible && this._playerSelectorBox.get_parent() === this._middleRow) {
                    let selW = (this._playerSelectorBox.get_preferred_width(-1)[1] || 0) + 12;
                    topRowW += selW;
                    minWLimit += selW;
                }

                let pill = this._pill;
                if (!pill || (this._controller._pills && !this._controller._pills().includes(pill)) || !pill.get_parent()) {
                    if (onFinished) onFinished();
                    return GLib.SOURCE_REMOVE;
                }
                let monitor = Main.layoutManager.findMonitorForActor(pill);

                let maxWLimit = 600;
                if (monitor) {
                    maxWLimit = Math.min(600, monitor.width - 20);
                }

                let desiredW = topRowW + 40;
                let menuW;
                if (this._settings.get_boolean('popup-use-custom-width')) {
                    menuW = Math.max(this._settings.get_int('popup-custom-width'), minWLimit);
                } else {
                    menuW = Math.min(Math.max(desiredW, minWLimit), maxWLimit);
                }

                menuW = Math.round(menuW);

                if (!this._initialWidthSet) {
                    currentW = menuW;
                    this._initialWidthSet = true;
                } else if (!this._isOpening && currentW > 0 && Math.abs(menuW - currentW) < 3) {
                    menuW = currentW;
                }

                let [minH, natH] = this._box.get_preferred_height(menuW);
                let menuH = Math.ceil(natH > 0 ? natH : 260);

                if (currentW > 0) this._box.set_width(currentW);

                let [px, py] = pill.get_transformed_position();
                let [pw, ph] = pill.get_transformed_size();

                px = Math.round(px); py = Math.round(py);
                pw = Math.round(pw); ph = Math.round(ph);

                let targetX, targetY;
                let pivX = 0.5, pivY = 0.0;
                this._openOffsetX = 0;
                this._openOffsetY = -10;

                if (pill._isSidePanel) {
                    let isLeftEdge = (px < monitor.x + (monitor.width / 2));

                    targetY = Math.round(py + (ph / 2) - (menuH / 2));
                    if (targetY < monitor.y + 10) targetY = monitor.y + 10;
                    if (targetY + menuH > monitor.y + monitor.height - 10) targetY = monitor.y + monitor.height - menuH - 10;

                    if (isLeftEdge) {
                        targetX = Math.round(px + pw + 15);
                        pivX = 0.0;
                        this._openOffsetX = -10;
                    } else {
                        targetX = Math.round(px - menuW - 15);
                        pivX = 1.0;
                        this._openOffsetX = 10;
                    }
                    this._openOffsetY = 0;
                    pivY = menuH > 0 ? Math.max(0.08, Math.min(0.92, ((py + ph / 2) - targetY) / menuH)) : 0.5;

                    if (targetX < monitor.x + 10) targetX = monitor.x + 10;
                    if (targetX + menuW > monitor.x + monitor.width - 10) targetX = monitor.x + monitor.width - menuW - 10;

                } else {
                    let pillCenterX = px + (pw / 2);
                    let anchorCenterX = pillCenterX;

                    // When already open and live resizing, anchor to current popup center
                    // to prevent jitter while the dock/pill underneath animates its width.
                    if (!this._isOpening && currentW > 0 && currentX > 0) {
                        let curCenter = currentX + (currentW / 2);
                        if (Math.abs(curCenter - pillCenterX) < 120) {
                            anchorCenterX = curCenter;
                        }
                    }

                    targetX = Math.round(anchorCenterX - (menuW / 2));
                    if (targetX < monitor.x + 10) targetX = monitor.x + 10;
                    else if (targetX + menuW > monitor.x + monitor.width - 10) targetX = monitor.x + monitor.width - menuW - 10;

                    let isTopEdge = (py < monitor.y + (monitor.height / 2));
                    if (isTopEdge) {
                        targetY = Math.round(py + ph + 15);
                        pivY = 0.0;
                        this._openOffsetY = -10;
                    } else {
                        targetY = Math.round(py - menuH - 15);
                        pivY = 1.0;
                        this._openOffsetY = 10;
                    }
                    pivX = menuW > 0 ? Math.max(0.08, Math.min(0.92, (anchorCenterX - targetX) / menuW)) : 0.5;
                }

                let vOffset = this._settings.get_int('popup-vertical-offset') || 0;
                let hOffset = this._settings.get_int('popup-horizontal-offset') || 0;
                if (typeof vOffset !== 'number' || isNaN(vOffset)) vOffset = 0;
                if (typeof hOffset !== 'number' || isNaN(hOffset)) hOffset = 0;

                targetX += hOffset;
                targetY += vOffset;

                if (typeof targetX !== 'number' || isNaN(targetX)) targetX = monitor.x + 10;
                if (typeof targetY !== 'number' || isNaN(targetY)) targetY = monitor.y + 10;

                if (targetX < monitor.x + 10) targetX = monitor.x + 10;
                else if (targetX + menuW > monitor.x + monitor.width - 10) targetX = monitor.x + monitor.width - menuW - 10;

                if (targetY < monitor.y + 10) targetY = monitor.y + 10;
                else if (targetY + menuH > monitor.y + monitor.height - 10) targetY = monitor.y + monitor.height - menuH - 10;

                this._box.set_pivot_point(pivX, pivY);
                if (this._blurBackdrop) {
                    this._blurBackdrop.set_pivot_point(pivX, pivY);
                }

                let isCurrentlySafe = (currentX >= monitor.x + 10 && (currentX + menuW) <= (monitor.x + monitor.width - 10));

                if (!this._isOpening && menuW === currentW) {
                    if (isCurrentlySafe && Math.abs(targetX - currentX) < 4) targetX = currentX;
                    if (isCurrentlySafe && Math.abs(targetY - currentY) < 4) targetY = currentY;
                }

                if (!this._isOpening && currentW === menuW && currentH === menuH && currentX === targetX && currentY === targetY) {
                    if (onFinished) onFinished();
                    return GLib.SOURCE_REMOVE;
                }

                if (this._isOpening) {
                    this._box.set_position(targetX, targetY);
                    this._box.set_size(menuW, menuH);
                    this._isOpening = false;
                    if (onFinished) onFinished();
                    return GLib.SOURCE_REMOVE;
                }

                let finishCalled = false;
                const callFinish = () => {
                    if (finishCalled || !this._box) return;
                    finishCalled = true;
                    if (onFinished) onFinished();
                };

                ['width', 'height', 'x', 'y'].forEach(prop => this._box.remove_transition(prop));
                this._box.ease({
                    width: menuW,
                    height: menuH,
                    x: targetX,
                    y: targetY,
                    duration: 180,
                    mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                    onStopped: () => {
                        callFinish();
                    }
                });

                return GLib.SOURCE_REMOVE;
            };

            if (immediate) {
                executeResize();
            } else {
                this._resizeDebounceId = GLib.idle_add(GLib.PRIORITY_DEFAULT, executeResize);
            }
        }
    });
