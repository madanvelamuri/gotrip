import express from "express";
import axios from "axios";

const router = express.Router();

// Fallback regional center points across India to ensure rural/village lookups never fail completely
const CITY_COORDINATES = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bangalore: { lat: 12.9716, lng: 77.5946 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  hyderabad: { lat: 17.3850, lng: 78.4867 },
  mumbai: { lat: 19.0760, lng: 72.8777 },
  "new delhi": { lat: 28.6139, lng: 77.2090 },
  delhi: { lat: 28.6139, lng: 77.2090 },
  pune: { lat: 18.5204, lng: 73.8567 },
  kolkata: { lat: 22.5726, lng: 88.3639 },
  mysuru: { lat: 12.2958, lng: 76.6394 },
  mangaluru: { lat: 12.9141, lng: 74.8560 },
  hubballi: { lat: 15.3647, lng: 75.1240 },
  tumakuru: { lat: 13.3409, lng: 77.1010 },
  tirupati: { lat: 13.6288, lng: 79.4192 },
  vijayawada: { lat: 16.5062, lng: 80.6480 },
  visakhapatnam: { lat: 17.6868, lng: 83.2185 },
  coimbatore: { lat: 11.0168, lng: 76.9558 },
  madurai: { lat: 9.9252, lng: 78.1198 },
  kochi: { lat: 9.9312, lng: 76.2673 },
  thiruvananthapuram: { lat: 8.5241, lng: 76.9366 },
  goa: { lat: 15.2993, lng: 74.1240 },
  nellore: { lat: 14.4426, lng: 79.9865 },
  hosur: { lat: 12.7409, lng: 77.8253 },
  kavali: { lat: 14.9132, lng: 79.9929 }
};

const GEOCODE_CACHE = new Map();
const GEOCODE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

function cacheCoords(key, value) {
  if (GEOCODE_CACHE.size >= 1000) GEOCODE_CACHE.delete(GEOCODE_CACHE.keys().next().value);
  GEOCODE_CACHE.set(key, { value, expiresAt: Date.now() + GEOCODE_CACHE_TTL_MS });
  return value;
}

// Helper to get precise coordinates for any village, town, or city in India
async function getCoords(locationName) {
  if (!locationName) return null;
  const cleanQuery = locationName.trim();
  const cacheKey = cleanQuery.toLowerCase();
  const cached = GEOCODE_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  if (cached) GEOCODE_CACHE.delete(cacheKey);

  const gpsCoordinates = cleanQuery.match(/lat:\s*(-?\d+(?:\.\d+)?)[,\s]+(?:lng|lon):\s*(-?\d+(?:\.\d+)?)/i);
  if (gpsCoordinates) {
    const lat = Number(gpsCoordinates[1]);
    const lng = Number(gpsCoordinates[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return cacheCoords(cacheKey, { lat, lng, source: "gps" });
    }
  }

  try {
    // Resolve the complete address first. Substring city matches can snap a street
    // address to the wrong city centre (for example, Kavali also contains Nellore).
    const response = await axios.get("https://nominatim.openstreetmap.org/search", {
      params: { q: cleanQuery, format: "jsonv2", countrycodes: "in", limit: 1, addressdetails: 1 },
      headers: { "User-Agent": "GoTripCabBookingApp/2.1 (route lookup)" },
      timeout: 9000,
      family: 4,
    });

    const match = response.data?.[0];
    const lat = Number(match?.lat);
    const lng = Number(match?.lon);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return cacheCoords(cacheKey, {
        lat,
        lng,
        source: "openstreetmap",
        label: match.display_name,
      });
    }
  } catch (error) {
    console.warn(`Geocoding lookup warning for "${cleanQuery}":`, error.message);
  }

  // Only fall back when the entire input is a known city. Never invent a point
  // for an unknown village/address and present it as a real route.
  const cityParts = cleanQuery.toLowerCase().split(/[,;]/).map((part) => part.trim());
  const exactCity = cityParts.find((part) => CITY_COORDINATES[part]);
  if (exactCity) {
    const point = CITY_COORDINATES[exactCity];
    return cacheCoords(cacheKey, { ...point, source: "city-center", label: exactCity });
  }
  return null;
}

function validateCoordinates(value) {
  if (!value || typeof value !== "object") return null;
  const lat = Number(value.lat);
  const lng = Number(value.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const source = ["gps", "city-center"].includes(value.source) ? value.source : "openstreetmap";
  return { lat, lng, source };
}

/*
========================================
CALCULATE REAL MAP DISTANCE (Village & Town Support)
========================================
*/
router.post("/calculate-distance", async (req, res) => {
  try {
    const { origin, destination, originCoords: providedOriginCoords, destinationCoords: providedDestinationCoords } = req.body;

    if (!origin || !destination) {
      return res.status(400).json({ 
        message: "Origin and destination are required." 
      });
    }

    // Resolve each complete location string so the route and displayed km use
    // the address the customer selected, rather than a substring city match.
    const origCoords = validateCoordinates(providedOriginCoords) || await getCoords(origin);
    const destCoords = validateCoordinates(providedDestinationCoords) || await getCoords(destination);

    if (!origCoords || !destCoords) {
      return res.status(400).json({ 
        message: "Could not map one or more locations. Please verify location names." 
      });
    }

    let route = null;
    let routeGeometry = null;

    // Try the primary OSRM endpoint, then the FOSSGIS car router if it is unavailable.
    // Full geometry lets the dashboard draw the actual road shape instead of a straight line.
    const routeEndpoints = [
      "https://router.project-osrm.org/route/v1/driving",
      "https://routing.openstreetmap.de/routed-car/route/v1/driving"
    ];
    for (const endpoint of routeEndpoints) {
      try {
        const osrmUrl = `${endpoint}/${origCoords.lng},${origCoords.lat};${destCoords.lng},${destCoords.lat}?overview=full&geometries=geojson`;
        const osrmResponse = await axios.get(osrmUrl, { timeout: 12000, family: 4 });
        const routeData = osrmResponse.data;

        if (routeData.code === "Ok" && routeData.routes?.length > 0) {
          const candidate = routeData.routes[0];
          const candidateGeometry = candidate.geometry?.coordinates;
          if (Number(candidate.distance) > 0 && Array.isArray(candidateGeometry) && candidateGeometry.length >= 2) {
            route = candidate;
            routeGeometry = candidateGeometry;
            break;
          }
        }
      } catch (osrmErr) {
        console.warn(`OSRM routing endpoint unavailable (${new URL(endpoint).host}):`, osrmErr.code || osrmErr.message);
      }
    }

    if (!route || !routeGeometry) {
      return res.status(503).json({
        success: false,
        code: "ROAD_ROUTE_UNAVAILABLE",
        message: "A road route could not be calculated right now. Please check the pickup and destination, then try again.",
      });
    }

    const distanceKm = Math.round((Number(route.distance) / 1000) * 10) / 10;
    const durationMinutes = Math.max(1, Math.round(Number(route.duration) / 60));

    return res.json({
      success: true,
      distanceKm,
      durationMinutes,
      durationSource: "road",
      routeGeometry,
      routeSource: "road",
      originCoords: origCoords,
      destinationCoords: destCoords
    });

  } catch (error) {
    console.error("Routing calculation error:", error.message);
    return res.status(500).json({ message: "Server error while calculating route distance." });
  }
});

export default router;
