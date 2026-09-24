const zonePalette = [
  { color: "#ef6c4d", fillColor: "#f9b5a4" },
  { color: "#1976d2", fillColor: "#90caf9" },
  { color: "#7b1fa2", fillColor: "#d1a7e8" },
  { color: "#00897b", fillColor: "#80cbc4" },
  { color: "#c77d00", fillColor: "#ffd166" },
  { color: "#5e803f", fillColor: "#b8d99a" },
];

export function zonePathStyle(index: number, active = false) {
  const color = zonePalette[index % zonePalette.length];
  return { ...color, fillOpacity: active ? 0.46 : 0.3, weight: active ? 4 : 2, dashArray: active ? undefined : "4 4" };
}

export const farmPathStyle = { color: "#184b34", fillColor: "#9cc98a", fillOpacity: 0.17, weight: 3, dashArray: "6 6" };
export const draftPathStyle = { color: "#d97706", fillColor: "#f6c66d", fillOpacity: 0.28, weight: 3, dashArray: "6 6" };
