import { useCallback, useEffect, useId, useState, type ChangeEvent } from "react";
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";

interface LocationPickerProps {
  label: string;
  query: string;
  latitude: number | null;
  longitude: number | null;
  onQueryChange: (value: string) => void;
  onCoordinatesChange: (lat: number | null, lng: number | null) => void;
  appearance?: "light" | "dark";
  className?: string;
}

interface Coordinates {
  lat: number;
  lng: number;
}

interface PhotonFeature {
  geometry: {
    coordinates: [number, number];
  };
  properties: {
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    city?: string;
    state?: string;
    country?: string;
  };
}

const DEFAULT_SEARCH_BIAS = { lat: 28.6139, lng: 77.209 };

const isPhotonFeature = (value: unknown): value is PhotonFeature => {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const feature = value as {
    geometry?: { coordinates?: unknown };
    properties?: unknown;
  };
  const coordinates = feature.geometry?.coordinates;

  return (
    Array.isArray(coordinates) &&
    typeof coordinates[0] === "number" &&
    Number.isFinite(coordinates[0]) &&
    typeof coordinates[1] === "number" &&
    Number.isFinite(coordinates[1]) &&
    typeof feature.properties === "object" &&
    feature.properties !== null
  );
};

const getPlaceLabel = (feature: PhotonFeature) => {
  const { properties } = feature;
  const street = [properties.housenumber, properties.street].filter(Boolean).join(" ");
  const parts = [properties.name, street, properties.district, properties.city, properties.state, properties.country]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));

  return [...new Set(parts)].join(", ");
};

const searchPlaces = async (
  query: string,
  position: Coordinates,
  signal?: AbortSignal
): Promise<PhotonFeature[]> => {
  const searchUrl = new URL("https://photon.komoot.io/api/");
  searchUrl.searchParams.set("q", query);
  searchUrl.searchParams.set("limit", "5");
  searchUrl.searchParams.set("lang", "en");
  searchUrl.searchParams.set("lat", String(position.lat));
  searchUrl.searchParams.set("lon", String(position.lng));
  searchUrl.searchParams.set("zoom", "13");
  searchUrl.searchParams.set("location_bias_scale", "0.1");

  const response = await fetch(searchUrl, { signal });
  if (!response.ok) {
    throw new Error("Place suggestions are temporarily unavailable.");
  }

  const data: unknown = await response.json();
  if (typeof data !== "object" || data === null || !("features" in data) || !Array.isArray(data.features)) {
    return [];
  }

  const seenLabels = new Set<string>();
  return data.features.filter(isPhotonFeature).filter((feature) => {
    const label = getPlaceLabel(feature).toLocaleLowerCase();
    if (!label || seenLabels.has(label)) {
      return false;
    }

    seenLabels.add(label);
    return true;
  });
};

const MapViewport = ({ center, zoom }: { center: Coordinates; zoom: number }) => {
  const map = useMap();

  useEffect(() => {
    map.setView(center, zoom);
  }, [center, map, zoom]);

  return null;
};

const MapClickHandler = ({ onSelect }: { onSelect: (coordinates: Coordinates) => void }) => {
  useMapEvents({
    click: (event) => onSelect({ lat: event.latlng.lat, lng: event.latlng.lng }),
  });

  return null;
};

