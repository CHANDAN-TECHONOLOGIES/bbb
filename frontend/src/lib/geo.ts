// Device location helpers. Coordinates are stored locally and used for
// "near me" discovery — nothing is sent to the server unless the user
// explicitly shares it.
export interface GeoPos { lat: number; lng: number; at: number }

const KEY = "bizplatform_geo";

export function getSavedGeo(): GeoPos | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const g = JSON.parse(raw);
    // stale after 24h
    if (Date.now() - g.at > 24 * 3600 * 1000) return null;
    return g;
  } catch { return null; }
}

export function saveGeo(lat: number, lng: number) {
  localStorage.setItem(KEY, JSON.stringify({ lat, lng, at: Date.now() }));
}

export function clearGeo() { localStorage.removeItem(KEY); }

export function requestGeo(): Promise<GeoPos | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const g = { lat: pos.coords.latitude, lng: pos.coords.longitude, at: Date.now() };
        saveGeo(g.lat, g.lng);
        resolve(g);
      },
      () => resolve(getSavedGeo()),
      { timeout: 8000, maximumAge: 300000 },
    );
  });
}
