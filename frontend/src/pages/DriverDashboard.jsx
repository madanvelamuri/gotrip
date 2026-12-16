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
  const [dashboard, setDashboard] = useState({ online: false, rides: [], today: { earnings: 0, trips: 0, rating: null }, weekEarnings: 0, monthEarnings: 0, pendingPayment: 0, vehicle: null });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [documents, setDocuments] = useState([]);
  const [cancelReasons, setCancelReasons] = useState({});
  const [uploadingDocument, setUploadingDocument] = useState("");
  const [checkpointDialog, setCheckpointDialog] = useState(null);
  const [stopReason, setStopReason] = useState("");
  const [reportingStop, setReportingStop] = useState(false);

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

  const loadDocuments = useCallback(async () => {
    try {
      const response = await API.get("/driver/documents");
      setDocuments(response.data || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not load your documents.");
    }
  }, []);

  useEffect(() => { loadDashboard(true); }, [loadDashboard]);
  useEffect(() => { loadDocuments(); }, [loadDocuments]);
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
      const isDecision = action === "accepted" || action === "rejected";
      const endpoint = isDecision ? `/driver/bookings/${ride.id}/decision` : `/driver/bookings/${ride.id}/status`;
      const response = await API.patch(endpoint, isDecision ? { decision: action } : { status: action });
      const finalFare = response.data?.fare ?? ride.total_fare;
      setNotice(action === "accepted" ? "Ride accepted." : action === "rejected" ? "Ride request declined." : action === "arrived" ? "Arrival recorded." : action === "started" ? "Trip started." : action === "customer_not_found" ? "Support has been notified that the customer was not found." : `Trip completed. Fare: ${money(finalFare)}.`);
      setCheckpointDialog(null);
      setStopReason("");
      await loadDashboard();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not update this ride.");
    } finally {
      setBusy("");
    }
  }

  async function reportCustomerStop() {
    const reason = stopReason.trim();
    if (reason.length < 5) return setError("Please enter a reason of at least 5 characters.");
    setReportingStop(true);
    setError("");
    try {
      const { ride, checkpoint } = checkpointDialog;
      const response = await API.post(`/driver/bookings/${ride.id}/stop-request`, { checkpoint, reason });
      setNotice(response.data?.message || "Stop request sent to GoTrip Support.");
      setCheckpointDialog(null);
      setStopReason("");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not send the stop request.");
    } finally {
      setReportingStop(false);
    }
  }

  async function requestCancellation(ride) {
    const reason = String(cancelReasons[ride.id] || "").trim();
    if (reason.length < 5) return setError("Enter a cancellation reason of at least 5 characters.");
    setBusy(`${ride.id}:cancel`);
    setError("");
    setNotice("");
    try {
      const response = await API.post(`/driver/bookings/${ride.id}/cancellation-request`, { reason });
      setNotice(response.data?.message || "Cancellation request sent to GoTrip Support.");
      await loadDashboard();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not send the cancellation request.");
    } finally {
      setBusy("");
    }
  }

  async function uploadDocument(documentType, file) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return setError("Each document must be 5 MB or smaller.");
    setUploadingDocument(documentType);
    setError("");
    setNotice("");
    try {
      const response = await API.put(`/driver/documents/${documentType}`, file, {
        headers: { "Content-Type": file.type, "X-File-Name": encodeURIComponent(file.name) },
      });
      setDocuments((current) => [...current.filter((item) => item.document_type !== documentType), response.data.document]);
      setNotice(`${documentType.replaceAll("_", " ")} uploaded securely. It is awaiting review.`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not upload this document.");
    } finally {
      setUploadingDocument("");
    }
  }

  return (
    <main className="driver-shell">
      <header className="driver-header">
        <div className="driver-brand"><span className="driver-brand-icon"><CarFront size={22} /></span><div><strong>GoTrip Driver</strong><small>{user.name ? `Hello, ${user.name}` : "Your driver dashboard"}</small><small className="driver-active-vehicle">{[dashboard.vehicle?.model, dashboard.vehicle?.registration, dashboard.vehicle?.category].filter(Boolean).length ? `GoTrip vehicle · ${[dashboard.vehicle?.model, dashboard.vehicle?.registration, dashboard.vehicle?.category].filter(Boolean).join(" · ")}` : "GoTrip fleet vehicle not assigned yet"}</small></div></div>
        <button type="button" className={`driver-online-toggle ${dashboard.online ? "is-online" : "is-offline"}`} onClick={updateAvailability} disabled={busy === "availability"}>
          <Power size={20} /> {busy === "availability" ? "Updating…" : dashboard.online ? "GO OFFLINE" : "GO ONLINE"}
        </button>
      </header>

      {error && <div className="driver-alert is-error" role="alert">{error}</div>}
      {notice && <div className="driver-alert is-notice" role="status">{notice}</div>}

      <section className="driver-earnings" aria-label="Today's earnings">
        <div><span>TODAY’S EARNINGS</span><strong>{loading ? "—" : money(dashboard.today.earnings)}</strong></div>
        <div><span>TODAY’S TRIPS</span><strong>{loading ? "—" : dashboard.today.trips}</strong></div>
        <div><span>PENDING PAYMENT</span><strong>{loading ? "—" : money(dashboard.pendingPayment)}</strong></div>
        <div><span>RATING</span><strong>{dashboard.today.rating ? <>{dashboard.today.rating} <Star size={17} fill="currentColor" /></> : <><Star size={16} fill="currentColor" /> New Driver</>}</strong></div>
        <div className="driver-period-earnings"><span>This week: <strong>{loading ? "—" : money(dashboard.weekEarnings)}</strong></span><i aria-hidden="true">·</i><span>This month: <strong>{loading ? "—" : money(dashboard.monthEarnings)}</strong></span></div>
      </section>

      <section className="driver-rides">
        <div className="driver-section-heading"><div><span>YOUR RIDES</span><h1>Today & tomorrow</h1></div><span className={`driver-status-chip ${dashboard.online ? "is-online" : "is-offline"}`}>{dashboard.online ? "ONLINE" : "OFFLINE"}</span></div>
        {loading && <p className="driver-empty">Loading your rides…</p>}
        {!loading && dashboard.rides.length === 0 && <p className="driver-empty">{dashboard.online ? "No assigned rides or new requests right now." : "You’re offline. Your assigned rides will appear here."}</p>}
        {!loading && dashboard.rides.map((ride) => (
          <article className="driver-ride-card" key={ride.id}>
            <div className="driver-ride-top"><span>{ride.driver_status === "offered" ? "NEW RIDE REQUEST" : ride.driver_status === "started" ? "TRIP IN PROGRESS" : "ACCEPTED RIDE"}</span><strong>{money(ride.total_fare)}</strong></div>
            <div className="driver-route"><div><MapPin size={17} /><section><small>PICKUP</small><strong>{ride.from_location}</strong></section></div><div><MapPin size={17} /><section><small>DROP-OFF</small><strong>{ride.to_location}</strong></section></div></div>
            <div className="driver-ride-meta"><span>{pickupLabel(ride.travel_date, ride.travel_time)}</span><span>{ride.vehicle_type} · {Number(ride.distance_km || 0).toLocaleString("en-IN")} km</span></div>
            <div className="driver-ride-actions">
              {ride.driver_status === "offered" && dashboard.online && <>
                <button type="button" className="driver-action-primary" disabled={Boolean(busy)} onClick={() => updateRide(ride, "accepted")}>{busy === `${ride.id}:accepted` ? "Accepting…" : "ACCEPT"}</button>
                <button type="button" className="driver-action-secondary" disabled={Boolean(busy)} onClick={() => updateRide(ride, "rejected")}>{busy === `${ride.id}:rejected` ? "Declining…" : "REJECT"}</button>
              </>}
              {["accepted", "arrived", "started"].includes(ride.driver_status) && <a className="driver-action-navigation" href={mapsUrl(ride)} target="_blank" rel="noreferrer">NAVIGATE</a>}
              {ride.driver_status === "accepted" && <button type="button" className="driver-action-primary" disabled={Boolean(busy)} onClick={() => { setError(""); setCheckpointDialog({ ride, checkpoint: "pickup" }); }}>{busy === `${ride.id}:arrived` ? "Updating…" : "I HAVE ARRIVED"}</button>}
              {ride.driver_status === "arrived" && <>
                <button type="button" className="driver-action-primary" disabled={Boolean(busy)} onClick={() => updateRide(ride, "started")}>{busy === `${ride.id}:started` ? "Starting…" : "TRIP STARTED"}</button>
                <button type="button" className="driver-action-secondary" disabled={Boolean(busy)} onClick={() => updateRide(ride, "customer_not_found")}>{busy === `${ride.id}:customer_not_found` ? "Reporting…" : "CUSTOMER NOT FOUND"}</button>
              </>}
              {ride.driver_status === "started" && <button type="button" className="driver-action-primary" disabled={Boolean(busy)} onClick={() => { setError(""); setCheckpointDialog({ ride, checkpoint: "dropoff" }); }}>{busy === `${ride.id}:completed` ? "Finishing…" : `TRIP COMPLETED · ${money(ride.total_fare)}`}</button>}
            </div>
            {ride.customer_name && <p className="driver-customer-name">Customer: <strong>{ride.customer_name}</strong></p>}
            {ride.customer_mobile && ride.driver_status !== "completed" && <a className="driver-customer-phone" href={`tel:${ride.customer_mobile}`}>Call customer · {ride.customer_mobile}</a>}
            {!ride.customer_mobile && ride.driver_status !== "completed" && <p className="driver-phone-privacy">Customer phone becomes available within 2 hours of pickup.</p>}
            {ride.driver_status === "completed" && <p className="driver-phone-privacy">Customer contact details are hidden after trip completion.</p>}
            {ride.driver_cancel_request_status === "pending" ? (
              <p className="driver-cancel-pending">Cancellation request sent. Waiting for GoTrip Support approval; this booking is still active.</p>
            ) : ["accepted", "arrived"].includes(ride.driver_status) && <details className="driver-cancel-request">
              <summary>Request trip cancellation</summary>
              <textarea value={cancelReasons[ride.id] || ""} maxLength={500} rows={3} placeholder="Explain why you need support to cancel this trip…" onChange={(event) => setCancelReasons((current) => ({ ...current, [ride.id]: event.target.value }))} />
              <button type="button" className="driver-action-secondary" disabled={Boolean(busy)} onClick={() => requestCancellation(ride)}>{busy === `${ride.id}:cancel` ? "Sending…" : "SEND REQUEST TO SUPPORT"}</button>
            </details>}
            {ride.driver_status === "customer_not_found" && <p className="driver-cancel-pending">GoTrip Support has been notified. Wait for support before leaving this pickup.</p>}
          </article>
        ))}
      </section>
      {checkpointDialog && <div className="driver-checkpoint-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !reportingStop) { setCheckpointDialog(null); setStopReason(""); } }}>
        <section className="driver-checkpoint-modal" role="dialog" aria-modal="true" aria-labelledby="driver-checkpoint-title">
          <span className="driver-checkpoint-eyebrow">TRIP CHECKPOINT</span>
          <h2 id="driver-checkpoint-title">{checkpointDialog.checkpoint === "pickup" ? "Have you reached the customer’s pickup location?" : "Have you reached the customer’s drop-off location?"}</h2>
          <p>{checkpointDialog.checkpoint === "pickup" ? "Confirm only when you are safely at the pickup point. The customer can then be marked as arrived." : "Confirm only after you and the customer have reached the booked destination."}</p>
          <div className="driver-checkpoint-actions">
            <button type="button" className="driver-action-primary" disabled={Boolean(busy) || reportingStop} onClick={() => updateRide(checkpointDialog.ride, checkpointDialog.checkpoint === "pickup" ? "arrived" : "completed")}>{checkpointDialog.checkpoint === "pickup" ? "YES, I’M AT PICKUP" : "YES, AT DROP-OFF · COMPLETE TRIP"}</button>
            <button type="button" className="driver-action-secondary" disabled={Boolean(busy) || reportingStop} onClick={() => { setError(""); setCheckpointDialog((current) => ({ ...current, showReason: true })); }}>Customer asked to stop? Add a reason</button>
          </div>
          {checkpointDialog.showReason && <div className="driver-stop-reason">
            <label htmlFor="driver-stop-reason">Reason for the customer-requested stop</label>
            <textarea id="driver-stop-reason" value={stopReason} maxLength={500} rows={3} placeholder="Briefly explain what the customer requested…" onChange={(event) => setStopReason(event.target.value)} />
            <button type="button" className="driver-action-primary" disabled={reportingStop || Boolean(busy)} onClick={reportCustomerStop}>{reportingStop ? "Sending to support…" : "SEND REASON TO SUPPORT"}</button>
            <small>GoTrip Support will be notified. Wait for guidance before continuing.</small>
          </div>}
          <button type="button" className="driver-checkpoint-close" disabled={reportingStop} onClick={() => { setCheckpointDialog(null); setStopReason(""); }}>Go back</button>
        </section>
      </div>}
      <section className="driver-documents">
        <div className="driver-section-heading"><div><span>DRIVER VERIFICATION</span><h2>Your documents</h2></div></div>
        <p>Files are encrypted before storage and can only be accessed by you and GoTrip admins. Accepted formats: JPG, PNG, WebP, or PDF; up to 5 MB each.</p>
        <div className="driver-document-grid">{[
          ["licence", "Driving licence"], ["aadhaar", "Aadhaar"], ["car_photo", "Car photo"], ["rc", "Vehicle RC"],
        ].map(([type, label]) => {
          const existing = documents.find((item) => item.document_type === type);
          return <label className="driver-document-item" key={type}>
            <span><strong>{label}</strong><small>{existing ? `${existing.review_status === "approved" ? "Approved" : existing.review_status === "rejected" ? "Needs resubmission" : "Submitted · awaiting review"} · ${existing.file_name}` : "Not uploaded"}</small></span>
            <span className="driver-document-pick">{uploadingDocument === type ? "Uploading…" : existing ? "Replace" : "Upload"}<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={Boolean(uploadingDocument)} onChange={(event) => { uploadDocument(type, event.target.files?.[0]); event.target.value = ""; }} /></span>
          </label>;
        })}</div>
      </section>
      <footer className="driver-safety-note">Please use the dashboard only when safely stopped. Follow road rules and never interact with your phone while driving.</footer>
    </main>
  );
}
