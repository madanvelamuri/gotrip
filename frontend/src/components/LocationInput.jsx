import { useState, useRef, useEffect } from "react";
import axios from "axios";

// Fallback popular locations to ensure instant suggestions if Nominatim rate-limits (429)
const POPULAR_LOCATIONS = [
  "Bengaluru, Karnataka, India",
  "Chennai, Tamil Nadu, India",
  "Hyderabad, Telangana, India",
  "Mumbai, Maharashtra, India",
  "New Delhi, Delhi, India",
  "Pune, Maharashtra, India",
  "Kolkata, West Bengal, India",
  "Mysuru, Karnataka, India",
  "Mangaluru, Karnataka, India",
  "Hubballi, Karnataka, India",
  "Tumakuru, Karnataka, India",
  "Tirupati, Andhra Pradesh, India",
  "Vijayawada, Andhra Pradesh, India",
  "Visakhapatnam, Andhra Pradesh, India",
  "Coimbatore, Tamil Nadu, India",
  "Madurai, Tamil Nadu, India",
  "Kochi, Kerala, India",
  "Thiruvananthapuram, Kerala, India",
  "Goa, India",
  "Nellore, Andhra Pradesh, India",
  "Hosur, Krishnagiri, Tamil Nadu, India",
  "Kavali, Sri Potti Sriramulu Nellore, Andhra Pradesh, India"
];

function getLocalSuggestions(query) {
  const normalized = query.trim().toLowerCase();
  const matches = POPULAR_LOCATIONS.filter((location) => location.toLowerCase().includes(normalized));
  return matches.length ? matches.slice(0, 5) : [`${query.trim()}, India`];
}

