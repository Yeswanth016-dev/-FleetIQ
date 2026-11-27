export interface HyderabadSpot {
  name: string;
  lat: number;
  lng: number;
  zone: string;
}

export const HYDERABAD_CENTER: [number, number] = [17.4126, 78.4482];

export const HYDERABAD_DEPOTS: HyderabadSpot[] = [
  { name: "Central Warehouse (Nampally / Abids)", lat: 17.385, lng: 78.4867, zone: "Central" },
  { name: "HITEC City West Hub (Gachibowli)", lat: 17.445, lng: 78.4067, zone: "West IT Corridor" },
  { name: "Uppal Industrial East Hub", lat: 17.345, lng: 78.5567, zone: "East" },
  { name: "Kukatpally North Logistics Park", lat: 17.4948, lng: 78.3996, zone: "North" },
];

export const HYDERABAD_ZONES: HyderabadSpot[] = [
  { name: "Gachibowli Financial District", lat: 17.4401, lng: 78.3489, zone: "West" },
  { name: "Madhapur Cyber Towers", lat: 17.4483, lng: 78.3915, zone: "West" },
  { name: "Kukatpally Housing Board", lat: 17.4849, lng: 78.4138, zone: "North-West" },
  { name: "Secunderabad Clock Tower", lat: 17.4399, lng: 78.4983, zone: "North-East" },
  { name: "Uppal Ring Road", lat: 17.4058, lng: 78.5591, zone: "East" },
  { name: "LB Nagar Cross Roads", lat: 17.3457, lng: 78.5522, zone: "South-East" },
  { name: "Banjara Hills Road No. 12", lat: 17.4156, lng: 78.4347, zone: "Central" },
  { name: "Begumpet Airport Hub", lat: 17.4436, lng: 78.4611, zone: "Central-North" },
  { name: "Dilsukhnagar Metro", lat: 17.3688, lng: 78.5247, zone: "South-East" },
  { name: "Miyapur X Roads", lat: 17.4969, lng: 78.3614, zone: "North-West" },
  { name: "Charminar Old City", lat: 17.3616, lng: 78.4747, zone: "South" },
  { name: "Mehdipatnam Rythu Bazaar", lat: 17.395, lng: 78.4395, zone: "South-West" },
  { name: "Hitec City Mindspace", lat: 17.4435, lng: 78.3772, zone: "West" },
  { name: "Kondapur Botanical Garden", lat: 17.4622, lng: 78.3568, zone: "West" },
  { name: "Ameerpet Metro Interchange", lat: 17.4375, lng: 78.4482, zone: "Central" },
];

export const VIZAG_ZONES: HyderabadSpot[] = [
  { name: "Gajuwaka Industrial Estate", lat: 17.6904, lng: 83.2096, zone: "South-West" },
  { name: "NAD X Roads Junction", lat: 17.7445, lng: 83.2314, zone: "West" },
  { name: "Dwaraka Nagar Bus Complex", lat: 17.7289, lng: 83.3065, zone: "Central" },
  { name: "MVP Colony Sector 4", lat: 17.7442, lng: 83.3372, zone: "Central-East" },
  { name: "RK Beach Road", lat: 17.7143, lng: 83.3236, zone: "Coastal" },
  { name: "Madhurawada IT SEZ", lat: 17.8129, lng: 83.3568, zone: "North" },
  { name: "Rushikonda Beach Hub", lat: 17.7825, lng: 83.3852, zone: "North-East" },
  { name: "Pendurthi Market Yard", lat: 17.7985, lng: 83.2099, zone: "North-West" },
  { name: "Seethammadhara North", lat: 17.7420, lng: 83.3144, zone: "Central" },
  { name: "Siripuram Junction", lat: 17.7215, lng: 83.3168, zone: "Central" },
  { name: "Gopalapatnam Depot", lat: 17.7495, lng: 83.2250, zone: "West" },
  { name: "Simhachalam Foothills", lat: 17.7663, lng: 83.2504, zone: "North-West" },
  { name: "Scindia Naval Dockyard", lat: 17.6852, lng: 83.2681, zone: "Port" },
  { name: "Anakapalle NH16 Corridor", lat: 17.6896, lng: 83.0038, zone: "South-West" },
  { name: "Bheemili Coastal Road", lat: 17.8902, lng: 83.4526, zone: "North-East" },
];

export const ROUTE_PALETTE = [
  "#2563EB", // Cobalt Blue
  "#059669", // Emerald
  "#7C3AED", // Violet
  "#D97706", // Amber
  "#DB2777", // Rose
  "#0891B2", // Cyan
  "#4F46E5", // Indigo
  "#EA580C", // Orange
  "#0D9488", // Teal
  "#9333EA", // Purple
];

export function formatCurrency(amount: number | null | undefined, currency = "INR"): string {
  if (amount == null || Number.isNaN(amount)) return "—";
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}
