// Spotify playlist features (Web API): login, playlists, add/play, and the optional "Add to playlist" mouse-action menu.
// Optional Spotify playlist features (only active when the user enables a Spotify button).
//
// Setup: put your Spotify app's Client ID in
//   ~/.config/dynamic-music-pill/spotify.json  as  {"client_id": "..."}
// and register the redirect URI  http://127.0.0.1:8898/callback  in the app.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import { smartUnpack } from './utils.js';
import { PlaylistRanker } from './playlistRanker.js';

Gio._promisify(Soup.Session.prototype, 'send_and_read_async');

const API = 'https://api.spotify.com/v1';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const AUTH_URL = 'https://accounts.spotify.com/authorize';
const PORT = 8898;
const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = 'playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private user-library-modify user-library-read';
const CONFIG_DIR = GLib.build_filenamev([GLib.get_user_config_dir(), 'dynamic-music-pill']);
const CONFIG_FILE = GLib.build_filenamev([CONFIG_DIR, 'spotify.json']);
const PLAYLIST_CACHE_MS = 5 * 60 * 1000;

function formEncode(obj) {
    return Object.entries(obj).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

function randomString(len) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let s = '';
    for (let i = 0; i < len; i++) s += chars[GLib.random_int_range(0, chars.length)];
    return s;
}

