// Reads one channel of a saved "r,g,b" color. Only a missing or unreadable channel falls back to the default; a real 0 stays 0.
export function parseChannel(value, fallback) {
    const channel = parseInt(value);
    return isNaN(channel) ? fallback : channel;
}
