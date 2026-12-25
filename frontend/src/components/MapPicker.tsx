import { useEffect, useState } from "react";
import { MapContainer, TileLayer, Marker, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { api } from "../lib/api";
import { Field } from "./ui";

// Fix default marker icons under bundlers
const icon = L.icon({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

function ClickHandler({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

export default function MapPicker({ lat, lng, onChange, onGeocode }: {
  lat: number | null; lng: number | null;
  onChange: (lat: number | null, lng: number | null) => void;
  onGeocode?: (label: string, lat: number, lng: number, extra?: any) => void;
}) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const center: [number, number] = lat && lng ? [lat, lng] : [20.5937, 78.9629]; // India default

  const search = async () => {
    if (!query.trim()) return;
    const res = await api<any[]>(`/api/people/geo/search?q=${encodeURIComponent(query)}`);
    setSuggestions(res);
  };

  const pickSuggestion = (s: any) => {
    onChange(s.lat, s.lng);
    onGeocode?.(s.label, s.lat, s.lng, s);
    setSuggestions([]);
  };

  const useMyLocation = () => {
    navigator.geolocation?.getCurrentPosition((pos) => {
      onChange(pos.coords.latitude, pos.coords.longitude);
      onGeocode?.("Current location", pos.coords.latitude, pos.coords.longitude);
    });
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input className="input" placeholder="Search address…" value={query}
          onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), search())} />
        <button type="button" className="btn-secondary whitespace-nowrap" onClick={search}>Find</button>
        <button type="button" className="btn-secondary whitespace-nowrap" onClick={useMyLocation}>📍 Me</button>
      </div>
      {suggestions.length > 0 && (
        <div className="card max-h-40 overflow-y-auto">
          {suggestions.map((s, i) => (
            <button key={i} type="button" onClick={() => pickSuggestion(s)}
              className="block w-full px-3 py-2 text-left text-xs hover:bg-slate-50">
              {s.label}
            </button>
          ))}
        </div>
      )}
      <div className="h-64 overflow-hidden rounded-lg border">
        <MapContainer center={center} zoom={lat && lng ? 15 : 5} style={{ height: "100%", width: "100%" }}>
          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
          <ClickHandler onPick={(la, ln) => onChange(la, ln)} />
          {lat && lng && <Marker position={[lat, lng]} icon={icon} />}
        </MapContainer>
      </div>
      <p className="text-xs text-slate-400">
        {lat && lng ? `📍 ${lat.toFixed(5)}, ${lng.toFixed(5)} — click map to move pin` : "Search an address or click the map to drop a pin"}
      </p>
    </div>
  );
}