function pkceChallenge(verifier) {
    const hex = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, verifier, -1);
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
    return GLib.base64_encode(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export class SpotifyPlaylistMenu {
    constructor(controller) {
        this._controller = controller;
        this._session = new Soup.Session({ timeout: 15 });
        this._config = {};
        this._configVersion = 0;
        this._cancellable = new Gio.Cancellable();
        this._saveChain = Promise.resolve();
        this._configMonitor = null;
        this._configMonitorChangedId = 0;
        this._configReady = this._loadConfigAsync();
        this._setupConfigMonitor();
        this._playlists = null;
        this._playlistsTime = 0;
        this._userId = null;
        this._menu = null;
        this._menuManager = null;
        this._server = null;
        this._authTimeoutId = null;
        this._deferStopTimeoutId = null;
        this._closeMenuIdleId = null;
        this._ranker = new PlaylistRanker((method, path) => this._api(method, path));
        this._settings = controller._settings;
        // The settings window's "Disconnect" button bumps this key.
        this._settings?.connectObject('changed::spotify-disconnect-request', () => this.logout(), this);
    }

    destroy() {
        this._settings?.disconnectObject(this);
        this._settings = null;
        if (this._configMonitor) {
            if (this._configMonitorChangedId) {
                this._configMonitor.disconnect(this._configMonitorChangedId);
                this._configMonitorChangedId = 0;
            }
            this._configMonitor.cancel();
            this._configMonitor = null;
        }
        if (this._cancellable) {
            this._cancellable.cancel();
            this._cancellable = null;
        }
        if (this._ranker) {
            this._ranker.destroy();
            this._ranker = null;
        }
        this._closeMenu();
        this._stopServer();
        if (this._session) {
            this._session.abort();
            this._session = null;
        }
        this._controller = null;
    }

    // ---------- config ----------

    _setupConfigMonitor() {
        try {
            const file = Gio.File.new_for_path(CONFIG_FILE);
            this._configMonitor = file.monitor_file(Gio.FileMonitorFlags.NONE, null);
            this._configMonitorChangedId = this._configMonitor.connect('changed', (_monitor, _f, _other, eventType) => {
                if (!this._session) return;
                if (eventType === Gio.FileMonitorEvent.CHANGES_DONE_HINT ||
                    eventType === Gio.FileMonitorEvent.CREATED ||
                    eventType === Gio.FileMonitorEvent.DELETED) {
                    this._loadConfigAsync().catch(() => {});
                }
            });
        } catch (e) {
            this._configMonitor = null;
        }
    }

    async _loadConfigAsync() {
        await this._saveChain;
        if (!this._session) return this._config;
        const file = Gio.File.new_for_path(CONFIG_FILE);
        const startVersion = this._configVersion;
        try {
            const contents = await new Promise((resolve, reject) => {
                file.load_contents_async(this._cancellable, (f, res) => {
                    try {
                        const [ok, data] = f.load_contents_finish(res);
                        resolve(ok ? data : null);
                    } catch (e) {
                        reject(e);
                    }
                });
            });
            if (!this._session || this._configVersion !== startVersion)
                return this._config;
            if (contents) {
                this._config = JSON.parse(new TextDecoder().decode(contents)) || {};
                return this._config;
            }
        } catch (e) {
            if (e instanceof GLib.Error && e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                return this._config;
            // missing or invalid file
        }
        if (this._session && this._configVersion === startVersion)
            this._config = {};
        return this._config;
    }

    _saveConfig() {
        const bytes = new GLib.Bytes(new TextEncoder().encode(JSON.stringify(this._config, null, 2)));
        this._saveChain = this._saveChain.then(async () => {
            try {
                GLib.mkdir_with_parents(CONFIG_DIR, 0o700);
                const file = Gio.File.new_for_path(CONFIG_FILE);
                await new Promise((resolve, reject) => {
                    file.replace_contents_bytes_async(
                        bytes,
                        null,
                        false,
                        Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION,
                        null,
                        (f, res) => {
                            try {
                                f.replace_contents_finish(res);
                                resolve();
                            } catch (e) {
                                reject(e);
                            }
                        }
                    );
                });
            } catch (e) {
                console.debug(`[Dynamic Music Pill] Spotify config save failed: ${e.message}`);
            }
        });
    }

    // ---------- current track ----------

    _currentTrack() {
        const player = this._controller?._getActivePlayer();
        if (!player || !player.Metadata) return null;
        const m = player.Metadata instanceof GLib.Variant ? player.Metadata.deep_unpack() : player.Metadata;
        let title = smartUnpack(m['xesam:title']) || '';
        let artist = smartUnpack(m['xesam:artist']);
        const artists = Array.isArray(artist) ? artist.filter(Boolean) : (artist ? [artist] : []);
        artist = artists.join(', ');
        const trackId = String(smartUnpack(m['mpris:trackid']) || '');
        const url = String(smartUnpack(m['xesam:url']) || '');

        let uri = null;
        let match = trackId.match(/(?:\/com\/spotify\/track\/|spotify:track:)([A-Za-z0-9]{22})/) ||
            url.match(/open\.spotify\.com\/track\/([A-Za-z0-9]{22})/);
        if (match) uri = `spotify:track:${match[1]}`;
        return { title, artist, artists, uri };
    }

    // Non-Spotify players (YouTube, etc.): look the song up on Spotify by title + artist.
    async _resolveUri(track) {
        if (track.uri) return track;
        let q = `track:${track.title}`;
        if (track.artist) q += ` artist:${track.artist.split(',')[0]}`;
        let res = await this._api('GET', `/search?type=track&limit=1&q=${encodeURIComponent(q)}`);
        let item = res?.tracks?.items?.[0];
        if (!item) {
            res = await this._api('GET', `/search?type=track&limit=1&q=${encodeURIComponent(`${track.title} ${track.artist}`)}`);
            item = res?.tracks?.items?.[0];
        }
        if (!item) throw new Error(`Couldn't find "${track.title}" on Spotify`);
        return { title: item.name, artist: (item.artists || []).map(a => a.name).join(', '), uri: item.uri, matched: true };
    }

    // ---------- HTTP ----------

    async _send(msg) {
        if (!this._session)
            throw new Error('Extension disabled');
        const bytes = await this._session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, null);
        const data = bytes.get_data();
        const text = data && data.length ? new TextDecoder().decode(data) : '';
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
        const retryAfter = parseInt(msg.get_response_headers().get_one('Retry-After') || '', 10) || 0;
        return { status: msg.get_status(), json, retryAfter };
    }

    async _tokenRequest(params) {
        const msg = Soup.Message.new('POST', TOKEN_URL);
        msg.set_request_body_from_bytes('application/x-www-form-urlencoded',
            new GLib.Bytes(new TextEncoder().encode(formEncode(params))));
        const { status, json } = await this._send(msg);
        if (status !== 200 || !json?.access_token)
            throw Object.assign(new Error(json?.error_description || json?.error || `Spotify login failed (HTTP ${status})`), { code: json?.error });
        this._config.access_token = json.access_token;
        this._config.expires_at = Date.now() + (json.expires_in - 60) * 1000;
        if (json.refresh_token) this._config.refresh_token = json.refresh_token;
        if (json.scope) this._config.scope = json.scope;
        this._configVersion++;
        this._saveConfig();
    }

    async _accessToken() {
        await this._configReady;
        if (this._config.access_token && Date.now() < (this._config.expires_at || 0))
            return this._config.access_token;
        if (!this._config.refresh_token) throw new Error('NOT_LOGGED_IN');
        // Spotify may replace the refresh token each time, so parallel callers must share one refresh.
        this._refreshing ??= this._tokenRequest({
            grant_type: 'refresh_token',
            refresh_token: this._config.refresh_token,
            client_id: this._config.client_id,
        }).finally(() => { this._refreshing = null; });
        try {
            await this._refreshing;
        } catch (e) {
            // Only a rejected login is final: offline, timeout or server errors must keep it.
            if (e.code !== 'invalid_grant') throw e;
            delete this._config.refresh_token;
            delete this._config.access_token;
            this._configVersion++;
            this._saveConfig();
            throw new Error('NOT_LOGGED_IN');
        }
        return this._config.access_token;
    }

    async _api(method, path, body = null, retried = false) {
        const token = await this._accessToken();
        const msg = Soup.Message.new(method, path.startsWith('http') ? path : API + path);
        msg.get_request_headers().append('Authorization', `Bearer ${token}`);
        if (body !== null) {
            msg.set_request_body_from_bytes('application/json',
                new GLib.Bytes(new TextEncoder().encode(JSON.stringify(body))));
        } else if (method === 'PUT' || method === 'POST') {
            msg.get_request_headers().set_content_length(0);
        }
        const { status, json, retryAfter } = await this._send(msg);
        if (status === 401 && !retried) {
            this._config.expires_at = 0;
            return this._api(method, path, body, true);
        }
        if (status === 429)
            throw Object.assign(new Error('Spotify says too many requests, try again in a bit'), { status, retryAfter });
        if (status < 200 || status >= 300)
            throw new Error(json?.error?.message || `Spotify error (HTTP ${status})`);
        return json;
    }

    async _getPlaylists(force = false) {
        if (!force && this._playlists && Date.now() - this._playlistsTime < PLAYLIST_CACHE_MS)
            return this._playlists;
        if (!this._userId) {
            const me = await this._api('GET', '/me');
            this._userId = me.id;
        }
        let all = [];
        let next = '/me/playlists?limit=50';
        while (next) {
            const page = await this._api('GET', next);
            all.push(...(page.items || []).filter(Boolean));
            next = page.next;
        }
        this._allPlaylists = all;
        this._playlists = all.filter(p => p.owner?.id === this._userId || p.collaborative);
        this._playlistsTime = Date.now();
        return this._playlists;
    }

    // ---------- login (OAuth PKCE via loopback) ----------

    async _startLogin() {
        await this._configReady;
        if (!this._session) return;
        if (!this._config.client_id) await this._loadConfigAsync(); // may have been set in Settings
        if (!this._session) return;
        if (!this._config.client_id) {
            Main.notify('Add to playlist', "Spotify isn't set up yet. Follow \"How to connect Spotify\" in Settings → Spotify.");
            try { this._controller?.openSettings(); } catch (e) { /* settings window unavailable */ }
            return;
        }
        this._stopServer();
        const verifier = randomString(64);
        const state = randomString(16);

        this._server = new Soup.Server({});
        this._server.add_handler('/callback', (server, msg, path, query) => {
            const q = query || {};
            const reply = (text) => {
                msg.set_status(200, null);
                msg.set_response('text/html; charset=utf-8', Soup.MemoryUse.COPY,
                    new TextEncoder().encode(`<!DOCTYPE html><html><body style="font-family:sans-serif;padding:3em"><h2>${text}</h2></body></html>`));
            };
            if (q.state !== state || !q.code) {
                reply('Spotify login failed. You can close this tab.');
                Main.notify('Add to playlist', `Spotify login failed${q.error ? `: ${q.error}` : ''}`);
                this._deferStopServer();
                return;
            }
            reply('Connected to Spotify! You can close this tab.');
            this._deferStopServer();
            this._tokenRequest({
                grant_type: 'authorization_code',
                code: q.code,
                redirect_uri: REDIRECT_URI,
                client_id: this._config.client_id,
                code_verifier: verifier,
            }).then(() => {
                this._userId = null;
                this._playlists = null;
                Main.notify('Add to playlist', 'Connected to Spotify.');
            }).catch(e => {
                if (this._session) Main.notify('Add to playlist', e.message);
            });
        });
        try {
            this._server.listen_local(PORT, Soup.ServerListenOptions.IPV4_ONLY);
        } catch (e) {
            this._server = null;
            Main.notify('Add to playlist', `Couldn't start login (port ${PORT} busy?): ${e.message}`);
            return;
        }
        // Give up waiting after 5 minutes.
        this._authTimeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 300, () => {
            this._authTimeoutId = null;
            this._stopServer();
            return GLib.SOURCE_REMOVE;
        });

        const url = `${AUTH_URL}?${formEncode({
            response_type: 'code',
            client_id: this._config.client_id,
            scope: SCOPES,
            redirect_uri: REDIRECT_URI,
            state,
            code_challenge_method: 'S256',
            code_challenge: pkceChallenge(verifier),
        })}`;
        Gio.AppInfo.launch_default_for_uri(url, null);
    }

    _deferStopServer() {
        // Let the response flush before shutting the server down.
        if (this._deferStopTimeoutId) {
            GLib.Source.remove(this._deferStopTimeoutId);
            this._deferStopTimeoutId = null;
        }
        this._deferStopTimeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
            this._deferStopTimeoutId = null;
            this._stopServer();
            return GLib.SOURCE_REMOVE;
        });
    }

    _stopServer() {
        if (this._authTimeoutId) {
            GLib.Source.remove(this._authTimeoutId);
            this._authTimeoutId = null;
        }
        if (this._deferStopTimeoutId) {
            GLib.Source.remove(this._deferStopTimeoutId);
            this._deferStopTimeoutId = null;
        }
        if (this._server) {
            Soup.Server.prototype.disconnect.call(this._server);
            this._server = null;
        }
    }

    async _logout() {
        await this._configReady;
        if (!this._session) return;
        const wasLoggedIn = !!this._config.refresh_token;
        // Re-read first: the settings window may have just changed the Client ID.
        await this._loadConfigAsync();
        if (!this._session) return;
        delete this._config.access_token;
        delete this._config.refresh_token;
        delete this._config.expires_at;
        this._configVersion++;
        if (this._config.client_id || Object.keys(this._config).length) this._saveConfig();
        this._userId = null;
        this._playlists = null;
        this._allPlaylists = null;
        if (wasLoggedIn) Main.notify('Add to playlist', 'Disconnected from Spotify');
    }

    // ---------- public API (used by the menu and the expanded player) ----------

    // 'no_client' | 'logged_out' | 'ok'
    get state() {
        if (!this._config.client_id) return 'no_client';
        if (!this._config.refresh_token) return 'logged_out';
        // New features need new permissions: ask to reconnect once if the saved login lacks any.
        const granted = new Set((this._config.scope || '').split(' '));
        if (!SCOPES.split(' ').every(sc => granted.has(sc))) return 'logged_out';
        return 'ok';
    }

    currentTrack() {
        return this._currentTrack();
    }

    startLogin() {
        this._startLogin().catch(e => {
            console.debug(`[Dynamic Music Pill] Spotify login start failed: ${e.message}`);
        });
    }

    logout() {
        this._logout().catch(e => {
            console.debug(`[Dynamic Music Pill] Spotify logout failed: ${e.message}`);
        });
    }

    // Resolves to the list of playlists the user can add to. Rejects with Error('NOT_LOGGED_IN') when needed.
    getPlaylists(force = false) {
        return this._getPlaylists(force);
    }

    // Every playlist in the library (yours + ones you follow), for playing.
    async getAllPlaylists(force = false) {
        await this._getPlaylists(force);
        return this._allPlaylists || [];
    }

    // Start a playlist in the Spotify app (MPRIS OpenUri). Opens Spotify if it isn't running.
    async playPlaylist(p) {
        const uri = p.uri || `spotify:playlist:${p.id}`;
        const ctrl = this._controller;
        const appBus = ctrl ? [...ctrl._proxies.keys()].find(b => b === 'org.mpris.MediaPlayer2.spotify') : null;
        if (appBus) {
            await new Promise((resolve, reject) => {
                ctrl._connection.call(appBus, '/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player', 'OpenUri',
                    new GLib.Variant('(s)', [uri]), null, Gio.DBusCallFlags.NONE, 5000, null,
                    (conn, res) => {
                        try {
                            conn.call_finish(res);
                            resolve();
                        } catch (e) {
                            reject(new Error(`Spotify couldn't open that playlist: ${e.message}`));
                        }
                    });
            });
            if (ctrl) ctrl._lastActionTime = Date.now();
            return;
        }
        Gio.AppInfo.launch_default_for_uri(uri, null);
    }

    // Names of your playlists (plus "Liked Songs") that already contain the track. [] if unknown.
    async playlistsContaining(track) {
        await this._configReady;
        if (!this._session || !this._ranker || !track?.uri || !this._config.refresh_token) return [];
        const playlists = await this._getPlaylists();
        if (!this._session || !this._ranker) return [];
        await this._ranker.refresh(playlists);
        if (!this._session || !this._ranker) return [];
        const { alreadyIn } = this._ranker.rank(playlists, track, track.uri);
        const names = playlists.filter(p => alreadyIn.has(p.id)).map(p => p.name || 'Untitled');
        try {
            const c = await this._api('GET', `/me/library/contains?uris=${encodeURIComponent(track.uri)}`);
            if (Array.isArray(c) && c[0] === true) names.unshift('Liked Songs');
        } catch (e) { /* login without user-library-read */ }
        return names;
    }

    // Resolves to { suggestions: [{playlist, reason}], alreadyIn: Set<playlistId>, liked: bool } for the track.
    async suggest(track, playlists = null) {
        playlists = playlists || await this._getPlaylists();
        if (!this._session || !this._ranker)
            return { suggestions: [], alreadyIn: new Set(), liked: false };
        await this._ranker.refresh(playlists);
        if (!this._session || !this._ranker)
            return { suggestions: [], alreadyIn: new Set(), liked: false };
        const result = this._ranker.rank(playlists, track, track.uri);
        if (this._settings && !this._settings.get_boolean('enable-playlist-suggestions'))
            result.suggestions = [];
        result.liked = false;
        if (track.uri) {
            try {
                const c = await this._api('GET', `/me/library/contains?uris=${encodeURIComponent(track.uri)}`);
                result.liked = Array.isArray(c) && c[0] === true;
            } catch (e) { /* older login without user-library-read: just don't mark it */ }
        }
        return result;
    }

    // target: 'liked' or a playlist object. Resolves to a short confirmation string; throws on failure.
    async addTrack(target, track = this._currentTrack()) {
        if (!track) throw new Error('Nothing is playing');
        try {
            const t = await this._resolveUri(track);
            if (target === 'liked') {
                await this._api('PUT', `/me/library?uris=${encodeURIComponent(t.uri)}`);
                return 'Added to Liked Songs';
            }
            await this._api('POST', `/playlists/${target.id}/items`, { uris: [t.uri] });
            this._ranker?.recordPick(track, target.id, t.uri);
            return `Added to ${target.name}${t.matched ? ` (matched: ${t.title} — ${t.artist})` : ''}`;
        } catch (e) {
            if (e.message === 'NOT_LOGGED_IN') {
                this.startLogin();
                throw new Error('Log in to Spotify in your browser, then try again');
            }
            throw e;
        }
    }

    // ---------- "Add to playlist" mouse-action menu ----------

    _closeMenu() {
        if (this._menu) {
            const menu = this._menu;
            this._menu = null;
            if (this._menuManager) this._menuManager.removeMenu(menu);
            menu.destroy();
        }
        // Destroying an open menu closes it first, which schedules this idle again
        if (this._closeMenuIdleId) {
            GLib.Source.remove(this._closeMenuIdleId);
            this._closeMenuIdleId = null;
        }
        this._menuManager = null;
    }

    _controlsItem(menu) {
        const item = new PopupMenu.PopupBaseMenuItem({ reactive: false, can_focus: false });
        const box = new St.BoxLayout({ x_expand: true, x_align: Clutter.ActorAlign.CENTER, style: 'spacing: 18px;' });
        const ctrl = this._controller;
        const player = ctrl?._getActivePlayer();
        const playing = player?.PlaybackStatus === 'Playing';
        const mk = (icon, fn, closeAfter = false) => {
            const b = new St.Button({
                style_class: 'button', can_focus: true,
                style: 'border-radius: 99px; padding: 8px; min-width: 0; min-height: 0;',
                child: new St.Icon({ icon_name: icon, icon_size: 18 }),
            });
            b.connect('clicked', () => {
                fn();
                if (closeAfter) menu.close();
            });
            box.add_child(b);
            return b;
        };
        mk('media-skip-backward-symbolic', () => ctrl?.previous());
        const pp = mk(playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic', () => {
            ctrl?.togglePlayback();
            pp.child.icon_name = pp.child.icon_name === 'media-playback-pause-symbolic'
                ? 'media-playback-start-symbolic' : 'media-playback-pause-symbolic';
        });
        mk('media-skip-forward-symbolic', () => {
            ctrl?.next();
            // Song changed: close so the next open shows the new title.
            menu.close();
        });
        item.add_child(box);
        return item;
    }

    _playlistRow(menu, label, icon, target, track) {
        const item = new PopupMenu.PopupImageMenuItem(label, icon);
        item.connect('activate', () => {
            this.addTrack(target, track)
                .then(msg => Main.notify(msg, `${track.title}${track.artist ? ` — ${track.artist}` : ''}`))
                .catch(e => {
                    if (this._session) Main.notify('Couldn\'t add song', e.message);
                });
        });
        return item;
    }

    open(sourceActor) {
        if (!sourceActor) return;
        if (this._menu) {
            this._closeMenu();
            return;
        }

        const menu = new PopupMenu.PopupMenu(sourceActor, 0.5, St.Side.TOP);
        Main.uiGroup.add_child(menu.actor);
        menu.actor.hide();
        this._menuManager = new PopupMenu.PopupMenuManager(sourceActor);
        this._menuManager.addMenu(menu);
        this._menu = menu;
        menu.connect('open-state-changed', (m, isOpen) => {
            if (!isOpen) {
                if (this._closeMenuIdleId) {
                    GLib.Source.remove(this._closeMenuIdleId);
                    this._closeMenuIdleId = null;
                }
                this._closeMenuIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                    this._closeMenuIdleId = null;
                    if (this._menu === m) this._closeMenu();
                    return GLib.SOURCE_REMOVE;
                });
            }
        });

        const track = this._currentTrack();
        menu.addMenuItem(this._controlsItem(menu));
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem(
            track ? `Add "${track.title.length > 34 ? `${track.title.slice(0, 33)}…` : track.title}" to` : 'Nothing playing'));

        const state = this.state;
        if (state !== 'ok') {
            menu.addAction(state === 'no_client' ? 'Set up Spotify…' : 'Connect Spotify…', () => this.startLogin());
        } else if (track) {
            menu.addMenuItem(this._playlistRow(menu, 'Liked Songs', 'emblem-favorite-symbolic', 'liked', track));

            // Playlists go in a scrollable section so long lists don't run off the screen.
            const section = new PopupMenu.PopupMenuSection();
            const scroll = new St.ScrollView({
                hscrollbar_policy: St.PolicyType.NEVER,
                vscrollbar_policy: St.PolicyType.AUTOMATIC,
                overlay_scrollbars: true,
                style: 'max-height: 320px;',
            });
            scroll.set_child(section.box);
            const holder = new PopupMenu.PopupMenuSection();
            holder.actor.add_child(scroll);
            menu.addMenuItem(holder);
            // Wire the inner section to the menu so clicking a row closes it.
            section._setParent(menu);
            menu.connect('open-state-changed', (m, isOpen) => isOpen ? section.open() : section.close());

            const loading = new PopupMenu.PopupMenuItem('Loading playlists…', { reactive: false });
            section.addMenuItem(loading);
            this._getPlaylists().then(playlists => {
                if (this._menu !== menu) return;
                loading.destroy();
                if (playlists.length === 0)
                    section.addMenuItem(new PopupMenu.PopupMenuItem('No playlists you can edit', { reactive: false }));
                const rows = new Map();
                for (const p of playlists) {
                    const row = this._playlistRow(menu, p.name || 'Untitled', 'view-list-symbolic', p, track);
                    rows.set(p.id, row);
                    section.addMenuItem(row);
                }
                return this.suggest(track, playlists).then(({ suggestions, alreadyIn }) => {
                    if (this._menu !== menu) return;
                    for (const id of alreadyIn) {
                        const row = rows.get(id);
                        if (!row) continue;
                        row.label.text += '  (already added)';
                        row.setOrnament(PopupMenu.Ornament.CHECK);
                        row.setSensitive(false);
                    }
                    suggestions.slice().reverse().forEach(sg => {
                        const row = this._playlistRow(menu, `${sg.playlist.name}  ·  ${sg.reason}`, 'starred-symbolic', sg.playlist, track);
                        section.addMenuItem(row, 0);
                    });
                }).catch(e => console.debug(`[Dynamic Music Pill] suggestions failed: ${e.message}`));
            }).catch(e => {
                if (this._menu !== menu) return;
                if (e.message === 'NOT_LOGGED_IN') {
                    loading.label.text = 'Login expired — click to reconnect';
                    loading.reactive = true;
                    loading.connect('activate', () => this.startLogin());
                } else {
                    loading.label.text = e.message;
                }
            });
        }

        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        menu.addAction('Open player', () => this._controller?.toggleMenu());
        if (state === 'ok') menu.addAction('Disconnect Spotify', () => this.logout());

        menu.open(true);
    }
}
