import { useCallback, useEffect, useState } from "react";
import { CarFront, MapPin, Power, Star } from "lucide-react";
import API from "../services/api";
import "./DriverDashboard.css";

const money = (value) => Number(value || 0).toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

function pickupLabel(date, time) {
  if (!date) return "Pickup time to be confirmed";
  const datePart = String(date).slice(0, 10);
  const timePart = String(time || "").slice(0, 5);
  const parsed = new Date(`${datePart}T${timePart || "00:00"}:00+05:30`);
  if (Number.isNaN(parsed.getTime())) return `${datePart}${timePart ? ` · ${timePart}` : ""}`;
  return parsed.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
}

function mapsUrl(ride) {
  const origin = encodeURIComponent(ride.from_location || "");
  const destination = encodeURIComponent(ride.to_location || "");
  return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&travelmode=driving`;
}

export default function DriverDashboard() {
  const user = JSON.parse(localStorage.getItem("user") || "{}");
  const [dashboard, setDashboard] = useState({ online: false, rides: [], today: { earnings: 0, trips: 0, rating: null } });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadDashboard = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const response = await API.get("/driver/dashboard");
      setDashboard(response.data);
      setError("");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not load your driver dashboard.");
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  useEffect(() => { loadDashboard(true); }, [loadDashboard]);
  useEffect(() => {
    const timer = window.setInterval(() => loadDashboard(), 15000);
    return () => window.clearInterval(timer);
  }, [loadDashboard]);

  async function updateAvailability() {
    const nextOnline = !dashboard.online;
    setBusy("availability");
    setNotice("");
    try {
      await API.patch("/driver/availability", { online: nextOnline });
      setDashboard((current) => ({ ...current, online: nextOnline }));
      setNotice(nextOnline ? "You’re online and ready for ride requests." : "You’re offline. You won’t receive new requests.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not update your availability.");
    } finally {
      setBusy("");
    }
  }

  async function updateRide(ride, action) {
    const key = `${ride.id}:${action}`;
    setBusy(key);
    setError("");
    setNotice("");
    try {
      const endpoint = action === "accepted" || action === "rejected"
        ? `/driver/bookings/${ride.id}/decision`
        : `/driver/bookings/${ride.id}/${action}`;
      const response = await API.patch(endpoint, action === "accepted" || action === "rejected" ? { decision: action } : {});
      const finalFare = response.data?.fare ?? ride.total_fare;
      setNotice(action === "accepted" ? "Ride accepted." : action === "rejected" ? "Ride request declined." : action === "start" ? "Trip started." : `Trip completed. Fare: ${money(finalFare)}.`);
      await loadDashboard();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not update this ride.");
    } finally {
      setBusy("");
    }
  }

  return (
    <main className="driver-shell">
      <header className="driver-header">
        <div className="driver-brand"><span className="driver-brand-icon"><CarFront size={22} /></span><div><strong>GoTrip Driver</strong><small>{user.name ? `Hello, ${user.name}` : "Your driver dashboard"}</small></div></div>
        <button type="button" className={`driver-online-toggle ${dashboard.online ? "is-online" : "is-offline"}`} onClick={updateAvailability} disabled={busy === "availability"}>
          <Power size={20} /> {busy === "availability" ? "Updating…" : dashboard.online ? "GO OFFLINE" : "GO ONLINE"}
        </button>
      </header>

      {error && <div className="driver-alert is-error" role="alert">{error}</div>}
      {notice && <div className="driver-alert is-notice" role="status">{notice}</div>}

      <section className="driver-earnings" aria-label="Today's earnings">
        <div><span>TODAY’S EARNINGS</span><strong>{loading ? "—" : money(dashboard.today.earnings)}</strong></div>
        <div><span>TRIPS</span><strong>{loading ? "—" : dashboard.today.trips}</strong></div>
        <div><span>RATING</span><strong>{dashboard.today.rating ? <>{dashboard.today.rating} <Star size={17} fill="currentColor" /></> : "Not rated yet"}</strong></div>
      </section>

      <section className="driver-rides">
        <div className="driver-section-heading"><div><span>YOUR RIDES</span><h1>{dashboard.online ? "Ride requests & trips" : "You’re offline"}</h1></div><span className={`driver-status-chip ${dashboard.online ? "is-online" : "is-offline"}`}>{dashboard.online ? "ONLINE" : "OFFLINE"}</span></div>
        {!dashboard.online && <p className="driver-empty">Go online to receive ride requests.</p>}
        {dashboard.online && loading && <p className="driver-empty">Loading your rides…</p>}
        {dashboard.online && !loading && dashboard.rides.length === 0 && <p className="driver-empty">No ride requests right now. New requests will appear here.</p>}
        {dashboard.online && dashboard.rides.map((ride) => (
          <article className="driver-ride-card" key={ride.id}>
            <div className="driver-ride-top"><span>{ride.driver_status === "offered" ? "NEW RIDE REQUEST" : ride.driver_status === "started" ? "TRIP IN PROGRESS" : "ACCEPTED RIDE"}</span><strong>{money(ride.total_fare)}</strong></div>
            <div className="driver-route"><div><MapPin size={17} /><section><small>PICKUP</small><strong>{ride.from_location}</strong></section></div><div><MapPin size={17} /><section><small>DROP-OFF</small><strong>{ride.to_location}</strong></section></div></div>
            <div className="driver-ride-meta"><span>{pickupLabel(ride.travel_date, ride.travel_time)}</span><span>{ride.vehicle_type} · {Number(ride.distance_km || 0).toLocaleString("en-IN")} km</span></div>
            <div className="driver-ride-actions">
              {ride.driver_status === "offered" && <>
                <button type="button" className="driver-action-primary" disabled={Boolean(busy)} onClick={() => updateRide(ride, "accepted")}>{busy === `${ride.id}:accepted` ? "Accepting…" : "ACCEPT"}</button>
                <button type="button" className="driver-action-secondary" disabled={Boolean(busy)} onClick={() => updateRide(ride, "rejected")}>{busy === `${ride.id}:rejected` ? "Declining…" : "REJECT"}</button>
              </>}
              {(ride.driver_status === "accepted" || ride.driver_status === "started") && <a className="driver-action-navigation" href={mapsUrl(ride)} target="_blank" rel="noreferrer">NAVIGATE</a>}
              {ride.driver_status === "accepted" && <button type="button" className="driver-action-primary" disabled={Boolean(busy)} onClick={() => updateRide(ride, "start")}>{busy === `${ride.id}:start` ? "Starting…" : "START TRIP"}</button>}
              {ride.driver_status === "started" && <button type="button" className="driver-action-primary" disabled={Boolean(busy)} onClick={() => updateRide(ride, "end")}>{busy === `${ride.id}:end` ? "Finishing…" : `END TRIP · ${money(ride.total_fare)}`}</button>}
            </div>
          </article>
        ))}
      </section>
      <footer className="driver-safety-note">Please use the dashboard only when safely stopped. Follow road rules and never interact with your phone while driving.</footer>
    </main>
  );
}
