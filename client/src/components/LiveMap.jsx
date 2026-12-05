// Where visitors are: a circle per country sized by today's visits, with a
// pulsing dot where someone is browsing right now. Loaded as its own chunk.
import { CircleMarker, MapContainer, Marker, TileLayer, Tooltip } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { countryName, flag } from "../lib.js";
import { INK } from "../charts/scale.js";

// OpenStreetMap's free tiles (attribution required), as in TravelNest.
const TILES = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// Rough country centres, enough to place one circle per country.
const CENTRE = {
    IN: [22, 79], US: [39.8, -98.6], GB: [54, -2], AE: [24, 54], SG: [1.35, 103.8], DE: [51.2, 10.4], CA: [56.1, -106.3], AU: [-25.3, 133.8], NL: [52.1, 5.3], JP: [36.2, 138.3],
    FR: [46.2, 2.2], IT: [41.9, 12.6], ES: [40.5, -3.7], BR: [-14.2, -51.9], MX: [23.6, -102.6], CN: [35.9, 104.2], RU: [61.5, 105.3], ZA: [-30.6, 22.9], NG: [9.1, 8.7], KE: [0, 37.9],
    EG: [26.8, 30.8], SA: [23.9, 45.1], PK: [30.4, 69.3], BD: [23.7, 90.4], LK: [7.9, 80.8], NP: [28.4, 84.1], ID: [-0.8, 113.9], MY: [4.2, 102], TH: [15.9, 101], VN: [14.1, 108.3],
    PH: [12.9, 121.8], KR: [35.9, 127.8], TW: [23.7, 121], HK: [22.3, 114.2], NZ: [-40.9, 174.9], IE: [53.4, -8.2], SE: [60.1, 18.6], NO: [60.5, 8.5], DK: [56.3, 9.5], FI: [61.9, 25.7],
    PL: [51.9, 19.1], CH: [46.8, 8.2], AT: [47.5, 14.6], BE: [50.5, 4.5], PT: [39.4, -8.2], GR: [39.1, 21.8], TR: [39, 35.2], IL: [31, 34.9], AR: [-38.4, -63.6], CL: [-35.7, -71.5],
    CO: [4.6, -74.3], PE: [-9.2, -75], UA: [48.4, 31.2], CZ: [49.8, 15.5], RO: [45.9, 25], HU: [47.2, 19.5], QA: [25.4, 51.2], KW: [29.3, 47.5], OM: [21.5, 55.9], BH: [26.1, 50.6]
};

const pulse = L.divIcon({ className: "", html: '<span class="live-dot"><span></span></span>', iconSize: [18, 18], iconAnchor: [9, 9] });

export default function LiveMap({ countries }) {
    const max = Math.max(1, ...countries.map(c => c.today));
    const placed = countries.filter(c => CENTRE[c.country]);
    return (
        <MapContainer center={[20, 45]} zoom={2} minZoom={1} maxZoom={6} scrollWheelZoom={false} worldCopyJump className="h-full w-full">
            <TileLayer url={TILES} attribution={ATTRIBUTION} />
            {placed.map(c => (
                <CircleMarker key={c.country} center={CENTRE[c.country]} radius={6 + 22 * Math.sqrt(c.today / max)} pathOptions={{ color: INK.bar, weight: 1.5, fillColor: INK.bar, fillOpacity: 0.22 }}>
                    <Tooltip>
                        {flag(c.country)} {countryName(c.country)} · {c.today} {c.today === 1 ? "visit" : "visits"} today
                        {c.now ? ` · ${c.now} in the last 30 min` : ""}
                    </Tooltip>
                </CircleMarker>
            ))}
            {placed
                .filter(c => c.now > 0)
                .map(c => (
                    <Marker key={`now-${c.country}`} position={CENTRE[c.country]} icon={pulse} title={`${countryName(c.country)}: browsing now`} />
                ))}
        </MapContainer>
    );
}