const LocationPicker = ({
  label,
  query,
  latitude,
  longitude,
  onQueryChange,
  onCoordinatesChange,
  appearance = "light",
  className = "",
}: LocationPickerProps) => {
  const inputId = useId();
  const [position, setPosition] = useState<Coordinates>({
    lat: latitude ?? 20.5937,
    lng: longitude ?? 78.9629,
  });
  const [zoom, setZoom] = useState(latitude !== null && longitude !== null ? 15 : 6);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [suggestions, setSuggestions] = useState<PhotonFeature[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null);
  const isDarkAppearance = appearance === "dark";
  const searchPosition =
    latitude !== null && longitude !== null ? position : DEFAULT_SEARCH_BIAS;

  useEffect(() => {
    if (latitude !== null && longitude !== null) {
      setPosition({ lat: latitude, lng: longitude });
      setZoom(15);
    }
  }, [latitude, longitude]);

  useEffect(() => {
    const address = query.trim();
    if (!suggestionsOpen || address.length < 3) {
      setSuggestions([]);
      setSuggestionsLoading(false);
      setSuggestionsError(null);
      return;
    }

    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      setSuggestionsLoading(true);
      setSuggestionsError(null);
      void searchPlaces(address, searchPosition, controller.signal)
        .then(setSuggestions)
        .catch((searchError: unknown) => {
          if (!controller.signal.aborted) {
            setSuggestions([]);
            setSuggestionsError(
              searchError instanceof Error
                ? searchError.message
                : "Place suggestions are temporarily unavailable."
            );
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setSuggestionsLoading(false);
          }
        });
    }, 300);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [position, query, suggestionsOpen, searchPosition]);

  const selectPosition = useCallback(
    (coordinates: Coordinates, description?: string) => {
      setPosition(coordinates);
      setZoom(15);
      onCoordinatesChange(coordinates.lat, coordinates.lng);
      onQueryChange(description ?? `Selected coordinates (${coordinates.lat.toFixed(5)}, ${coordinates.lng.toFixed(5)})`);
      setSuggestionsOpen(false);
      setSuggestions([]);
      setError(null);
    },
    [onCoordinatesChange, onQueryChange]
  );

  const handleSearch = async () => {
    const address = query.trim();
    if (!address) {
      setError("Enter a location and try again.");
      return;
    }

    setSearching(true);
    setError(null);

    try {
      const results = await searchPlaces(address, searchPosition);
      if (results.length === 0) {
        setError("Address not found. Try another search term or select a point on the map.");
        return;
      }

      if (results.length === 1) {
        handleSuggestionSelect(results[0]);
      } else {
        setSuggestions(results);
        setSuggestionsOpen(true);
      }
    } catch (searchError) {
      setError(
        searchError instanceof Error
          ? searchError.message
          : "Location search failed. Try again later."
      );
    } finally {
      setSearching(false);
    }
  };

  const handleSuggestionSelect = (feature: PhotonFeature) => {
    const [lng, lat] = feature.geometry.coordinates;
    selectPosition({ lat, lng }, getPlaceLabel(feature));
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setError("Location access is not supported by this browser.");
      return;
    }

    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        selectPosition(
          { lat: coords.latitude, lng: coords.longitude },
          `Current location (${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)})`
        );
        setLocating(false);
      },
      () => {
        setError("Unable to access your location. Allow location access or select a point on the map.");
        setLocating(false);
      },
      { timeout: 10000 }
    );
  };

  return (
    <div className={`space-y-4 ${className}`}>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <label htmlFor={inputId} className={`text-sm font-semibold ${isDarkAppearance ? "text-slate-100" : "text-slate-700"}`}>{label}</label>
          <span className={`text-xs ${isDarkAppearance ? "text-slate-300" : "text-slate-500"}`}>Search an address or select a point on the map.</span>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <input
              id={inputId}
              type="text"
              value={query}
              onFocus={() => setSuggestionsOpen(true)}
              onChange={(event: ChangeEvent<HTMLInputElement>) => {
                setError(null);
                setSuggestionsError(null);
                setSuggestionsOpen(true);
                onQueryChange(event.target.value);
                onCoordinatesChange(null, null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setSuggestionsOpen(false);
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  if (suggestionsOpen && suggestions.length > 0) {
                    handleSuggestionSelect(suggestions[0]);
                  } else {
                    void handleSearch();
                  }
                }
              }}
              placeholder="Search address or landmark"
              aria-autocomplete="list"
              aria-controls={`${inputId}-suggestions`}
              aria-expanded={suggestionsOpen && query.trim().length >= 3}
              className="w-full rounded-3xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
            {suggestionsOpen && query.trim().length >= 3 && (
              <div
                id={`${inputId}-suggestions`}
                role="listbox"
                className="absolute left-0 right-0 top-full z-[1000] mt-1 max-h-60 overflow-y-auto rounded-2xl border border-slate-200 bg-white py-1 text-slate-900 shadow-xl"
              >
                {suggestionsLoading ? (
                  <p className="px-4 py-3 text-sm text-slate-500">Searching places...</p>
                ) : suggestionsError ? (
                  <p role="status" className="px-4 py-3 text-sm text-slate-600">{suggestionsError}</p>
                ) : suggestions.length > 0 ? (
                  suggestions.map((feature, index) => (
                    <button
                      key={`${getPlaceLabel(feature)}-${index}`}
                      type="button"
                      role="option"
                      aria-selected={false}
                      onClick={() => handleSuggestionSelect(feature)}
                      className="block w-full px-4 py-3 text-left text-sm hover:bg-blue-50 focus:bg-blue-50 focus:outline-none"
                    >
                      {getPlaceLabel(feature)}
                    </button>
                  ))
                ) : (
                  <p className="px-4 py-3 text-sm text-slate-500">No matching places found.</p>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleSearch()}
            disabled={searching}
            className="rounded-3xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60"
          >
            {searching ? "Searching..." : "Search"}
          </button>
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={locating}
            className="rounded-3xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
          >
            {locating ? "Locating..." : "Use my location"}
          </button>
        </div>
      </div>

      <div className="grid gap-3 text-sm text-slate-600 sm:grid-cols-2">
        <div className="rounded-3xl border border-slate-200 bg-slate-50 p-3">
          <div className="font-semibold">Latitude</div>
          <div>{latitude !== null ? latitude.toFixed(6) : "Not selected"}</div>
        </div>
        <div className="rounded-3xl border border-slate-200 bg-slate-50 p-3">
          <div className="font-semibold">Longitude</div>
          <div>{longitude !== null ? longitude.toFixed(6) : "Not selected"}</div>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-3xl border border-slate-300 bg-slate-100">
        <MapContainer center={position} zoom={zoom} scrollWheelZoom style={{ height: 500, width: "100%" }}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapViewport center={position} zoom={zoom} />
          <MapClickHandler onSelect={(coordinates) => selectPosition(coordinates)} />
          <CircleMarker
            center={position}
            radius={9}
            pathOptions={{ color: "#ffffff", fillColor: "#2563eb", fillOpacity: 1, weight: 3 }}
          />
        </MapContainer>
      </div>
      <p className="text-xs text-slate-500">
        Map data &copy; OpenStreetMap contributors. Place search is provided by Photon.
      </p>
    </div>
  );
};

export default LocationPicker;
