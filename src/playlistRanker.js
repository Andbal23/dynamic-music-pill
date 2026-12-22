// Suggests which playlist the current song belongs in.
// Playlist suggestions for the optional Spotify "Add to Playlist" page.
//
// Signals:
//   1. Artist overlap: how many songs by the same artist(s) each playlist already has.
//   2. Your own habits: which playlist you picked before for this artist.
// Also reports playlists that already contain the song.
//
// Playlist contents are cached on disk and only re-downloaded when Spotify's
// snapshot_id for that playlist changes.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const CACHE_DIR = GLib.build_filenamev([GLib.get_user_cache_dir(), 'dynamic-music-pill']);
const CACHE_FILE = GLib.build_filenamev([CACHE_DIR, 'playlist-index.json']);
const CACHE_VERSION = 1;
const DEFAULT_RETRY_SECONDS = 60;

const norm = s => (s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

// Prefer the player's artist list (Spotify sends one entry per artist, so names with commas
// like "Tyler, the Creator" stay intact). Fall back to splitting "A feat. B" / "A & B" strings.
function trackArtists(track) {
    if (Array.isArray(track.artists) && track.artists.length)
        return track.artists.map(norm).filter(Boolean);
    return (track.artist || '')
        .split(/\s+(?:&|feat\.?|ft\.?|x|with)\s+/i)
        .map(norm)
        .filter(Boolean);
}

export class PlaylistRanker {
    // api: async (method, path) => json   (same as SpotifyPlaylistMenu._api)
    constructor(api) {
        this._api = api;
        this._cache = this._load();
        this._building = null;
        this._retryAt = 0;
    }

    _load() {
        try {
            const [ok, contents] = GLib.file_get_contents(CACHE_FILE);
            if (ok) {
                const c = JSON.parse(new TextDecoder().decode(contents));
                if (c.version === CACHE_VERSION) return c;
            }
        } catch (e) { /* no cache yet */ }
        return { version: CACHE_VERSION, playlists: {}, history: {} };
    }

    _save() {
        try {
            GLib.mkdir_with_parents(CACHE_DIR, 0o700);
            GLib.file_set_contents_full(CACHE_FILE, JSON.stringify(this._cache),
                GLib.FileSetContentsFlags.CONSISTENT, 0o600);
        } catch (e) {
            console.debug(`[Dynamic Music Pill] playlist index save failed: ${e.message}`);
        }
    }

    async _fetchPlaylist(p) {
        const artists = {};
        const uris = [];
        let next = `/playlists/${p.id}/items?limit=50`;
        while (next) {
            const page = await this._api('GET', next);
            for (const entry of page?.items || []) {
                const t = entry?.item ?? entry?.track;
                if (!t || t.type === 'episode') continue;
                if (t.uri) uris.push(t.uri);
                for (const a of t.artists || []) {
                    const n = norm(a.name);
                    if (n) artists[n] = (artists[n] || 0) + 1;
                }
            }
            next = page?.next || null;
        }
        return { snapshot: p.snapshot_id, name: p.name, total: uris.length, artists, uris };
    }

    // Bring the on-disk index up to date with the given playlists (sequential, to be gentle on rate limits).
    async refresh(playlists) {
        if (this._building) return this._building;
        if (Date.now() < this._retryAt) return;
        this._building = (async () => {
            let changed = false;
            const keep = new Set(playlists.map(p => p.id));
            for (const id of Object.keys(this._cache.playlists)) {
                if (!keep.has(id)) { delete this._cache.playlists[id]; changed = true; }
            }
            for (const p of playlists) {
                const cached = this._cache.playlists[p.id];
                if (cached && cached.snapshot && cached.snapshot === p.snapshot_id) continue;
                try {
                    this._cache.playlists[p.id] = await this._fetchPlaylist(p);
                    changed = true;
                } catch (e) {
                    if (e.message === 'NOT_LOGGED_IN') throw e;
                    if (e instanceof GLib.Error && e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) return;
                    if (e.status === 429) {
                        this._retryAt = Date.now() + (e.retryAfter || DEFAULT_RETRY_SECONDS) * 1000;
                        break;
                    }
                    console.debug(`[Dynamic Music Pill] couldn't index playlist ${p.name}: ${e.message}`);
                }
            }
            if (changed) this._save();
        })().finally(() => { this._building = null; });
        return this._building;
    }

    // Returns [{ playlist, score, reason, alreadyIn }] sorted best-first, for playlists worth suggesting,
    // plus a Set of playlist ids that already contain the track.
    rank(playlists, track, uri = null) {
        const artists = trackArtists(track);
        const histForArtists = artists.map(a => this._cache.history[a] || {});
        const results = [];
        const alreadyIn = new Set();

        for (const p of playlists) {
            const idx = this._cache.playlists[p.id];
            if (!idx) continue;
            if (uri && idx.uris.includes(uri)) { alreadyIn.add(p.id); continue; }

            let sameArtist = 0;
            for (const a of artists) sameArtist += idx.artists[a] || 0;
            let picked = 0;
            for (const h of histForArtists) picked += h[p.id] || 0;

            if (sameArtist === 0 && picked === 0) continue;
            // Raw matches matter most; share-of-playlist breaks ties between big and small playlists;
            // past picks are a strong hint.
            const share = idx.total ? sameArtist / idx.total : 0;
            const score = sameArtist + share * 10 + picked * 3;

            let reason;
            const who = (Array.isArray(track.artists) && track.artists[0]) || track.artist || 'this artist';
            if (sameArtist > 0)
                reason = `${sameArtist} song${sameArtist === 1 ? '' : 's'} by ${who}`;
            else
                reason = `you added ${who} here before`;
            results.push({ playlist: p, score, reason });
        }
        results.sort((a, b) => b.score - a.score);
        return { suggestions: results.slice(0, 3), alreadyIn };
    }

    // Remember the user's choice so future suggestions learn from it.
    recordPick(track, playlistId, uri = null) {
        for (const a of trackArtists(track)) {
            const h = this._cache.history[a] || (this._cache.history[a] = {});
            h[playlistId] = (h[playlistId] || 0) + 1;
        }
        const idx = this._cache.playlists[playlistId];
        if (idx && uri && !idx.uris.includes(uri)) {
            idx.uris.push(uri);
            idx.total++;
            for (const a of trackArtists(track)) idx.artists[a] = (idx.artists[a] || 0) + 1;
            // Our add changes Spotify's snapshot_id; clear ours so the next refresh re-syncs this playlist.
            idx.snapshot = null;
        }
        this._save();
    }
}
