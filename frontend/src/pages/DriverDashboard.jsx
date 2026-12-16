import { useCallback, useEffect, useState } from "react";
import { Bell, BookOpen, CarFront, Compass, FileCheck2, Headphones, LayoutDashboard, LogOut, Mail, MapPin, Menu, Moon, PanelLeftClose, Phone, Power, Settings, Star, Sun, UserRound, Wallet } from "lucide-react";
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

function mapsUrl(ride, leg = "pickup") {
  const destination = encodeURIComponent(leg === "dropoff" ? ride.to_location || "" : ride.from_location || "");
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`;
}

function historyStatus(booking) {
  if (booking.status === "cancelled" || booking.driver_status === "cancelled") return "Cancelled";
  if (booking.status === "completed" || booking.driver_status === "completed") return "Completed";
  if (booking.driver_status === "rejected") return "Declined";
  if (booking.driver_status === "offered") return "New request";
  return String(booking.driver_status || booking.status || "Upcoming").replaceAll("_", " ");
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
  const [pickupOtpInputs, setPickupOtpInputs] = useState({});
  const [tripWrapup, setTripWrapup] = useState({});
  const [history, setHistory] = useState([]);
  const [historyFilter, setHistoryFilter] = useState("all");
  const [historyLoading, setHistoryLoading] = useState(true);
  const [notifications, setNotifications] = useState([]);
  const [activePage, setActivePage] = useState("dashboard");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [driverTheme, setDriverTheme] = useState(() => localStorage.getItem("gotrip-theme") === "dark" ? "dark" : "light");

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

  const loadHistory = useCallback(async () => {
    try {
      const response = await API.get("/driver/history");
      setHistory(response.data || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not load your booking history.");
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const loadNotifications = useCallback(async () => {
    if (!user.id) return;
    try {
      const response = await API.get(`/bookings/notifications/${user.id}`);
      setNotifications(response.data || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not load your notifications.");
    }
  }, [user.id]);

  useEffect(() => { loadDashboard(true); }, [loadDashboard]);
  useEffect(() => { loadDocuments(); }, [loadDocuments]);
  useEffect(() => { loadHistory(); }, [loadHistory]);
  useEffect(() => { loadNotifications(); }, [loadNotifications]);
  useEffect(() => {
    const syncTheme = (event) => setDriverTheme(event.detail?.theme || document.documentElement.dataset.theme || "light");
    window.addEventListener("gotrip:theme-changed", syncTheme);
    return () => window.removeEventListener("gotrip:theme-changed", syncTheme);
  }, []);
  useEffect(() => {
    if (!mobileSidebarOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setMobileSidebarOpen(false);
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [mobileSidebarOpen]);
  useEffect(() => {
    const timer = window.setInterval(() => loadDashboard(), 15000);
    return () => window.clearInterval(timer);
  }, [loadDashboard]);
  useEffect(() => {
    const timer = window.setInterval(() => { loadHistory(); loadNotifications(); }, 30000);
    return () => window.clearInterval(timer);
  }, [loadHistory, loadNotifications]);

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

  async function updateRide(ride, action, extra = {}) {
    const key = `${ride.id}:${action}`;
    setBusy(key);
    setError("");
    setNotice("");
    try {
      const isDecision = action === "accepted" || action === "rejected";
      const endpoint = isDecision ? `/driver/bookings/${ride.id}/decision` : `/driver/bookings/${ride.id}/status`;
      const response = await API.patch(endpoint, isDecision ? { decision: action } : { status: action, ...extra });
      const finalFare = response.data?.fare ?? ride.total_fare;
      setNotice(action === "accepted" ? "Ride accepted. Navigate to the pickup location." : action === "rejected" ? "Ride request declined." : action === "arrived" ? "Pickup arrival recorded. Ask the customer for their OTP." : action === "dropoff_arrived" ? "Drop-off arrival recorded. Record payment and rate the customer to finish." : action === "customer_not_found" ? "Support has been notified that the customer was not found." : `Trip completed. Fare: ${money(finalFare)}.`);
      setCheckpointDialog(null);
      setStopReason("");
      await Promise.all([loadDashboard(), loadHistory()]);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not update this ride.");
    } finally {
      setBusy("");
    }
  }

  async function verifyPickupOtp(ride) {
    const otp = String(pickupOtpInputs[ride.id] || "").trim();
    if (!/^\d{6}$/.test(otp)) return setError("Enter the 6-digit OTP provided by the customer.");
    const key = `${ride.id}:pickup-otp`;
    setBusy(key);
    setError("");
    setNotice("");
    try {
      const response = await API.post(`/driver/bookings/${ride.id}/pickup-otp/verify`, { otp });
      setPickupOtpInputs((current) => ({ ...current, [ride.id]: "" }));
      setNotice(response.data?.message || "Pickup verified. Navigate to the drop-off location.");
      await loadDashboard();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not verify the pickup OTP.");
    } finally {
      setBusy("");
    }
  }

  async function completeRide(ride) {
    const values = tripWrapup[ride.id] || {};
    if (!values.paymentMethod) return setError("Choose whether you collected the fare by UPI or cash.");
    if (!values.customerRating) return setError("Rate the customer from 1 to 5 stars before completing the trip.");
    await updateRide(ride, "completed", { paymentMethod: values.paymentMethod, customerRating: values.customerRating });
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

  async function markNotificationRead(notificationId) {
    try {
      await API.patch(`/bookings/notifications/${notificationId}/read`);
      setNotifications((current) => current.map((item) => item.id === notificationId ? { ...item, is_read: true } : item));
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not update this notification.");
    }
  }

  function signOut() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    window.location.assign("/driver/signin");
  }

  function toggleDriverTheme() {
    window.dispatchEvent(new Event("gotrip:toggle-theme"));
  }

  function navigateDriverPage(page) {
    setActivePage(page);
    setMobileSidebarOpen(false);
  }

  const filteredHistory = history.filter((booking) => {
    const status = historyStatus(booking).toLowerCase();
    if (historyFilter === "completed") return status === "completed";
    if (historyFilter === "cancelled") return status === "cancelled";
    if (historyFilter === "upcoming") {
      const date = String(booking.travel_date || "").slice(0, 10);
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
      const lastDay = new Date(`${today}T00:00:00Z`);
      lastDay.setUTCDate(lastDay.getUTCDate() + 7);
      const through = lastDay.toISOString().slice(0, 10);
      return !["completed", "cancelled", "declined"].includes(status) && date >= today && date <= through;
    }
    return true;
  });
  const completedHistory = history.filter((booking) => historyStatus(booking).toLowerCase() === "completed");
  const earningsFromHistory = completedHistory.reduce((sum, booking) => sum + Number(booking.total_fare || 0), 0);
  const hasFleetVehicle = Boolean(dashboard.vehicle && [dashboard.vehicle.model, dashboard.vehicle.registration, dashboard.vehicle.category].some((value) => String(value || "").trim()));

  return (
    <main className="driver-shell">
      <div className="driver-layout">
        {mobileSidebarOpen && <button type="button" className="driver-sidebar-backdrop" aria-label="Close navigation menu" onClick={() => setMobileSidebarOpen(false)} />}
        <aside className={`driver-sidebar${mobileSidebarOpen ? " is-open" : ""}`} id="driver-navigation" aria-label="Driver navigation">
          <div className="driver-sidebar-brand"><div className="driver-sidebar-brand-name"><span className="driver-brand-icon"><CarFront size={20} /></span><span><strong>GoTrip</strong><small>Driver</small></span></div><button type="button" className="driver-sidebar-close" aria-label="Close navigation menu" onClick={() => setMobileSidebarOpen(false)}><PanelLeftClose size={18} /></button></div>
          <div className="driver-sidebar-welcome"><span className="driver-sidebar-avatar">{String(user.name || "G").trim().charAt(0).toUpperCase()}</span><span><small>Welcome back</small><strong>{user.name || "GoTrip Driver"}</strong></span></div>
          <nav>
            <span className="driver-sidebar-group-label">YOUR SPACE</span>
            <button type="button" className={activePage === "dashboard" ? "is-active" : ""} aria-current={activePage === "dashboard" ? "page" : undefined} onClick={() => navigateDriverPage("dashboard")}><LayoutDashboard size={17} />Dashboard</button>
            <button type="button" className={activePage === "rides" ? "is-active" : ""} aria-current={activePage === "rides" ? "page" : undefined} onClick={() => navigateDriverPage("rides")}><BookOpen size={17} />My Rides</button>
            <button type="button" className={activePage === "earnings" ? "is-active" : ""} aria-current={activePage === "earnings" ? "page" : undefined} onClick={() => navigateDriverPage("earnings")}><Wallet size={17} />Earnings</button>
            <button type="button" className={activePage === "documents" ? "is-active" : ""} aria-current={activePage === "documents" ? "page" : undefined} onClick={() => navigateDriverPage("documents")}><FileCheck2 size={17} />Verification</button>
            <button type="button" className={activePage === "vehicle" ? "is-active" : ""} aria-current={activePage === "vehicle" ? "page" : undefined} onClick={() => navigateDriverPage("vehicle")}><CarFront size={17} />My Vehicle</button>
            <span className="driver-sidebar-group-label driver-sidebar-quick-label">QUICK ACCESS</span>
            <button type="button" className={activePage === "notifications" ? "is-active" : ""} aria-current={activePage === "notifications" ? "page" : undefined} onClick={() => navigateDriverPage("notifications")}><Bell size={17} />Notifications{notifications.some((item) => !item.is_read) && <i aria-label="Unread notifications" />}</button>
            <button type="button" className={activePage === "settings" ? "is-active" : ""} aria-current={activePage === "settings" ? "page" : undefined} onClick={() => navigateDriverPage("settings")}><Settings size={17} />Settings</button>
          </nav>
          <div className="driver-sidebar-footer">
            <div className="driver-sidebar-safe-card"><span><Compass size={18} /></span><div><strong>Drive safe</strong><small>Plan each trip only when safely stopped.</small></div></div>
            <button type="button" className="driver-sidebar-theme" title={driverTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"} onClick={toggleDriverTheme}>{driverTheme === "dark" ? <Sun size={16} /> : <Moon size={16} />}<span>{driverTheme === "dark" ? "Light mode" : "Dark mode"}</span></button>
            <button type="button" className="driver-sidebar-signout" onClick={signOut}><LogOut size={17} />Sign out</button>
            <small className="driver-sidebar-wordmark">GOTRIP · TRAVEL MADE EASIER</small>
          </div>
        </aside>
        <div className="driver-main">
      <header id="driver-overview" className="driver-header">
        <button type="button" className="driver-mobile-menu" aria-label="Open navigation menu" aria-expanded={mobileSidebarOpen} aria-controls="driver-navigation" onClick={() => setMobileSidebarOpen(true)}><Menu size={20} /></button>
        <div className="driver-brand"><span className="driver-brand-icon"><CarFront size={22} /></span><div><strong>GoTrip Driver</strong><small>{user.name ? `Hello, ${user.name}` : "Your driver dashboard"}</small><small className="driver-active-vehicle">{[dashboard.vehicle?.model, dashboard.vehicle?.registration, dashboard.vehicle?.category].filter(Boolean).length ? `GoTrip vehicle · ${[dashboard.vehicle?.model, dashboard.vehicle?.registration, dashboard.vehicle?.category].filter(Boolean).join(" · ")}` : "GoTrip fleet vehicle not assigned yet"}</small></div></div>
        <button type="button" className={`driver-online-toggle ${dashboard.online ? "is-online" : "is-offline"}`} onClick={updateAvailability} disabled={busy === "availability"}>
          <Power size={20} /> {busy === "availability" ? "Updating…" : dashboard.online ? "GO OFFLINE" : "GO ONLINE"}
        </button>
      </header>

      {error && <div className="driver-alert is-error" role="alert">{error}</div>}
      {notice && <div className="driver-alert is-notice" role="status">{notice}</div>}

      {activePage === "dashboard" && <section className="driver-earnings" aria-label="Today's earnings">
        <div><span>TODAY’S EARNINGS</span><strong>{loading ? "—" : money(dashboard.today.earnings)}</strong></div>
        <div><span>TODAY’S TRIPS</span><strong>{loading ? "—" : dashboard.today.trips}</strong></div>
        <div><span>PENDING PAYMENT</span><strong>{loading ? "—" : money(dashboard.pendingPayment)}</strong></div>
        <div><span>RATING</span><strong>{dashboard.today.rating ? <>{dashboard.today.rating} <Star size={17} fill="currentColor" /></> : <><Star size={16} fill="currentColor" /> New Driver</>}</strong></div>
        <div className="driver-period-earnings"><span>This week: <strong>{loading ? "—" : money(dashboard.weekEarnings)}</strong></span><i aria-hidden="true">·</i><span>This month: <strong>{loading ? "—" : money(dashboard.monthEarnings)}</strong></span></div>
      </section>}

      {activePage === "earnings" && <section id="driver-earnings" className="driver-info-panel driver-earnings-panel">
        <div><span>YOUR PAYMENTS</span><h2>Earnings</h2></div>
        <div className="driver-earnings-summary">
          <article><span>Today</span><strong>{money(dashboard.today.earnings)}</strong></article>
          <article><span>This week</span><strong>{money(dashboard.weekEarnings)}</strong></article>
          <article><span>This month</span><strong>{money(dashboard.monthEarnings)}</strong></article>
          <article><span>Pending payment</span><strong>{money(dashboard.pendingPayment)}</strong></article>
        </div>
        <h3>Completed trips · {money(earningsFromHistory)} total</h3>
        {completedHistory.length === 0 ? <p className="driver-empty">Completed trip earnings will appear here after your first trip.</p> : <div className="driver-history-list">{completedHistory.map((booking) => <article className="driver-history-item" key={booking.id}>
          <div className="driver-history-item-top"><strong>{booking.booking_reference || `Booking #${booking.id}`}</strong><span className="driver-history-status">{booking.driver_payout_status === "paid" ? "Paid" : "Payment pending"}</span></div>
          <p>{booking.from_location} <b>→</b> {booking.to_location}</p>
          <div className="driver-history-meta"><span>{pickupLabel(booking.travel_date, booking.travel_time)}</span><strong>{money(booking.total_fare)}</strong></div>
        </article>)}</div>}
      </section>}

      {activePage === "rides" && <section id="driver-rides" className="driver-rides">
        <div className="driver-section-heading"><div><span>YOUR RIDES</span><h1>Today & tomorrow</h1></div><span className={`driver-status-chip ${dashboard.online ? "is-online" : "is-offline"}`}>{dashboard.online ? "ONLINE" : "OFFLINE"}</span></div>
        {loading && <p className="driver-empty">Loading your rides…</p>}
        {!loading && dashboard.rides.length === 0 && <p className="driver-empty">{dashboard.online ? "No assigned rides or new requests right now." : "You’re offline. Your assigned rides will appear here."}</p>}
        {!loading && dashboard.rides.map((ride) => (
          <article className="driver-ride-card" key={ride.id}>
            <div className="driver-ride-top"><span>{ride.driver_status === "offered" ? "NEW RIDE REQUEST" : ride.driver_status === "started" ? "TRIP IN PROGRESS" : ride.driver_status === "dropoff_arrived" ? "AT DROP-OFF · FINAL STEPS" : ride.driver_status === "arrived" ? "AT PICKUP · VERIFY CUSTOMER" : "ACCEPTED RIDE"}</span><strong>{money(ride.total_fare)}</strong></div>
            <div className="driver-route"><div><MapPin size={17} /><section><small>PICKUP</small><strong>{ride.from_location}</strong></section></div><div><MapPin size={17} /><section><small>DROP-OFF</small><strong>{ride.to_location}</strong></section></div></div>
            <div className="driver-ride-meta"><span>{pickupLabel(ride.travel_date, ride.travel_time)}</span><span>{ride.vehicle_type} · {Number(ride.distance_km || 0).toLocaleString("en-IN")} km</span></div>
            <div className="driver-ride-actions">
              {ride.driver_status === "offered" && dashboard.online && <>
                <button type="button" className="driver-action-primary" disabled={Boolean(busy)} onClick={() => updateRide(ride, "accepted")}>{busy === `${ride.id}:accepted` ? "Accepting…" : "ACCEPT"}</button>
                <button type="button" className="driver-action-secondary" disabled={Boolean(busy)} onClick={() => updateRide(ride, "rejected")}>{busy === `${ride.id}:rejected` ? "Declining…" : "REJECT"}</button>
              </>}
              {ride.driver_status === "accepted" && <>
                <a className="driver-action-navigation" href={mapsUrl(ride, "pickup")} target="_blank" rel="noreferrer">NAVIGATE TO PICKUP</a>
                <button type="button" className="driver-action-primary" disabled={Boolean(busy)} onClick={() => updateRide(ride, "arrived")}>{busy === `${ride.id}:arrived` ? "Updating…" : "REACHED PICKUP"}</button>
              </>}
              {ride.driver_status === "arrived" && <div className="driver-inline-flow driver-pickup-verification">
                <p>Ask the customer for their pickup OTP to confirm they have boarded.</p>
                <label htmlFor={`pickup-otp-${ride.id}`}>Customer pickup OTP</label>
                <div className="driver-otp-form"><input id={`pickup-otp-${ride.id}`} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={pickupOtpInputs[ride.id] || ""} aria-label="Six-digit customer pickup OTP" onChange={(event) => setPickupOtpInputs((current) => ({ ...current, [ride.id]: event.target.value.replace(/\D/g, "").slice(0, 6) }))} placeholder="6-digit OTP" /><button type="button" className="driver-action-primary" disabled={Boolean(busy)} onClick={() => verifyPickupOtp(ride)}>{busy === `${ride.id}:pickup-otp` ? "Verifying…" : "VERIFY & START TRIP"}</button></div>
                <button type="button" className="driver-action-secondary" disabled={Boolean(busy)} onClick={() => updateRide(ride, "customer_not_found")}>{busy === `${ride.id}:customer_not_found` ? "Reporting…" : "CUSTOMER NOT FOUND"}</button>
              </div>}
              {ride.driver_status === "started" && <>
                <a className="driver-action-navigation" href={mapsUrl(ride, "dropoff")} target="_blank" rel="noreferrer">NAVIGATE TO DROP-OFF</a>
                <button type="button" className="driver-action-primary" disabled={Boolean(busy)} onClick={() => updateRide(ride, "dropoff_arrived")}>{busy === `${ride.id}:dropoff_arrived` ? "Updating…" : "ARRIVED AT DROP-OFF"}</button>
              </>}
              {ride.driver_status === "dropoff_arrived" && <div className="driver-inline-flow driver-trip-wrapup">
                <strong>Finish this trip</strong>
                <span className="driver-wrapup-fare">Fare to collect: {money(ride.total_fare)}</span>
                <fieldset><legend>Payment collected by</legend><div className="driver-payment-choice">
                  {[['upi', 'UPI'], ['cash', 'Cash']].map(([method, label]) => <button key={method} type="button" className={(tripWrapup[ride.id]?.paymentMethod || "") === method ? "is-selected" : ""} aria-pressed={(tripWrapup[ride.id]?.paymentMethod || "") === method} onClick={() => setTripWrapup((current) => ({ ...current, [ride.id]: { ...current[ride.id], paymentMethod: method } }))}>{label}</button>)}
                </div></fieldset>
                <fieldset><legend>Rate the customer</legend><div className="driver-customer-rating" role="group" aria-label="Rate customer from one to five stars">
                  {[1, 2, 3, 4, 5].map((rating) => <button key={rating} type="button" className={Number(tripWrapup[ride.id]?.customerRating || 0) >= rating ? "is-selected" : ""} aria-label={`${rating} star${rating > 1 ? "s" : ""}`} aria-pressed={Number(tripWrapup[ride.id]?.customerRating || 0) === rating} onClick={() => setTripWrapup((current) => ({ ...current, [ride.id]: { ...current[ride.id], customerRating: rating } }))}>★</button>)}
                </div></fieldset>
                <button type="button" className="driver-action-primary" disabled={Boolean(busy)} onClick={() => completeRide(ride)}>{busy === `${ride.id}:completed` ? "Completing…" : "COMPLETE TRIP"}</button>
              </div>}
              {["arrived", "started"].includes(ride.driver_status) && <button type="button" className="driver-stop-report-button" onClick={() => { setStopReason(""); setCheckpointDialog({ ride, checkpoint: ride.driver_status === "arrived" ? "pickup" : "dropoff" }); }}>Customer requested a stop? Report it</button>}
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
        <section className="driver-history" aria-labelledby="driver-history-heading">
          <div className="driver-history-heading"><div><span>YOUR BOOKINGS</span><h2 id="driver-history-heading">Ride history</h2></div><span>{history.length} total</span></div>
          <div className="driver-history-filters" role="group" aria-label="Filter ride history">
            {[["all", "All"], ["upcoming", "Upcoming · 7 days"], ["completed", "Completed"], ["cancelled", "Cancelled"]].map(([key, label]) => <button key={key} type="button" className={historyFilter === key ? "is-active" : ""} onClick={() => setHistoryFilter(key)}>{label}</button>)}
          </div>
          {historyLoading ? <p className="driver-empty">Loading your booking history…</p> : filteredHistory.length === 0 ? <p className="driver-empty">No {historyFilter === "all" ? "bookings" : `${historyFilter} bookings`} to show.</p> : <div className="driver-history-list">{filteredHistory.map((booking) => {
            const status = historyStatus(booking);
            return <article className="driver-history-item" key={booking.id}>
              <div className="driver-history-item-top"><strong>{booking.booking_reference || `Booking #${booking.id}`}</strong><span className={`driver-history-status status-${status.toLowerCase().replaceAll(" ", "-")}`}>{status}</span></div>
              <p>{booking.from_location} <b>→</b> {booking.to_location}</p>
              <div className="driver-history-meta"><span>{pickupLabel(booking.travel_date, booking.travel_time)}</span><span>{booking.vehicle_type || "Vehicle"} · {Number(booking.distance_km || 0).toLocaleString("en-IN")} km</span><strong>{money(booking.total_fare)}</strong></div>
              {(booking.driver_cancel_request_reason || booking.refund_status === "pending" || booking.refund_status === "processed") && <div className="driver-history-note">
                {booking.driver_cancel_request_reason && <span>Cancellation reason: {booking.driver_cancel_request_reason}</span>}
                {booking.refund_status && booking.refund_status !== "not_required" && <span>Refund: {booking.refund_status.replaceAll("_", " ")}{booking.refund_amount ? ` · ${money(booking.refund_amount)}` : ""}</span>}
              </div>}
            </article>;
          })}</div>}
        </section>
      </section>}
      {checkpointDialog && <div className="driver-checkpoint-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !reportingStop) { setCheckpointDialog(null); setStopReason(""); } }}>
        <section className="driver-checkpoint-modal" role="dialog" aria-modal="true" aria-labelledby="driver-checkpoint-title">
          <span className="driver-checkpoint-eyebrow">GOTRIP SUPPORT</span>
          <h2 id="driver-checkpoint-title">Customer requested a stop</h2>
          <p>Report the request at the {checkpointDialog.checkpoint === "pickup" ? "pickup" : "drop-off"}. GoTrip Support will be notified.</p>
          <div className="driver-stop-reason">
            <label htmlFor="driver-stop-reason">Reason for the requested stop</label>
            <textarea id="driver-stop-reason" value={stopReason} maxLength={500} rows={3} placeholder="Briefly explain what the customer requested…" onChange={(event) => setStopReason(event.target.value)} />
            <button type="button" className="driver-action-primary" disabled={reportingStop || Boolean(busy)} onClick={reportCustomerStop}>{reportingStop ? "Sending to support…" : "SEND REASON TO SUPPORT"}</button>
            <small>Wait for support guidance before changing the trip route.</small>
          </div>
          <button type="button" className="driver-checkpoint-close" disabled={reportingStop} onClick={() => { setCheckpointDialog(null); setStopReason(""); }}>Go back</button>
        </section>
      </div>}
      {activePage === "documents" && <section id="driver-documents" className="driver-documents">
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
      </section>}
      {activePage === "vehicle" && <section id="driver-vehicle" className="driver-info-panel driver-page-panel driver-vehicle-panel">
        <div className="driver-page-heading"><span>GOTRIP FLEET</span><h2>My Vehicle</h2><p>Your active company vehicle and assignment details.</p></div>
        {hasFleetVehicle ? <article className="driver-vehicle-card">
          <div className="driver-vehicle-icon"><CarFront size={28} /></div>
          <div className="driver-vehicle-main"><span className="driver-vehicle-active"><i /> Active GoTrip vehicle</span><h3>{dashboard.vehicle.model || "Company vehicle"}</h3><strong className="driver-vehicle-registration">{dashboard.vehicle.registration || "Registration pending"}</strong></div>
          <div className="driver-vehicle-category"><small>VEHICLE CATEGORY</small><strong>{dashboard.vehicle.category || "Not specified"}</strong></div>
          <p>This vehicle is owned and managed by GoTrip. Contact support if these details need correction.</p>
        </article> : <div className="driver-vehicle-empty">
          <span className="driver-vehicle-icon"><CarFront size={28} /></span>
          <h3>No vehicle assigned yet</h3>
          <p>A GoTrip fleet vehicle will appear here after an admin assigns one to your driver account.</p>
          <a href="mailto:support@gotriptravel.in">Contact GoTrip Support</a>
        </div>}
      </section>}
      {activePage === "notifications" && <section id="driver-notifications" className="driver-info-panel">
        <div className="driver-history-heading"><div><span>UPDATES</span><h2>Notifications & Alerts</h2></div><button type="button" onClick={loadNotifications}>Refresh</button></div>
        {notifications.length === 0 ? <p className="driver-empty">You’re all caught up. New ride requests and account updates will appear here.</p> : <div className="driver-notification-list">{notifications.map((notification) => <article key={notification.id} className={notification.is_read ? "is-read" : ""}><div><strong>{notification.title || "GoTrip update"}</strong><p>{notification.message}</p><small>{pickupLabel(String(notification.created_at || "").slice(0, 10), String(notification.created_at || "").slice(11, 16))}</small></div>{!notification.is_read && <button type="button" onClick={() => markNotificationRead(notification.id)}>Mark read</button>}</article>)}</div>}
      </section>}
      {activePage === "settings" && <section id="driver-settings" className="driver-info-panel driver-page-panel driver-settings-panel">
        <div className="driver-page-heading"><span>ACCOUNT</span><h2>Settings</h2><p>Manage your profile, appearance, and support options.</p></div>
        <div className="driver-settings-grid">
          <article className="driver-settings-card driver-profile-card">
            <div className="driver-settings-card-heading"><span className="driver-settings-icon"><UserRound size={20} /></span><div><h3>Driver profile</h3><p>Your account details</p></div></div>
            <div className="driver-profile-fields">
              <div><UserRound size={16} /><span><small>Full name</small><strong>{user.name || "Driver"}</strong></span></div>
              <div><Phone size={16} /><span><small>Phone number</small><strong>{user.mobile || user.phone || "Not provided"}</strong></span></div>
              <div><Mail size={16} /><span><small>Email address</small><strong>{user.email || "Not provided"}</strong></span></div>
            </div>
          </article>
          <article className="driver-settings-card">
            <div className="driver-settings-card-heading"><span className="driver-settings-icon"><Moon size={20} /></span><div><h3>Appearance</h3><p>Choose the theme that feels comfortable.</p></div></div>
            <button type="button" className="driver-appearance-button" onClick={toggleDriverTheme}>{driverTheme === "dark" ? <Sun size={17} /> : <Moon size={17} />}{driverTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}</button>
          </article>
          <article className="driver-settings-card">
            <div className="driver-settings-card-heading"><span className="driver-settings-icon"><Headphones size={20} /></span><div><h3>Need help?</h3><p>Contact GoTrip Support</p></div></div>
            <div className="driver-support-actions"><a href="mailto:support@gotriptravel.in"><Mail size={15} />Email support</a><a href="tel:+918465826241"><Phone size={15} />Call support</a></div>
          </article>
        </div>
      </section>}
      <footer className="driver-safety-note">Please use the dashboard only when safely stopped. Follow road rules and never interact with your phone while driving.</footer>
        </div>
      </div>
    </main>
  );
}
