import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { ArrowRight, Compass, ExternalLink, Landmark, MapPin, Trees, LocateFixed } from "lucide-react";
import Sidebar from "../components/Sidebar";
import { DESTINATION_PLACES, getDistanceKmBetweenPoints, getPickupCoordinates } from "../data/destinations";

function getStoredUser() {
  try { return JSON.parse(localStorage.getItem("user") || "null"); }
  catch { return null; }
}

function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Location is not available in this browser."));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      timeout: 7000,
      maximumAge: 300000
    });
  });
}

function getPlaceFilter(place, query) {
  const searchable = `${place.name} ${place.type} ${place.location} ${place.description} ${place.region}`.toLowerCase();
  return searchable.includes(query.toLowerCase());
}

function getPlaceImage(place) {
  const title = `${place.name} ${place.type}`.toLowerCase();
  if (/bird|wetland|sanctuary/.test(title)) return "/images/explore/wetlands.jpg";
  if (/beach|coast|marina/.test(title)) return "/images/explore/coast.jpg";
  if (/hampi|virupaksha|badami|chennakeshava/.test(title)) return "/images/explore/hampi.jpg";
  if (/palace|fort|charminar/.test(title)) return "/images/explore/palace.jpg";
  if (/garden|lalbagh|brindavan/.test(title)) return "/images/explore/garden.jpg";
  if (/hill|waterfall|tea|nature|wildlife|periyar|lake|dam|outdoors/.test(title)) return "/images/explore/western-ghats.jpg";
  return "/images/explore/temple.jpg";
}

function readBookingDraft() {
  try { return JSON.parse(sessionStorage.getItem("gotrip-booking-draft") || "{}"); }
  catch { return {}; }
}

async function resolveCurrentPickup() {
  const position = await getCurrentPosition();
  const coords = { lat: position.coords.latitude, lng: position.coords.longitude };
  let pickup = "";
  let label = "Your current location";
  try {
    const response = await axios.get("https://nominatim.openstreetmap.org/reverse", {
      params: { format: "jsonv2", lat: coords.lat, lon: coords.lng, addressdetails: 1, zoom: 14 },
      headers: { "Accept-Language": "en" },
      timeout: 4500
    });
    const address = response.data?.address || {};
    const locality = address.suburb || address.village || address.town || address.city || address.municipality || address.county || "";
    pickup = [address.road || address.neighbourhood, locality, address.state].filter(Boolean).join(", ");
    label = locality || address.state || label;
  } catch (error) {
    console.info("Pickup coordinates will be used because the place-name lookup is unavailable.", error.message);
  }
  if (!pickup) pickup = `lat: ${coords.lat}, lng: ${coords.lng}`;
  return { pickup, coords: { ...coords, label }, label };
}