export default function LocationInput({ 
  label, 
  value, 
  onChange, 
  placeholder, 
  currentLocationOnly = false, 
  showCurrentLocation = true 
}) {
  const [query, setQuery] = useState(value || "");
  const [isOpen, setIsOpen] = useState(false);
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [onlineSuggestions, setOnlineSuggestions] = useState([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  
  const wrapperRef = useRef(null);
  const searchTimeoutRef = useRef(null);

  useEffect(() => {
    setQuery(value || "");
  }, [value]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Fetch precise locations in India matching user typing with rate-limit protection
  useEffect(() => {
    if (currentLocationOnly || !query.trim() || query.length < 2) {
      setOnlineSuggestions([]);
      setIsSearchingOnline(false);
      return;
    }

    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    const controller = new AbortController();
    setOnlineSuggestions(getLocalSuggestions(query).map((label) => ({ label })));

    searchTimeoutRef.current = setTimeout(async () => {
      try {
        setIsSearchingOnline(true);
        const response = await axios.get(
          `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&countrycodes=in&limit=5`,
          { headers: { "Accept-Language": "en" }, timeout: 6000, signal: controller.signal }
        );

        if (response.data && Array.isArray(response.data) && response.data.length > 0) {
          const formattedLocations = response.data.map((item) => ({
            label: item.display_name,
            coords: { lat: Number(item.lat), lng: Number(item.lon), source: "openstreetmap" },
          }));
          const suggestions = [
            ...formattedLocations,
            ...getLocalSuggestions(query).map((label) => ({ label })),
          ];
          setOnlineSuggestions([...new Map(suggestions.map((item) => [item.label, item])).values()].slice(0, 6));
        } else {
          // Fallback to filtering popular locations if API returns empty
          const filtered = getLocalSuggestions(query).map((label) => ({ label }));
          setOnlineSuggestions(filtered);
        }
      } catch (error) {
        // Fallback gracefully on 429 rate-limit or network timeout
        if (axios.isCancel(error) || error.name === "CanceledError") return;
        setOnlineSuggestions(getLocalSuggestions(query).map((label) => ({ label })));
      } finally {
        setIsSearchingOnline(false);
      }
    }, 650);

    return () => {
      clearTimeout(searchTimeoutRef.current);
      controller.abort();
    };

  }, [query, currentLocationOnly]);

  const handleInputChange = (e) => {
    const val = e.target.value;
    setQuery(val);
    onChange(val, null);
    setIsOpen(true);
  };

  const handleSelectLocation = (place) => {
    const loc = typeof place === "string" ? place : place.label;
    setQuery(loc);
    onChange(loc, typeof place === "object" ? place.coords || null : null);
    setIsOpen(false);
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      alert("Geolocation is not supported by your browser.");
      return;
    }

    setLoadingLocation(true);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;

        try {
          const response = await axios.get(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`,
          { headers: { "Accept-Language": "en" }, timeout: 6000 }
          );

          const detectedPlace = response.data?.display_name || `Lat: ${latitude.toFixed(6)}, Lng: ${longitude.toFixed(6)}`;
          setQuery(detectedPlace);
          onChange(detectedPlace, { lat: latitude, lng: longitude, source: "gps" });
          setIsOpen(false);
        } catch (error) {
          console.error("Reverse geocoding error:", error);
          const fallbackCoordsText = `Lat: ${latitude.toFixed(6)}, Lng: ${longitude.toFixed(6)}`;
          setQuery(fallbackCoordsText);
          onChange(fallbackCoordsText, { lat: latitude, lng: longitude, source: "gps" });
          setIsOpen(false);
        } finally {
          setLoadingLocation(false);
        }
      },
      (error) => {
        console.error("Geolocation error:", error);
        alert("Unable to retrieve your location. Please check browser permissions.");
        setLoadingLocation(false);
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  };

  return (
    <div className="location-input-wrap" style={styles.wrapper} ref={wrapperRef}>
      {label && <label style={styles.label}>{label}</label>}
      
      <div style={styles.inputContainer}>
        <span style={styles.icon}>📍</span>
        <input
          type="text"
          className="location-input-control"
          style={styles.input}
          value={query}
          onChange={handleInputChange}
          onFocus={() => setIsOpen(true)}
          placeholder={placeholder || "Enter location or address..."}
          autoComplete="off"
        />
      </div>

      {isOpen && (
        <ul className="location-suggestions" style={styles.dropdown}>
          {showCurrentLocation && (
            <>
              <li
                className="location-current-item"
                style={styles.currentLocationItem}
                onClick={handleUseCurrentLocation}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#eff6ff")}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#f8fafc")}
              >
                <span style={styles.gpsIcon}>🎯</span>
                <span>{loadingLocation ? "Detecting current coordinates..." : "Use Current GPS Location"}</span>
              </li>
              
              {!currentLocationOnly && <div style={styles.divider}></div>}
            </>
          )}

          {!currentLocationOnly && (
            <>
              {isSearchingOnline && <li style={styles.loadingItem}>Checking more locations online…</li>}
              {onlineSuggestions.length > 0 ? (
              onlineSuggestions.map((place, index) => (
                <li
                  key={`${place.label}-${index}`}
                  className="location-result-item"
                  style={styles.dropdownItem}
                  onClick={() => handleSelectLocation(place)}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#f1f5f9")}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#ffffff")}
                >
                  📍 {place.label}
                </li>
              ))
            ) : query.length >= 2 ? (
              <li
                className="location-result-item"
                style={styles.dropdownItem}
                onClick={() => handleSelectLocation(query)}
              >
                📍 Use custom address: "{query}"
              </li>
              ) : (
              <li style={styles.noResultItem}>Type any city, town, or address...</li>
              )}
            </>
          )}
        </ul>
      )}
    </div>
  );
}

const styles = {
  wrapper: { position: "relative", width: "100%" },
  label: { display: "block", fontSize: "13px", fontWeight: "700", color: "#334155", marginBottom: "6px" },
  inputContainer: { position: "relative", display: "flex", alignItems: "center" },
  icon: { position: "absolute", left: "14px", fontSize: "14px", color: "#64748b" },
  input: {
    width: "100%", height: "48px", padding: "0 14px 0 40px",
    border: "1px solid #cbd5e1", borderRadius: "10px", fontSize: "14px",
    color: "#1e293b", outline: "none", backgroundColor: "#f8fafc", boxSizing: "border-box", fontWeight: "500"
  },
  dropdown: {
    position: "absolute", top: "calc(100% + 4px)", left: 0, width: "100%",
    maxHeight: "260px", overflowY: "auto", backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0", borderRadius: "10px", boxShadow: "0 10px 25px rgba(0, 0, 0, 0.08)",
    listStyle: "none", padding: "4px 0", margin: "0", zIndex: 99
  },
  currentLocationItem: {
    padding: "12px 16px", fontSize: "14px", fontWeight: "700", color: "#2563eb",
    backgroundColor: "#f8fafc", cursor: "pointer", display: "flex", alignItems: "center", gap: "10px"
  },
  gpsIcon: { fontSize: "15px" },
  divider: { height: "1px", backgroundColor: "#e2e8f0", margin: "2px 0" },
  dropdownItem: { padding: "10px 16px", fontSize: "13px", color: "#334155", cursor: "pointer", display: "flex", alignItems: "center", gap: "8px" },
  loadingItem: { padding: "12px 16px", fontSize: "13px", color: "#64748b", textAlign: "center" },
  noResultItem: { padding: "12px 16px", fontSize: "13px", color: "#94a3b8", textAlign: "center" }
};
