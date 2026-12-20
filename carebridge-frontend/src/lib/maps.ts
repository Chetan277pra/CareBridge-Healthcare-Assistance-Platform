interface Coordinates {
  lat: number;
  lng: number;
}

export const createOpenStreetMapDirectionsUrl = (waypoints: Coordinates[]) => {
  const route = waypoints
    .map(({ lat, lng }) => `${lat},${lng}`)
    .join(";");

  return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${encodeURIComponent(route)}`;
};