export default function ExplorePlaces() {
  const navigate = useNavigate();
  const user = getStoredUser();
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [startingPlace, setStartingPlace] = useState("");
  const [originCoords, setOriginCoords] = useState(() => {
    const draft = readBookingDraft();
    return draft.pickupCoords || getPickupCoordinates(draft.from);
  });
  const [originLabel, setOriginLabel] = useState(() => {
    const draft = readBookingDraft();
    return draft.pickupCoords?.label || getPickupCoordinates(draft.from)?.label || "your pickup";
  });
  const [locatingOrigin, setLocatingOrigin] = useState(false);
  const [locationError, setLocationError] = useState("");

  const visiblePlaces = useMemo(() => DESTINATION_PLACES.filter((place) => {
    const matchesType = filter === "all" || (filter === "temples" ? place.type === "Temple" : place.type !== "Temple");
    const matchesSearch = getPlaceFilter(place, search.trim());
    const distanceKm = originCoords ? getDistanceKmBetweenPoints(originCoords, place) : null;
    return matchesType && matchesSearch && (!originCoords || distanceKm <= 1000);
  }).map((place) => ({
    ...place,
    distanceKm: originCoords ? getDistanceKmBetweenPoints(originCoords, place) : null
  })).sort((a, b) => originCoords ? a.distanceKm - b.distanceKm : 0), [filter, search, originCoords]);

  async function useCurrentLocation() {
    setLocatingOrigin(true);
    setLocationError("");
    try {
      const current = await resolveCurrentPickup();
      setOriginCoords(current.coords);
      setOriginLabel(current.label);
      const draft = readBookingDraft();
      sessionStorage.setItem("gotrip-booking-draft", JSON.stringify({ ...draft, from: current.pickup, pickupCoords: current.coords }));
    } catch (error) {
      setLocationError("Location wasn’t available. You can still browse all places or enter a pickup on the booking form.");
    } finally {
      setLocatingOrigin(false);
    }
  }

  async function visitPlace(place) {
    setStartingPlace(place.name);
    const draft = readBookingDraft();
    let pickup = draft.from || "";
    let pickupCoords = draft.pickupCoords || originCoords || null;

    if (!pickup) {
      try {
        const current = await resolveCurrentPickup();
        pickup = current.pickup;
        pickupCoords = current.coords;
      } catch (error) {
        console.info("Current pickup was not selected; it can be entered on the booking form.", error.message);
      }
    }

    const destination = `${place.name}, ${place.location}, India`;
    try {
      sessionStorage.setItem("gotrip-booking-draft", JSON.stringify({
        ...JSON.parse(sessionStorage.getItem("gotrip-booking-draft") || "{}"),
        from: pickup,
        to: destination,
        ...(pickupCoords ? { pickupCoords } : {})
      }));
    } catch { /* The selected destination still travels with the dashboard navigation. */ }

    navigate("/dashboard", { state: { exploreDestination: destination, pickup } });
  }

  return (
    <div className="explore-destinations-page has-sidebar">
      <Sidebar user={user} />
      <main className="explore-destinations-main">
        <section className="explore-destinations-hero">
          <div className="explore-hero-content">
            <span className="explore-hero-eyebrow"><Compass size={15} /> THE JOURNEY STARTS HERE</span>
            <h1>Find a place worth the drive.</h1>
            <p>Browse famous temples, nature escapes and heritage stops. Set your pickup to find places within 1,000 km.</p>
            <div className="explore-hero-note"><MapPin size={15} /> Choose a place and we’ll fill it as your destination. Your saved pickup stays in the form.</div>
          </div>
          <div className="explore-hero-stamp"><Landmark size={24} /><span>Temples</span><i /><Trees size={24} /><span>Getaways</span></div>
        </section>

        <section className="explore-places-section" aria-labelledby="explore-places-title">
          <div className="explore-places-heading">
            <div><span className="about-eyebrow">SOUTH INDIA HIGHLIGHTS</span><h2 id="explore-places-title">Places to visit</h2><p>Find a temple, coastal stop, hill escape or heritage landmark for your next trip.</p></div>
            <label className="explore-places-search"><MapPin size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search temples, cities or places" aria-label="Search places" /></label>
          </div>

          <div className="explore-radius-bar">
            <div className={originCoords ? "has-origin" : ""}>
              <LocateFixed size={16} />
              <span>{originCoords ? <>Within <strong>1,000 km</strong> of <strong>{originLabel}</strong></> : "Set your pickup to find nearby places"}</span>
            </div>
            <button type="button" onClick={useCurrentLocation} disabled={locatingOrigin}>
              {locatingOrigin ? <><span className="explore-visit-spinner" /> Locating…</> : <><LocateFixed size={15} /> Use my location</>}
            </button>
          </div>
          {locationError && <p className="explore-location-error" role="status">{locationError}</p>}

          <div className="explore-place-filters" role="group" aria-label="Filter destinations">
            {[{ id: "all", label: "All places" }, { id: "temples", label: "Temples" }, { id: "sights", label: "Tourist places" }].map((option) => (
              <button key={option.id} type="button" className={filter === option.id ? "is-active" : ""} onClick={() => setFilter(option.id)}>{option.label}</button>
            ))}
            <span>{originCoords ? `${visiblePlaces.length} places within 1,000 km` : `${visiblePlaces.length} places · choose a pickup to filter by distance`}</span>
          </div>

          {visiblePlaces.length ? (
            <div className="explore-place-grid">
              {visiblePlaces.map((place, index) => {
                const isTemple = place.type === "Temple";
                const mapUrl = `https://www.openstreetmap.org/search?query=${encodeURIComponent(`${place.name}, ${place.location}, India`)}`;
                return (
                  <article className={`explore-place-card ${isTemple ? "is-temple" : "is-sight"}`} key={place.name} style={{ "--place-delay": `${Math.min(index, 8) * 45}ms` }}>
                    <div className="explore-place-cover">
                      <img className="explore-place-cover-image" src={getPlaceImage(place)} alt="" loading="lazy" decoding="async" />
                      <span className="explore-place-region">{place.region}</span>
                      <span className="explore-place-cover-type">{place.type}</span>
                    </div>
                    <div className="explore-place-body">
                      <h3>{place.name}</h3>
                      <span className="explore-place-location"><MapPin size={14} />{place.location}</span>
                      {place.distanceKm != null && <span className="explore-place-distance">About {place.distanceKm.toLocaleString("en-IN")} km from {originLabel}</span>}
                      <p>{place.description}</p>
                      <div className="explore-place-links">
                        <a href={place.detailsUrl} target="_blank" rel="noreferrer">Place details <ExternalLink size={13} /></a>
                        <a href={mapUrl} target="_blank" rel="noreferrer">Map <ArrowRight size={13} /></a>
                      </div>
                      <button type="button" className="explore-visit-button" onClick={() => visitPlace(place)} disabled={Boolean(startingPlace)}>
                        {startingPlace === place.name ? <><span className="explore-visit-spinner" />Preparing your trip…</> : <>Visit here <ArrowRight size={16} /></>}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="explore-places-empty"><Compass size={25} /><strong>No places match that search.</strong><span>Try another city, temple or attraction name.</span></div>
          )}
          <p className="explore-places-disclaimer">The 1,000 km filter uses approximate straight-line distance from your pickup; actual road distance and travel time can be longer. Visit details and opening arrangements can change. Check official information and review the route before booking.</p>
        </section>
      </main>
    </div>
  );
}
