import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import API from "../services/api";
import LocationInput from "../components/LocationInput";
import Sidebar from "../components/Sidebar";
import OtpCodeInput from "../components/OtpCodeInput";
import { Bell, Phone, ClipboardList, Headphones, Star, CalendarDays, ChevronLeft, ChevronRight, ShieldCheck, ArrowRight, Clock3, BadgeCheck, LifeBuoy, Sparkles, X, MapPin, IndianRupee } from "lucide-react";

function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch (error) {
    console.error("Invalid stored user data:", error);
    return null;
  }
}

function readBookingDraft() {
  try { return JSON.parse(sessionStorage.getItem("gotrip-booking-draft") || "{}"); }
  catch { return {}; }
}

function getRouteSvgPoints(coordinates = []) {
  if (coordinates.length < 2) return "24,80 576,80";
  const sampled = coordinates.length > 90
    ? coordinates.filter((_, index) => index % Math.ceil(coordinates.length / 90) === 0 || index === coordinates.length - 1)
    : coordinates;
  const longitudes = sampled.map(([longitude]) => longitude);
  const latitudes = sampled.map(([, latitude]) => latitude);
  const minLongitude = Math.min(...longitudes);
  const maxLongitude = Math.max(...longitudes);
  const minLatitude = Math.min(...latitudes);
  const maxLatitude = Math.max(...latitudes);
  const width = 600;
  const height = 160;
  const padding = 26;
  const longitudeSpan = Math.max(maxLongitude - minLongitude, 0.01);
  const latitudeSpan = Math.max(maxLatitude - minLatitude, 0.01);
  const scale = Math.min((width - padding * 2) / longitudeSpan, (height - padding * 2) / latitudeSpan);
  const drawnWidth = longitudeSpan * scale;
  const drawnHeight = latitudeSpan * scale;
  const left = (width - drawnWidth) / 2;
  const top = (height - drawnHeight) / 2;
  return sampled.map(([longitude, latitude]) => {
    const x = left + (longitude - minLongitude) * scale;
    const y = top + (maxLatitude - latitude) * scale;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
}

function getMapLabelPosition(point = [], placement = "above") {
  const x = Number(point[0]) || 0;
  const y = Number(point[1]) || 80;
  return { x: Math.max(10, Math.min(590, x)), y: Math.max(18, Math.min(150, y + (placement === "below" ? 20 : -14))) };
}

function shortMapName(value = "") {
  const firstPart = String(value).split(",")[0].trim();
  return firstPart.length > 32 ? `${firstPart.slice(0, 30)}…` : firstPart;
}

function parseClockValue(value = "10:00") {
  const [rawHour, rawMinute] = String(value || "10:00").split(":");
  const hour24 = Number(rawHour);
  const hour = Number.isFinite(hour24) && hour24 >= 0 && hour24 <= 23 ? hour24 : 10;
  const minuteValue = Number(rawMinute);
  const minute = Number.isFinite(minuteValue) && minuteValue >= 0 && minuteValue <= 59 ? minuteValue : 0;
  return { hour: String(hour % 12 || 12).padStart(2, "0"), minute: String(minute).padStart(2, "0"), period: hour >= 12 ? "PM" : "AM" };
}

function ClockTimePicker({ value, onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(() => parseClockValue(value));
  useEffect(() => {
    if (!isOpen) setDraft(parseClockValue(value));
  }, [value, isOpen]);
  useEffect(() => {
    if (!isOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isOpen]);

  const timeLabel = new Date(`2000-01-01T${value || "10:00"}:00`).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
  const saveTime = () => {
    const hour12 = Number(draft.hour) % 12;
    const hour24 = hour12 + (draft.period === "PM" ? 12 : 0);
    onChange(`${String(hour24).padStart(2, "0")}:${draft.minute}`);
    setIsOpen(false);
  };

  return (
    <div className="dashboard-time-picker">
      <button className="dashboard-time-trigger" type="button" aria-haspopup="dialog" aria-expanded={isOpen} aria-controls="dashboard-time-picker-panel" onClick={() => setIsOpen((open) => !open)}>
        <Clock3 size={16} aria-hidden="true" />
        <span>{timeLabel}</span>
        <span className="dashboard-time-trigger-hint">Change</span>
      </button>
      {isOpen && (
        <div className="dashboard-time-panel" id="dashboard-time-picker-panel" role="dialog" aria-label="Choose pickup time">
          <div className="dashboard-time-panel-heading"><Clock3 size={18} /><div><strong>Set your pickup time</strong><span>Choose an hour, minute and AM / PM below.</span></div></div>
          <div className="dashboard-time-selects">
            <label><span>Hour</span><select value={draft.hour} onChange={(event) => setDraft((current) => ({ ...current, hour: event.target.value }))}>{Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, "0")).map((hour) => <option key={hour} value={hour}>{hour}</option>)}</select></label>
            <label><span>Minute</span><select value={draft.minute} onChange={(event) => setDraft((current) => ({ ...current, minute: event.target.value }))}>{Array.from({ length: 60 }, (_, index) => String(index).padStart(2, "0")).map((minute) => <option key={minute} value={minute}>{minute}</option>)}</select></label>
            <label className="dashboard-time-period"><span>AM / PM</span><select value={draft.period} onChange={(event) => setDraft((current) => ({ ...current, period: event.target.value }))}><option value="AM">AM</option><option value="PM">PM</option></select></label>
          </div>
          <div className="dashboard-time-panel-footer"><span>Selected time<br /><strong>{draft.hour}:{draft.minute} {draft.period}</strong></span><button type="button" onClick={saveTime}>Apply time</button></div>
        </div>
      )}
    </div>
  );
}

function dateFromValue(value) {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

function dateToValue(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function TravelDatePicker({ value, onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const [viewDate, setViewDate] = useState(() => dateFromValue(value) || new Date());
  useEffect(() => {
    if (!isOpen && value) setViewDate(dateFromValue(value));
  }, [value, isOpen]);
  useEffect(() => {
    if (!isOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isOpen]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const monthStart = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1, 12);
  const gridStart = new Date(monthStart);
  gridStart.setDate(monthStart.getDate() - monthStart.getDay());
  const days = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart);
    date.setDate(gridStart.getDate() + index);
    return date;
  });
  const selectedDate = dateFromValue(value);
  const dateLabel = value
    ? `${value.slice(8, 10)}-${value.slice(5, 7)}-${value.slice(0, 4)}`
    : "Choose a date";
  const monthLabel = viewDate.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const currentMonthStart = new Date(today.getFullYear(), today.getMonth(), 1, 12);
  const displayedMonthStart = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1, 12);
  const canGoBack = displayedMonthStart > currentMonthStart;

  const selectDate = (date) => {
    onChange(dateToValue(date));
    setIsOpen(false);
  };
  const moveMonth = (amount) => setViewDate((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1, 12));

  return (
    <div className="dashboard-date-picker">
      <button className="dashboard-date-trigger" type="button" aria-haspopup="dialog" aria-expanded={isOpen} aria-controls="dashboard-date-picker-panel" onClick={() => setIsOpen((open) => !open)}>
        <CalendarDays size={16} aria-hidden="true" />
        <span>{dateLabel}</span>
        <span className="dashboard-date-trigger-hint">{value ? "Change" : "Pick date"}</span>
      </button>
      {isOpen && (
        <div className="dashboard-calendar-panel" id="dashboard-date-picker-panel" role="dialog" aria-label="Choose travel date">
          <div className="dashboard-calendar-heading">
            <div><strong>Choose travel date</strong><span>Past dates aren’t available</span></div>
            <div className="dashboard-calendar-nav">
              <button type="button" aria-label="Previous month" disabled={!canGoBack} onClick={() => moveMonth(-1)}><ChevronLeft size={17} /></button>
              <button type="button" aria-label="Next month" onClick={() => moveMonth(1)}><ChevronRight size={17} /></button>
            </div>
          </div>
          <div className="dashboard-calendar-month" aria-live="polite">{monthLabel}</div>
          <div className="dashboard-calendar-grid" role="grid" aria-label={monthLabel}>
            {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((day) => <span className="dashboard-calendar-weekday" role="columnheader" key={day}>{day}</span>)}
            {days.map((date) => {
              const isCurrentMonth = date.getMonth() === viewDate.getMonth();
              const isPast = date < today;
              const isToday = dateToValue(date) === dateToValue(today);
              const isSelected = selectedDate && dateToValue(date) === dateToValue(selectedDate);
              return (
                <button
                  className={`dashboard-calendar-day${isCurrentMonth ? "" : " is-outside"}${isToday ? " is-today" : ""}${isSelected ? " is-selected" : ""}`}
                  type="button"
                  role="gridcell"
                  key={dateToValue(date)}
                  disabled={isPast}
                  aria-label={date.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}
                  aria-pressed={Boolean(isSelected)}
                  onClick={() => selectDate(date)}
                >{date.getDate()}</button>
              );
            })}
          </div>
          <div className="dashboard-calendar-footer">
            <button className="dashboard-calendar-clear" type="button" onClick={() => { onChange(""); setIsOpen(false); }}>Clear</button>
            <button className="dashboard-calendar-today" type="button" onClick={() => selectDate(today)}>Today</button>
          </div>
        </div>
      )}
    </div>
  );
}

function estimateTollRange(distanceKm) {
  const distance = Number(distanceKm) || 0;
  if (distance < 50) return { low: 0, high: 0 };
  const estimatedPlazas = Math.max(1, Math.round(distance / 70));
  return { low: estimatedPlazas * 80, high: estimatedPlazas * 150 };
}

function formatJourneyDuration(minutes) {
  const totalMinutes = Math.max(1, Math.round(Number(minutes) || 1));
  const hours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;
  if (!hours) return `${remainingMinutes} min`;
  return remainingMinutes ? `${hours} hr ${remainingMinutes} min` : `${hours} hr`;
}

function estimateArrivalTime(travelDate, tripTime, durationMinutes) {
  const [hours = "10", minutes = "0"] = String(tripTime || "10:00").split(":");
  const departure = travelDate ? new Date(`${travelDate}T${tripTime || "10:00"}:00`) : new Date();
  if (Number.isNaN(departure.getTime())) return "Set pickup time";
  departure.setHours(Number(hours), Number(minutes), 0, 0);
  departure.setMinutes(departure.getMinutes() + durationMinutes);
  const time = departure.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
  if (!travelDate) {
    const nextDay = departure.getDate() !== new Date().getDate();
    return `${time}${nextDay ? " (+1 day)" : ""}`;
  }
  return departure.toLocaleString("en-IN", {
    day: "2-digit", month: "short", hour: "numeric", minute: "2-digit", hour12: true
  });
}

export default function Dashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const user = getStoredUser();

  const [tripType, setTripType] = useState("outstation");
  const [from, setFrom] = useState(() => readBookingDraft().from || "");
  const [fromCoords, setFromCoords] = useState(null);
  const [to, setTo] = useState(() => readBookingDraft().to || "");
  const [toCoords, setToCoords] = useState(null);
  const [localPackage, setLocalPackage] = useState("4_40");
  const [travelDate, setTravelDate] = useState(() => readBookingDraft().travelDate || "");
  const [tripTime, setTripTime] = useState(() => readBookingDraft().tripTime || "10:00");

  const [distance, setDistance] = useState(0);
  const [routeDurationMinutes, setRouteDurationMinutes] = useState(null);
  const [routeViaPlace, setRouteViaPlace] = useState("");
  const [routeViaKind, setRouteViaKind] = useState("");
  const [loadingRoutePlace, setLoadingRoutePlace] = useState(false);
  const [routeGeometry, setRouteGeometry] = useState([]);
  const [routeCoordinates, setRouteCoordinates] = useState(null);
  const [routeSource, setRouteSource] = useState("estimate");
  const [pricing, setPricing] = useState([]);
  const [searched, setSearched] = useState(false);
  const [searchingRoute, setSearchingRoute] = useState(false);
  const [routeError, setRouteError] = useState("");
  const routeSearchController = useRef(null);
  const [loadingPricing, setLoadingPricing] = useState(true);
  const [bookingVehicle, setBookingVehicle] = useState(null);

  // Modals state hooks
  const [showInstructionsModal, setShowInstructionsModal] = useState(false);
  const [pendingVehicle, setPendingVehicle] = useState(null);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [showTripChoiceModal, setShowTripChoiceModal] = useState(false);
  const [tripDirection, setTripDirection] = useState("one_way");
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [transactionRef, setTransactionRef] = useState("");
  const [paymentFormError, setPaymentFormError] = useState("");
  const [showBookingOtpModal, setShowBookingOtpModal] = useState(false);
  const [bookingOtp, setBookingOtp] = useState("");
  const [bookingOtpError, setBookingOtpError] = useState("");
  const [bookingOtpLoading, setBookingOtpLoading] = useState(false);
  const [bookingOtpCooldown, setBookingOtpCooldown] = useState(0);

  const [showSupportModal, setShowSupportModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [supportSubject, setSupportSubject] = useState("Booking Modification");
  const [supportMessage, setSupportMessage] = useState("");
  const [supportBookingReference, setSupportBookingReference] = useState("");
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [feedbackComments, setFeedbackComments] = useState("");

  const [notifications, setNotifications] = useState([]);
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const [notificationFilter, setNotificationFilter] = useState("all");
  const [selectedAlert, setSelectedAlert] = useState(null);

  const [showContactModal, setShowContactModal] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState([
    { sender: "bot", text: "Hello! I am your GoTrip Assistant. Type 'agent' anytime to connect with an admin." }
  ]);
  const [inputMessage, setInputMessage] = useState("");
  const [chatLoading, setChatLoading] = useState(false);

  const [successModalMessage, setSuccessModalMessage] = useState("");
  const [successActionCallback, setSuccessActionCallback] = useState(null);

  useEffect(() => {
    if (new URLSearchParams(location.search).get("feedback") !== "1") return;
    setShowFeedbackModal(true);
    navigate(location.pathname, { replace: true });
  }, [location.pathname, location.search, navigate]);

  useEffect(() => {
    if (bookingOtpCooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setBookingOtpCooldown((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [bookingOtpCooldown]);

  function clearRoutePreview() {
    routeSearchController.current?.abort();
    routeSearchController.current = null;
    setSearchingRoute(false);
    setSearched(false);
    setDistance(0);
    setRouteDurationMinutes(null);
    setRouteGeometry([]);
    setRouteCoordinates(null);
    setRouteSource("estimate");
    setRouteViaPlace("");
    setRouteViaKind("");
    setRouteError("");
  }

  function handlePickupChange(value, coordinates = null) {
    setFrom(value);
    setFromCoords(coordinates);
    clearRoutePreview();
  }

  function handleDestinationChange(value, coordinates = null) {
    setTo(value);
    setToCoords(coordinates);
    clearRoutePreview();
  }

  useEffect(() => {
    try {
      const previousDraft = readBookingDraft();
      const nextDraft = { ...previousDraft, from, to, travelDate, tripTime };
      if (previousDraft.from !== from) delete nextDraft.pickupCoords;
      sessionStorage.setItem("gotrip-booking-draft", JSON.stringify(nextDraft));
    }
    catch (error) { console.warn("Unable to save the booking draft for this tab", error); }
  }, [from, to, travelDate, tripTime]);

  useEffect(() => {
    const selectedDestination = location.state?.exploreDestination;
    if (!selectedDestination) return;
    setTripType("outstation");
    setTo(selectedDestination);
    setToCoords(null);
    if (location.state.pickup) {
      setFrom(location.state.pickup);
      setFromCoords(null);
    }
    setSearched(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
    window.requestAnimationFrame(() => document.querySelector(".dashboard-route-form input")?.focus({ preventScroll: true }));
    navigate("/dashboard", { replace: true, state: null });
  }, [location.state, navigate]);

  useEffect(() => {
    async function loadPricing() {
      try {
        setLoadingPricing(true);
        const response = await API.get(`/pricing?tripType=${tripType}`);
        setPricing(response.data);
      } catch (error) {
        console.error("Pricing error:", error);
      } finally {
        setLoadingPricing(false);
      }
    }
    loadPricing();
  }, [tripType]);

  useEffect(() => {
    async function loadNotifications() {
      if (!user?.id) return;
      try {
        const response = await API.get(`/bookings/notifications/${user.id}`);
        setNotifications(response.data || []);
      } catch (err) {
        console.error("Failed to load notifications", err);
      }
    }
    loadNotifications();
    const interval = setInterval(loadNotifications, 10000);
    return () => clearInterval(interval);
  }, [user?.id]);

  useEffect(() => {
    if (!searched) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setSearched(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [searched]);

  useEffect(() => {
    if (routeGeometry.length < 2) {
      setRouteViaPlace("");
      setRouteViaKind("");
      setLoadingRoutePlace(false);
      return undefined;
    }

    const controller = new AbortController();
    const midpoint = routeGeometry[Math.floor(routeGeometry.length / 2)];
    const [longitude, latitude] = midpoint;
    setRouteViaPlace("");
    setRouteViaKind("");
    setLoadingRoutePlace(true);

    const lookupTimer = setTimeout(async () => {
      try {
        const response = await axios.get("https://nominatim.openstreetmap.org/reverse", {
          params: { format: "jsonv2", lat: latitude, lon: longitude, zoom: 16, addressdetails: 1, extratags: 1 },
          headers: { "Accept-Language": "en" },
          timeout: 5000,
          signal: controller.signal
        });
        const address = response.data?.address || {};
        const viaName = address.village || address.town || address.city || address.municipality || address.locality || address.suburb || "";
        const category = String(response.data?.category || response.data?.class || "").toLowerCase();
        const isLandmark = Boolean(response.data?.name && ["amenity", "historic", "tourism", "leisure"].includes(category));
        const placeName = isLandmark ? response.data.name : viaName;
        const selectedCities = [from.split(",")[0], to.split(",")[0]].map((name) => name.trim().toLowerCase());
        if (placeName && !selectedCities.includes(placeName.toLowerCase())) {
          setRouteViaPlace(placeName);
          setRouteViaKind(isLandmark ? "landmark" : "locality");
        }
      } catch (error) {
        if (!axios.isCancel(error) && error.name !== "CanceledError") console.warn("Route place lookup unavailable", error.message);
      } finally {
        if (!controller.signal.aborted) setLoadingRoutePlace(false);
      }
    }, 1100);

    return () => {
      clearTimeout(lookupTimer);
      controller.abort();
    };
  }, [routeGeometry, routeSource, from, to]);

  const handleViewAlert = async (alertItem) => {
    setSelectedAlert(alertItem);
    setShowNotificationsModal(false);
    if (!alertItem.is_read) {
      try {
        await API.patch(`/bookings/notifications/${alertItem.id}/read`);
        setNotifications(prev =>
          prev.map(n => n.id === alertItem.id ? { ...n, is_read: true } : n)
        );
      } catch (err) {
        console.error("Failed to mark notification as read", err);
      }
    }
  };

  const filteredNotifications = notifications.filter(n => {
    if (notificationFilter === "unread") return !n.is_read;
    if (notificationFilter === "read") return n.is_read;
    return true;
  });

  async function searchRoute(e) {
    e.preventDefault();
    if (searchingRoute) return;
    if (!from.trim()) { alert("Please enter your pickup location."); return; }

    if (tripType === "outstation") {
      if (!to.trim()) { alert("Please select a destination location."); return; }
      const controller = new AbortController();
      routeSearchController.current?.abort();
      routeSearchController.current = controller;
      setSearchingRoute(true);
      setSearched(false);
      setDistance(0);
      setRouteDurationMinutes(null);
      setRouteGeometry([]);
      setRouteCoordinates(null);
      setRouteSource("estimate");
      setRouteError("");
      try {
        const response = await API.post("/location/calculate-distance", {
          origin: from.trim(),
          destination: to.trim(),
          originCoords: fromCoords,
          destinationCoords: toCoords,
        }, { signal: controller.signal });
        if (response.data?.routeSource !== "road" || !Array.isArray(response.data?.routeGeometry) || response.data.routeGeometry.length < 2) {
          throw new Error("The map service did not return a driving route. Please try again.");
        }
        setDistance(response.data.distanceKm);
        setRouteDurationMinutes(Number(response.data.durationMinutes) || null);
        setRouteGeometry(response.data.routeGeometry);
        setRouteCoordinates(response.data.originCoords && response.data.destinationCoords
          ? {
              origin: response.data.originCoords,
              destination: response.data.destinationCoords,
              approximate: response.data.originCoords.source === "city-center" || response.data.destinationCoords.source === "city-center",
            }
          : null);
        setFromCoords(response.data.originCoords || fromCoords);
        setToCoords(response.data.destinationCoords || toCoords);
        setRouteSource("road");
        setSearched(true);
      } catch (error) {
        if (error.name !== "CanceledError" && error.code !== "ERR_CANCELED") {
          setRouteError(error.response?.data?.message || error.message || "Could not calculate the road route. Please check the locations and try again.");
        }
      } finally {
        if (routeSearchController.current === controller) {
          routeSearchController.current = null;
          setSearchingRoute(false);
        }
      }
    } else {
      let packageKm = 40;
      if (localPackage === "8_80") packageKm = 80;
      if (localPackage === "12_120") packageKm = 120;
      if (localPackage === "24_240") packageKm = 240;
      if (localPackage === "48_480") packageKm = 480;
      setRouteError("");
      setDistance(packageKm);
      setSearched(true);
    }
  }

  function handleBookClick(vehicle) {
    if (!from || (tripType === "outstation" && !to)) { alert("Please complete your location selection."); return; }
    if (!travelDate) { alert("Please select a travel date."); return; }
    const token = localStorage.getItem("token");
    if (!token) { alert("Please sign in before booking."); navigate("/signin"); return; }
    setSearched(false);
    setPendingVehicle(vehicle);
    setTransactionRef("");
    setShowPaymentModal(false);
    setTripDirection("one_way");
    if (tripType === "outstation") setShowTripChoiceModal(true);
    else setShowTermsModal(true);
  }

  function continueFromTripChoice() {
    setShowTripChoiceModal(false);
    setShowTermsModal(true);
  }

  function closeTripChoiceModal() {
    setShowTripChoiceModal(false);
    returnToRouteResults();
  }

  function bookingRequestPayload() {
    const tripLabel = tripType === "local"
      ? `Local Rental (${localPackage.replace("_", " Hrs / ")} KM)`
      : to.trim();
    return {
      tripType,
      tripDirection,
      from: from.trim(),
      fromLat: routeCoordinates?.origin?.lat ?? null,
      fromLng: routeCoordinates?.origin?.lng ?? null,
      to: tripLabel,
      toLat: routeCoordinates?.destination?.lat ?? null,
      toLng: routeCoordinates?.destination?.lng ?? null,
      distanceKm: Number(distance),
      vehicleType: pendingVehicle?.vehicle_type,
      travelDate: `${travelDate} ${tripTime || "10:00"}:00`,
    };
  }

  async function handleTermsAccept() {
    if (!pendingVehicle) return;
    setBookingOtpError("");
    setBookingOtp("");
    setBookingOtpLoading(true);
    try {
      const response = await API.post("/bookings/request-otp", bookingRequestPayload());
      setBookingOtpCooldown(response.data?.resendAfterSeconds || 30);
      setShowTermsModal(false);
      setShowBookingOtpModal(true);
    } catch (error) {
      setBookingOtpError(error.response?.status === 404
        ? "The booking OTP service is not available yet. Deploy the latest backend, then try again."
        : error.response?.data?.message || "Could not email your verification code. Please try again.");
      const retryAfter = Number(error.response?.data?.retryAfterSeconds);
      if (retryAfter > 0) setBookingOtpCooldown(retryAfter);
    } finally {
      setBookingOtpLoading(false);
    }
  }

  function returnToRouteResults() {
    setPendingVehicle(null);
    if (Number(distance) > 0 && from.trim() && (tripType !== "outstation" || to.trim())) {
      setSearched(true);
    }
  }

  function closeTermsModal() {
    setShowTermsModal(false);
    returnToRouteResults();
  }

  function closeBookingOtpModal() {
    if (bookingVehicle !== null) return;
    setShowBookingOtpModal(false);
    setBookingOtp("");
    setBookingOtpError("");
    returnToRouteResults();
  }

  function closePaymentModal() {
    setShowPaymentModal(false);
    setPaymentFormError("");
    returnToRouteResults();
  }

  async function resendBookingOtp() {
    if (bookingOtpCooldown > 0 || bookingOtpLoading) return;
    setBookingOtpError("");
    setBookingOtpLoading(true);
    try {
      const response = await API.post("/bookings/request-otp", bookingRequestPayload());
      setBookingOtp("");
      setBookingOtpCooldown(response.data?.resendAfterSeconds || 30);
    } catch (error) {
      setBookingOtpError(error.response?.data?.message || "Could not resend the code. Please try again.");
      const retryAfter = Number(error.response?.data?.retryAfterSeconds);
      if (retryAfter > 0) setBookingOtpCooldown(retryAfter);
    } finally {
      setBookingOtpLoading(false);
    }
  }

  async function confirmBooking() {
    if (!pendingVehicle) return;
    if (!/^\d{6}$/.test(bookingOtp)) {
      setBookingOtpError("Enter the 6-digit code sent to your email.");
      return;
    }
    setBookingOtpError("");
    setBookingVehicle(pendingVehicle.id);
    try {
      const response = await API.post("/bookings", { otp: bookingOtp });
      setShowBookingOtpModal(false);
      setSuccessModalMessage(response.data?.message || "Your booking request is submitted and pending confirmation.");
      setSuccessActionCallback(() => () => navigate("/bookings"));
      setPendingVehicle(null);
      setBookingOtp("");
      setBookingOtpCooldown(0);
    } catch (error) {
      setBookingOtpError(error.response?.data?.message || "Booking verification failed. Please try again.");
    } finally {
      setBookingVehicle(null);
    }
  }

  /* Legacy UPI/UTR booking submission is retained while the app uses email OTP.
  async function confirmPaidBookingLegacy() {
    if (!pendingVehicle || !transactionRef.trim()) return;
    const response = await API.post("/payments/verify", {
      ...bookingRequestPayload(),
      transactionRef: transactionRef.trim(),
    });
    return response;
  }
  */

  async function handleSupportSubmit(e) {
    e.preventDefault();
    try {
      await API.post("/support/ticket", { userId: user?.id, contactEmail: user?.email, subject: supportSubject, message: supportMessage, bookingReference: supportBookingReference.trim() });
      setSuccessModalMessage("Support ticket submitted!");
      setShowSupportModal(false);
      setSupportMessage("");
      setSupportBookingReference("");
    } catch (error) { alert("Could not submit support request."); }
  }

  async function handleFeedbackSubmit(e) {
    e.preventDefault();
    try {
      await API.post("/support/feedback", { userId: user?.id, contactEmail: user?.email, rating: feedbackRating, comments: feedbackComments });
      setSuccessModalMessage("Thank you for your feedback!");
      setShowFeedbackModal(false);
      setFeedbackComments("");
    } catch (error) { alert("Could not submit feedback."); }
  }

  async function handleSendMessage(e) {
    e.preventDefault();
    if (!inputMessage.trim()) return;
    setChatMessages(prev => [...prev, { sender: "user", text: inputMessage.trim() }]);
    setInputMessage("");
    setChatLoading(true);
    setTimeout(() => {
      setChatMessages(prev => [...prev, { sender: "bot", text: "Support active. Type 'agent' to escalate." }]);
      setChatLoading(false);
    }, 700);
  }

  function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/signin");
  }

  const advanceAmount = tripType === "outstation" ? 200 : 150;
  const upiQrString = `upi://pay?pa=8465826241-3@ybl&pn=GoTrip&am=${advanceAmount}&cu=INR`;
  const routeSvgPoints = getRouteSvgPoints(routeGeometry);
  const routeSvgCoordinates = routeSvgPoints.split(" ").map((point) => point.split(",").map(Number));
  const routeSvgStart = routeSvgCoordinates[0] || [24, 80];
  const routeSvgEnd = routeSvgCoordinates.at(-1) || [576, 80];
  const routeSvgMid = routeSvgCoordinates[Math.floor(routeSvgCoordinates.length / 2)] || [300, 80];
  const routeStartLabel = getMapLabelPosition(routeSvgStart, routeSvgStart[1] < 35 ? "below" : "above");
  const routeEndLabel = getMapLabelPosition(routeSvgEnd, routeSvgEnd[1] < 35 ? "below" : "above");
  const routeMidLabel = getMapLabelPosition(routeSvgMid, routeSvgMid[1] < 35 ? "below" : "above");
  const journeyDurationMinutes = routeDurationMinutes || Math.max(1, Math.round((Number(distance) / 45) * 60));
  const estimatedArrival = estimateArrivalTime(travelDate, tripTime, journeyDurationMinutes);
  const tollEstimate = estimateTollRange(distance);
  const formatRupees = (amount) => `₹${Number(amount).toLocaleString("en-IN")}`;

  return (
    <div className="dashboard-page has-sidebar" style={styles.dashboardPage}>
      <Sidebar user={user} actions={[
        { label: "Alerts", icon: Bell, badge: notifications.some(n => !n.is_read) ? notifications.filter(n => !n.is_read).length : undefined, onClick: () => setShowNotificationsModal(true) },
        { label: "Contact", icon: Phone, onClick: () => setShowContactModal(true) },
        { label: "Guidelines", icon: ClipboardList, onClick: () => setShowInstructionsModal(true) },
        { label: "Support", icon: Headphones, onClick: () => setShowSupportModal(true) },
        { label: "Feedback", icon: Star, onClick: () => setShowFeedbackModal(true) },
      ]} />

      <div className="dashboard-hero" style={styles.heroSection}>
        <div className="dashboard-hero-container" style={styles.heroContentContainer}>
          <div className="dashboard-hero-heading" style={styles.heroHeadingWrapper}>
            <span className="dashboard-eyebrow" style={styles.eyebrow}><Sparkles size={14} /> PREMIUM CABS & RENTALS</span>
            <h1 className="dashboard-title" style={styles.h1}>Where are you travelling?</h1>
            <p className="dashboard-subtitle" style={styles.heroSubtitle}>A smoother ride starts with a simple plan. Choose your trip and find the right car.</p>
          </div>

          <div className="dashboard-booking-card" style={styles.bookingBox}>
            <div className="dashboard-trip-tabs" style={styles.tripTabs} role="group" aria-label="Choose your trip type">
              <button type="button" className="dashboard-trip-option" aria-pressed={tripType === "outstation"} style={{ ...styles.tripTabBtn, ...(tripType === "outstation" ? styles.tripTabActive : {}) }} onClick={() => { clearRoutePreview(); setTripType("outstation"); }}>
                <span className="dashboard-trip-icon" aria-hidden="true">🚗</span><span className="dashboard-trip-copy"><strong>Outstation Cabs</strong><small>One-way and round trips</small></span>
              </button>
              <button type="button" className="dashboard-trip-option" aria-pressed={tripType === "local"} style={{ ...styles.tripTabBtn, ...(tripType === "local" ? styles.tripTabActive : {}) }} onClick={() => { clearRoutePreview(); setTripType("local"); }}>
                <span className="dashboard-trip-icon" aria-hidden="true">🏙️</span><span className="dashboard-trip-copy"><strong>Local City Rentals</strong><small>Hourly and full-day packages</small></span>
              </button>
            </div>

            <form className="dashboard-route-form" style={styles.routeForm} onSubmit={searchRoute}>
              <div className="dashboard-inputs-grid" style={styles.inputsGrid}>
                <div className="dashboard-field" style={styles.inputGroupWrapper}>
                  <label style={styles.fieldLabel}>{tripType === "outstation" ? "Pickup Location" : "City / Pickup Area"}</label>
                  <LocationInput value={from} onChange={handlePickupChange} placeholder="Enter pickup city or use GPS" showCurrentLocation={true} />
                </div>
                {tripType === "outstation" ? (
                  <div className="dashboard-field" style={styles.inputGroupWrapper}>
                    <label style={styles.fieldLabel}>Destination Location</label>
                    <LocationInput value={to} onChange={handleDestinationChange} placeholder="Enter destination city" showCurrentLocation={false} />
                  </div>
                ) : (
                  <div className="dashboard-field" style={styles.inputGroupWrapper}>
                    <label style={styles.fieldLabel}>Select Rental Package</label>
                    <select style={styles.selectPackageDropdown} value={localPackage} onChange={(e) => setLocalPackage(e.target.value)}>
                      <option value="4_40">4 Hours / 40 KM Package</option>
                      <option value="8_80">8 Hours / 80 KM Package</option>
                      <option value="12_120">12 Hours / 120 KM Package</option>
                      <option value="24_240">24 Hours / 240 KM Package</option>
                      <option value="48_480">48 Hours / 480 KM Package</option>
                    </select>
                  </div>
                )}
              </div>
              {routeError && <p className="dashboard-route-error" role="alert">{routeError}</p>}
              <button type="submit" className="dashboard-search-button" style={{ ...styles.primaryButton, ...(searchingRoute ? styles.buttonDisabled : {}) }} disabled={searchingRoute} aria-busy={searchingRoute}>
                {searchingRoute ? <><span className="dashboard-button-spinner" aria-hidden="true" />Calculating your route…</> : tripType === "outstation" ? "🔍 Search Outstation Cabs" : "⚡ Check Local Rates"}
              </button>
            </form>

          </div>
          <div className="dashboard-trust-row" aria-label="GoTrip service highlights">
            <span><ShieldCheck size={17} /><strong>Thoughtful travel</strong><small>Plan with confidence</small></span>
            <span><BadgeCheck size={17} /><strong>Clear fare estimates</strong><small>See pricing before booking</small></span>
            <span><LifeBuoy size={17} /><strong>Support when needed</strong><small>Help is within reach</small></span>
          </div>
        </div>
      </div>

      <main className="dashboard-main" style={styles.dashboardMain}>
        {!searched && (
          <section className="dashboard-inspiration" aria-labelledby="dashboard-inspiration-title">
            <header className="dashboard-inspiration-heading">
              <div><span>MADE FOR THE WAY YOU TRAVEL</span><h2 id="dashboard-inspiration-title">Where will the road take you?</h2><p>Pick a starting point and we’ll help you plan the rest.</p></div>
              <div className="dashboard-inspiration-promise"><ShieldCheck size={17} /><span>Clear rates before you book</span></div>
            </header>
            <div className="dashboard-inspiration-grid">
              <button className="dashboard-inspiration-card" type="button" onClick={() => { setTripType("local"); document.querySelector(".dashboard-booking-card")?.scrollIntoView({ behavior: "smooth", block: "center" }); }}>
                <img src="/images/gotrip-hills-suv.jpg" alt="Comfortable SUV ready for a city trip" loading="lazy" />
                <span className="dashboard-inspiration-shade" />
                <span className="dashboard-inspiration-tag">LOCAL RIDES</span>
                <span className="dashboard-inspiration-copy"><strong>Make time for the city.</strong><small>Flexible hourly packages for the plans in your day.</small><span>Plan a local ride <ArrowRight size={15} /></span></span>
              </button>
              <button className="dashboard-inspiration-card" type="button" onClick={() => { setTripType("outstation"); document.querySelector(".dashboard-booking-card")?.scrollIntoView({ behavior: "smooth", block: "center" }); }}>
                <img src="/images/gotrip-ghats-hero.jpg" alt="A scenic road through the green Western Ghats" loading="lazy" />
                <span className="dashboard-inspiration-shade" />
                <span className="dashboard-inspiration-tag">OUTSTATION</span>
                <span className="dashboard-inspiration-copy"><strong>Let the road open up.</strong><small>Find a comfortable cab for your next getaway.</small><span>Plan an outstation trip <ArrowRight size={15} /></span></span>
              </button>
            </div>
          </section>
        )}
        {searched && (
          <div className="dashboard-results-backdrop" onClick={() => setSearched(false)}>
          <section className="dashboard-results-dialog dashboard-results-enter" role="dialog" aria-modal="true" aria-labelledby="ride-options-title" onClick={(event) => event.stopPropagation()} style={styles.resultsSection}>
            <header className="dashboard-results-dialog-header">
              <div><span className="about-eyebrow">YOUR ROUTE</span><h2 id="ride-options-title">Choose your ride</h2><p>Compare the available vehicles and estimated fares for this trip.</p></div>
              <button className="dashboard-results-close" type="button" aria-label="Close ride options" onClick={() => setSearched(false)}><X size={19} /></button>
            </header>
            <div className="dashboard-date-section" style={styles.dateSection}>
              <div className="dashboard-date-fields" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
                <div><label style={styles.dateLabel}><CalendarDays size={14} /> Select Travel Date</label><TravelDatePicker value={travelDate} onChange={setTravelDate} /></div>
                <div><label style={styles.dateLabel}><Clock3 size={14} /> Pickup Time</label><ClockTimePicker value={tripTime} onChange={setTripTime} /></div>
              </div>
            </div>
            <div className="dashboard-route-summary" style={styles.routeSummary}>
              <div className="dashboard-route-points" style={styles.routePoints}>
                <span className="dashboard-route-label" style={styles.routePointLabel}>{tripType === "outstation" ? "Selected Route:" : "Rental Package:"}</span>
                <strong className="dashboard-route-point" style={styles.routePoint}>{from}</strong>
                {tripType === "outstation" && <><ArrowRight size={17} /><strong className="dashboard-route-point" style={styles.routePoint}>{to}</strong></>}
              </div>
              <span className="dashboard-distance-badge" style={styles.distanceBadge}>{tripType === "outstation" ? `Road distance: ${Number(distance).toFixed(1)} KM` : `Limit: ${distance} KM`}</span>
            </div>

            {tripType === "outstation" && (
              <section className="dashboard-route-map" aria-label={`Route preview from ${from} to ${to}`}>
                <div className="dashboard-route-map-heading">
                  <div><span>ROUTE PREVIEW</span><strong>{from.split(",")[0]} <ArrowRight size={15} /> {to.split(",")[0]}</strong></div>
                  <span className="dashboard-route-map-distance">{Number(distance).toFixed(1)} km · {routeSource === "road" ? routeCoordinates?.approximate ? "road route from city centres" : "road route" : "route unavailable"}</span>
                </div>
                <div className="dashboard-map-toll-chip" aria-label={`Approximate toll estimate ${tollEstimate.high ? `${formatRupees(tollEstimate.low)} to ${formatRupees(tollEstimate.high)}` : "unavailable"}`}>
                  <IndianRupee size={15} aria-hidden="true" />
                  <span><small>Estimated tolls</small><strong>{tollEstimate.high ? `${formatRupees(tollEstimate.low)}–${formatRupees(tollEstimate.high)}` : "Check route"}</strong></span>
                </div>
                <svg className="dashboard-route-map-svg" viewBox="0 0 600 160" preserveAspectRatio="none" role="img" aria-label={routeSource === "road" ? "Road route path between selected locations" : "Estimated straight route between selected locations"}>
                  <path className="dashboard-route-map-road" d="M0 28 C110 70 130 4 240 36 S395 127 600 58 M0 132 C115 96 176 153 288 112 S440 22 600 100" />
                  <polyline className={`dashboard-route-map-path ${routeSource === "road" ? "is-road-route" : "is-estimated-route"}`} points={routeSvgPoints} />
                  <circle className="dashboard-route-map-start" cx={routeSvgStart[0]} cy={routeSvgStart[1]} r="8" />
                  <circle className="dashboard-route-map-end" cx={routeSvgEnd[0]} cy={routeSvgEnd[1]} r="8" />
                  <g className="dashboard-map-place-label dashboard-map-place-start" transform={`translate(${routeStartLabel.x} ${routeStartLabel.y})`}>
                    <rect x="-7" y="-13" width={Math.max(55, shortMapName(from).length * 6.2 + 16)} height="20" rx="8" />
                    <text x="1" y="1">{shortMapName(from)}</text>
                  </g>
                  <g className="dashboard-map-place-label dashboard-map-place-end" transform={`translate(${routeEndLabel.x} ${routeEndLabel.y})`}>
                    <rect x={-Math.max(55, shortMapName(to).length * 6.2 + 16) + 7} y="-13" width={Math.max(55, shortMapName(to).length * 6.2 + 16)} height="20" rx="8" />
                    <text x="1" y="1" textAnchor="end">{shortMapName(to)}</text>
                  </g>
                  {routeViaPlace && <g className="dashboard-map-place-label dashboard-map-place-via" transform={`translate(${routeMidLabel.x} ${routeMidLabel.y})`}>
                    <rect x={-Math.max(62, shortMapName(routeViaPlace).length * 6.2 + 16) / 2} y="-13" width={Math.max(62, shortMapName(routeViaPlace).length * 6.2 + 16)} height="20" rx="8" />
                    <text x="0" y="1" textAnchor="middle">{shortMapName(routeViaPlace)}</text>
                  </g>}
                </svg>
                <div className="dashboard-route-map-footer">
                  <span><MapPin className="dashboard-route-pin dashboard-route-pin-start" size={14} aria-hidden="true" />Pickup <strong>{from.split(",")[0]}</strong></span>
                  {routeViaPlace ? <span className="dashboard-route-via"><MapPin className="dashboard-route-pin dashboard-route-pin-via" size={14} aria-hidden="true" />{routeViaKind === "landmark" ? "Landmark near route" : routeSource === "road" ? "Nearby place" : "Approx. midpoint"} <strong>{routeViaPlace}</strong></span> : loadingRoutePlace ? <span className="dashboard-route-via-loading">Finding nearby landmark or locality…</span> : null}
                  <span><MapPin className="dashboard-route-pin dashboard-route-pin-end" size={14} aria-hidden="true" />Drop <strong>{to.split(",")[0]}</strong></span>
                  <span className="dashboard-route-arrival"><strong>Est. {formatJourneyDuration(journeyDurationMinutes)}</strong> · Arrive {estimatedArrival}{routeDurationMinutes ? "" : " · approx."}</span>
                  <span className="dashboard-route-tolls" aria-label={`Estimated tolls from ${from} to ${to}`}>
                    <IndianRupee size={13} aria-hidden="true" /><strong>Toll estimate · {from.split(",")[0]} → {to.split(",")[0]}</strong>
                    <span>{tollEstimate.high ? `${formatRupees(tollEstimate.low)}–${formatRupees(tollEstimate.high)}` : "Check selected road"}</span>
                  </span>
                  {routeCoordinates && <a href={`https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${routeCoordinates.origin.lat},${routeCoordinates.origin.lng}%3B${routeCoordinates.destination.lat},${routeCoordinates.destination.lng}`} target="_blank" rel="noreferrer">Open map <ArrowRight size={14} /></a>}
                </div>
                <p className="dashboard-toll-disclaimer">Toll amount is a rough car estimate based on distance; actual plazas and rates depend on the selected road. Tolls are separate from the cab fare.</p>
              </section>
            )}

            <h2 style={styles.h2}>Choose your vehicle category</h2>

            {loadingPricing ? (
              <div style={styles.messageBox} role="status" aria-live="polite"><div style={styles.funnyLoaderContainer}><div className="dashboard-car-loader" style={styles.carMovingIcon} aria-hidden="true">🚗💨</div><div className="dashboard-pricing-spinner" style={styles.loadingSpinner} aria-hidden="true" /></div><p style={styles.messageText}>Scanning highway fleets...</p></div>
            ) : pricing.length === 0 ? (
              <div style={styles.messageBox}><p style={styles.messageText}>No vehicles available.</p></div>
            ) : (
              <div className="dashboard-results-vehicle-grid" style={styles.vehicleGrid}>
                {pricing.map((vehicle) => {
                  const rate = Number(vehicle.rate_per_km);
                  const fare = distance * rate;
                  return (
                    <div className="dashboard-vehicle-card" style={styles.vehicleCard} key={vehicle.id}>
                      <div style={styles.cardHeaderTop}><div style={styles.vehicleIcon}>🚕</div><span style={styles.categoryBadge}>Verified</span></div>
                      <img
                        className="dashboard-vehicle-photo"
                        src={vehicle.vehicle_type?.toLowerCase().includes("7") ? "/images/gotrip-hills-suv.jpg" : "/images/gotrip-ghats-hero.jpg"}
                        alt={vehicle.vehicle_type?.toLowerCase().includes("7") ? "Seven seater SUV on a green hillside road" : "Five seater sedan on a scenic road"}
                        loading="lazy"
                      />
                      <h3 style={styles.vehicleTitle}>{vehicle.vehicle_type}</h3>
                      <p style={styles.vehicleRate}>₹{rate.toFixed(2)} / KM</p>
                      <div style={styles.fareContainer}><span style={styles.fareLabel}>{tripType === "outstation" ? `One-way fare · ${Number(distance).toLocaleString("en-IN")} KM` : "Total Fare"}</span><div className="dashboard-fare" style={styles.fare}>₹{fare.toLocaleString("en-IN")}</div></div>
                      {tripType === "outstation" && (
                        <div className="dashboard-vehicle-toll">
                          <span>Estimated tolls</span>
                          <strong>{tollEstimate.high ? `${formatRupees(tollEstimate.low)}–${formatRupees(tollEstimate.high)}` : "Check selected road"}</strong>
                          <small>Separate from cab fare</small>
                        </div>
                      )}
                      <button type="button" className="dashboard-book-button" style={{ ...styles.primaryButton, ...styles.fullButton }} onClick={() => handleBookClick(vehicle)}>Book Now <ArrowRight size={16} /></button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          </div>
        )}
      </main>

      {/* MODALS */}
      {showInstructionsModal && (
        <div className="customer-modal-overlay customer-guidelines-overlay" style={styles.modalOverlay} onClick={() => setShowInstructionsModal(false)}>
          <div className="customer-modal-card customer-guidelines-modal" style={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}><h3 style={styles.modalTitle}>📋 GoTrip Booking Guidelines</h3><button style={styles.closeModalButton} onClick={() => setShowInstructionsModal(false)}>✕</button></div>
            <div style={styles.modalBody}>
              <div style={styles.ruleSection}>
                <h4 style={{ ...styles.ruleTitle, color: "#15803d" }}>✅ DO's</h4>
                <ul style={styles.ruleList}>
                  <li>Double-check your pickup and drop-off locations for accuracy.</li>
                  <li>Ensure your contact mobile number is active for driver coordination.</li>
                  <li>Select your proper vehicle category based on passenger count and luggage capacity.</li>
                  <li>Keep your booking reference ID ready when meeting your assigned driver.</li>
                </ul>
              </div>
              <div style={styles.ruleSection}>
                <h4 style={{ ...styles.ruleTitle, color: "#b91c1c" }}>❌ DON'TS</h4>
                <ul style={styles.ruleList}>
                  <li>Do not enter identical pickup and destination locations.</li>
                  <li>Do not share your account password or payment verification tokens with anyone.</li>
                  <li>Do not board unverified vehicles; always match your booking reference number.</li>
                  <li>Avoid last-minute route modifications without updating through customer support.</li>
                </ul>
              </div>
            </div>
            <div style={styles.modalFooter}><button style={styles.modalActionBtn} onClick={() => setShowInstructionsModal(false)}>Got It, Let's Travel</button></div>
          </div>
        </div>
      )}

      {showTripChoiceModal && pendingVehicle && (
        <div className="customer-modal-overlay" style={styles.modalOverlay} onClick={closeTripChoiceModal}>
          <div className="customer-modal-card dashboard-trip-choice-modal" style={{ ...styles.modalCard, maxWidth: "620px", color: "#173b2b" }} onClick={(event) => event.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <span style={{ ...styles.modalEyebrow, color: "#28744f" }}>FARE SUMMARY</span>
                <h2 style={styles.modalTitle}>Choose one way or round trip</h2>
              </div>
              <button type="button" style={styles.closeModalButton} onClick={closeTripChoiceModal} aria-label="Close trip type selection">✕</button>
            </div>
            <div className="dashboard-trip-choice-body" style={styles.modalBody}>
              <div className="dashboard-trip-choice-route">
                <span>{from.split(",")[0]}</span><ArrowRight size={16} aria-hidden="true" /><span>{to.split(",")[0]}</span>
                <small>{pendingVehicle.vehicle_type} · ₹{Number(pendingVehicle.rate_per_km || 0).toFixed(2)} / KM</small>
              </div>
              <div className="dashboard-trip-choice-grid" role="group" aria-label="Select trip direction">
                {[
                  { value: "one_way", title: "One way", billedKm: Number(distance), fare: Number(distance) * Number(pendingVehicle.rate_per_km || 0), detail: "Fare for the route shown above." },
                  { value: "round_trip", title: "Round trip", billedKm: Number(distance) * 2, fare: Number(distance) * Number(pendingVehicle.rate_per_km || 0) * 2, detail: "Return journey on the same route; distance and fare are doubled." },
                ].map((choice) => (
                  <button key={choice.value} type="button" className={`dashboard-trip-choice-card${tripDirection === choice.value ? " is-selected" : ""}`} aria-pressed={tripDirection === choice.value} onClick={() => setTripDirection(choice.value)}>
                    <span className="dashboard-trip-choice-card-title">{choice.title}</span>
                    <span className="dashboard-trip-choice-line"><span>Route distance</span><strong>{Number(distance).toLocaleString("en-IN")} km</strong></span>
                    {choice.value === "round_trip" && <span className="dashboard-trip-choice-line"><span>Return distance</span><strong>{Number(distance).toLocaleString("en-IN")} km</strong></span>}
                    <span className="dashboard-trip-choice-line"><span>Billable distance</span><strong>{choice.billedKm.toLocaleString("en-IN")} km</strong></span>
                    <span className="dashboard-trip-choice-total"><span>Estimated cab fare</span><strong>₹{choice.fare.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</strong></span>
                    <small>{choice.detail} Tolls and parking are separate.</small>
                  </button>
                ))}
              </div>
              <p className="dashboard-trip-choice-note">Round-trip pricing assumes the return journey follows the same route. The date and time selected are for the outbound pickup.</p>
            </div>
            <div style={styles.modalFooter}>
              <button type="button" style={{ ...styles.modalCancelAction, marginRight: "10px" }} onClick={closeTripChoiceModal}>Cancel</button>
              <button type="button" style={{ ...styles.modalActionBtn, backgroundColor: "#16834d" }} onClick={continueFromTripChoice}>Continue to terms</button>
            </div>
          </div>
        </div>
      )}

      {showTermsModal && (
        <div style={styles.modalOverlay} onClick={closeTermsModal}>
          <div className="customer-modal-card dashboard-terms-modal" style={{ ...styles.modalCard, maxWidth: "600px" }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <span style={styles.modalEyebrow}>PLEASE REVIEW BEFORE BOOKING</span>
                <h2 style={styles.modalTitle}>📋 GoTrip Terms & Conditions</h2>
              </div>
              <button type="button" style={styles.closeModalButton} onClick={closeTermsModal}>✕</button>
            </div>
            <div className="dashboard-terms-body" style={styles.modalBody}>
              <div style={styles.ruleSection}>
                <h4 style={styles.ruleTitle}>🚘 Driver Accommodation for Trips Over 24 Hours</h4>
                <ul style={styles.ruleList}>
                  <li>For trips lasting more than 24 hours, the customer must arrange and provide the driver with food and room accommodation for the duration of the trip.</li>
                </ul>
              </div>
              <div style={styles.ruleSection}>
                <h4 style={styles.ruleTitle}>💰 Fare, Toll & Parking Charges</h4>
                <ul style={styles.ruleList}>
                  <li>The fare displayed by GoTrip excludes toll charges and parking fees.</li>
                  <li>All toll charges and parking fees incurred during the trip must be paid separately by the customer.</li>
                </ul>
              </div>
              <div style={styles.ruleSection}>
                <h4 style={styles.ruleTitle}>ℹ️ Booking & Payment</h4>
                <ul style={styles.ruleList}>
                  <li>Please verify your pickup location, destination, travel date, and selected vehicle before continuing.</li>
                  <li>No advance payment is collected. After accepting these terms, verify the 6-digit code sent to your email to submit the booking request.</li>
                </ul>
              </div>
              <div style={styles.ruleSection}>
                <h4 style={styles.ruleTitle}>💳 Payment & Cancellation</h4>
                <ul style={styles.ruleList}>
                  <li>No advance is collected, so no advance refund is needed.</li>
                  <li>A ₹200 cancellation fee applies only when a booking is cancelled within 2 hours.</li>
                </ul>
              </div>
              {bookingOtpError && <p className="dashboard-payment-validation" role="alert">{bookingOtpError}</p>}
            </div>
            <div style={styles.modalFooter}>
              <button type="button" style={{ ...styles.modalCancelAction, marginRight: "10px" }} onClick={closeTermsModal}>Cancel</button>
              <button type="button" disabled={bookingOtpLoading} style={{ ...styles.modalActionBtn, backgroundColor: "#16a34a", opacity: bookingOtpLoading ? 0.7 : 1 }} onClick={handleTermsAccept}>{bookingOtpLoading ? "Sending code…" : "Accept & Verify OTP"}</button>
            </div>
          </div>
        </div>
      )}

      {/* Legacy UPI QR + UTR payment popup is intentionally disabled for the no-advance OTP booking model.
      {showPaymentModal && (
        <div style={styles.modalOverlay} onClick={closePaymentModal}>
          <div style={{ ...styles.modalCard, maxWidth: "540px" }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <span style={styles.modalEyebrow}>SECURE CHECKOUT & ADVANCE PAYMENT</span>
                <h2 style={styles.modalTitle}>💳 Scan QR or Pay via UPI</h2>
              </div>
              <button type="button" style={styles.closeModalButton} onClick={closePaymentModal}>✕</button>
            </div>
            <div style={styles.modalBody}>
              <div style={{ backgroundColor: "#eff6ff", padding: "16px", borderRadius: "14px", textAlign: "center", border: "1px solid #bfdbfe" }}>
                <span style={{ fontSize: "12px", fontWeight: "800", color: "#1d4ed8", textTransform: "uppercase" }}>
                  {tripType === "outstation" ? "Outstation Advance" : "Local Rental Advance"}
                </span>
                <div style={{ fontSize: "28px", fontWeight: "800", color: "#1e40af", margin: "4px 0" }}>₹{advanceAmount}</div>
                <div style={{ marginTop: "4px", fontSize: "12px", fontWeight: "700", color: "#334155" }}>
                  Company UPI ID: <span style={{ color: "#2563eb" }}>8465826241-3@ybl</span>
                </div>
                <div style={{ backgroundColor: "#ffffff", padding: "10px", borderRadius: "12px", display: "inline-block", marginTop: "10px", boxShadow: "0 4px 10px rgba(0,0,0,0.08)" }}>
                  <img src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(upiQrString)}`} alt="Company UPI QR Code" style={{ width: "130px", height: "130px" }} />
                </div>
                <p style={{ fontSize: "11px", color: "#64748b", margin: "6px 0 0 0" }}>Scan using GPay, PhonePe, Paytm, or BHIM</p>
              </div>
              {tripType === "outstation" && (
                <div className="dashboard-payment-toll-summary">
                  <div><span>Estimated tolls · {from.split(",")[0]} → {to.split(",")[0]}</span><strong>{tollEstimate.high ? `${formatRupees(tollEstimate.low)}–${formatRupees(tollEstimate.high)}` : "Check selected road"}</strong></div>
                  <small>This estimate is not included in the cab fare or UPI advance. Pay actual tolls separately during the trip.</small>
                </div>
              )}
              <div style={styles.inputGroupWrapper}>
                <label style={styles.fieldLabel}>Enter UPI Transaction Reference ID / UTR Number</label>
                <input
                  type="text"
                  placeholder="e.g. 435678912345"
                  value={transactionRef}
                  onChange={(e) => {
                    setTransactionRef(e.target.value);
                    if (e.target.value.trim()) setPaymentFormError("");
                  }}
                  aria-invalid={Boolean(paymentFormError)}
                  aria-describedby={paymentFormError ? "payment-utr-error" : undefined}
                  style={{ ...styles.dateInput, borderColor: paymentFormError ? "#dc7770" : styles.dateInput.borderColor }}
                  required
                />
                {paymentFormError && (
                  <p id="payment-utr-error" className="dashboard-payment-validation" role="alert" aria-live="assertive">
                    <span aria-hidden="true">!</span>
                    {paymentFormError}
                  </p>
                )}
              </div>
              <div style={styles.ruleSection}>
                <h4 style={styles.ruleTitle}>📜 Payment & Cancellation</h4>
                <ul style={styles.ruleList}>
                  <li>No advance is collected, so no advance refund is needed.</li>
                  <li>A ₹200 cancellation fee applies only when a booking is cancelled within 2 hours.</li>
                </ul>
              </div>
            </div>
            <div style={styles.modalFooter}>
              <button type="button" style={{ ...styles.modalCancelAction, marginRight: "10px" }} onClick={closePaymentModal}>Cancel</button>
              <button type="button" disabled={bookingVehicle !== null} style={{ ...styles.modalActionBtn, backgroundColor: "#16a34a", opacity: bookingVehicle !== null ? 0.65 : 1 }} onClick={confirmBooking}>{bookingVehicle !== null ? "Submitting..." : "Verify Payment & Confirm Booking 🚀"}</button>
            </div>
          </div>
        </div>
      )}
      */}

      {showBookingOtpModal && (
        <div className="customer-modal-overlay booking-otp-overlay" style={styles.modalOverlay} onClick={closeBookingOtpModal}>
          <div className="customer-modal-card booking-otp-modal" style={{ ...styles.modalCard, maxWidth: "480px", color: "#1d3928" }} onClick={(event) => event.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <span style={{ ...styles.modalEyebrow, color: "#28744f" }}>BOOKING SECURITY</span>
                <h2 style={styles.modalTitle}>Verify your booking</h2>
              </div>
              <button type="button" style={styles.closeModalButton} onClick={closeBookingOtpModal} disabled={bookingVehicle !== null}>✕</button>
            </div>
            <div className="booking-otp-body" style={{ ...styles.modalBody, alignItems: "center", textAlign: "center" }}>
              <div className="booking-otp-icon"><ShieldCheck size={26} /></div>
              <p className="booking-otp-copy">We sent a 6-digit verification code to <strong>{user?.email || "your email"}</strong>. Enter it to submit your booking. No advance payment is required.</p>
              <OtpCodeInput value={bookingOtp} onChange={(value) => { setBookingOtp(value); if (bookingOtpError) setBookingOtpError(""); }} disabled={bookingVehicle !== null} label="Booking verification code" autoFocus />
              {bookingOtpError && <p className="dashboard-payment-validation booking-otp-error" role="alert" aria-live="assertive">{bookingOtpError}</p>}
              <button className="booking-otp-resend" type="button" onClick={resendBookingOtp} disabled={bookingOtpCooldown > 0 || bookingOtpLoading || bookingVehicle !== null}>
                {bookingOtpLoading ? "Sending code…" : bookingOtpCooldown > 0 ? `Resend code in ${bookingOtpCooldown}s` : "Resend code"}
              </button>
            </div>
            <div style={styles.modalFooter}>
              <button type="button" style={{ ...styles.modalCancelAction, marginRight: "10px" }} onClick={closeBookingOtpModal} disabled={bookingVehicle !== null}>Cancel</button>
              <button type="button" style={{ ...styles.modalActionBtn, backgroundColor: "#16834d", opacity: bookingVehicle !== null ? 0.7 : 1 }} onClick={confirmBooking} disabled={bookingVehicle !== null}>{bookingVehicle !== null ? "Verifying…" : "Verify & Submit Booking"}</button>
            </div>
          </div>
        </div>
      )}

      {showNotificationsModal && (
        <div className="customer-modal-overlay customer-alerts-overlay" style={styles.modalOverlay} onClick={() => setShowNotificationsModal(false)}>
          <div className="customer-modal-card customer-alerts-modal" style={{ ...styles.modalCard, maxWidth: "460px" }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span style={{ fontSize: "22px" }}>🔔</span>
                <div>
                  <h3 style={styles.modalTitle}>Status Alerts</h3>
                  <span style={{ fontSize: "11px", color: "#64748b", fontWeight: "700" }}>System notifications & admin replies</span>
                </div>
              </div>
              <button style={styles.closeModalButton} onClick={() => setShowNotificationsModal(false)}>✕</button>
            </div>
            <div style={{ padding: "16px 24px", backgroundColor: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
              <div style={styles.alertFilterButtons}>
                <button type="button" style={{ ...styles.alertTabBtn, ...(notificationFilter === "all" ? styles.alertTabActive : {}) }} onClick={() => setNotificationFilter("all")}>All</button>
                <button type="button" style={{ ...styles.alertTabBtn, ...(notificationFilter === "unread" ? styles.alertTabActive : {}) }} onClick={() => setNotificationFilter("unread")}>Unread</button>
                <button type="button" style={{ ...styles.alertTabBtn, ...(notificationFilter === "read" ? styles.alertTabActive : {}) }} onClick={() => setNotificationFilter("read")}>Read</button>
              </div>
            </div>
            <div style={{ maxHeight: "300px", overflowY: "auto", padding: "16px 24px" }}>
              {filteredNotifications.length === 0 ? <p style={{ textAlign: "center", color: "#64748b" }}>No alerts found</p> : filteredNotifications.map(n => (
                <div key={n.id} style={{ ...styles.notificationItem, backgroundColor: n.is_read ? "#ffffff" : "#f0fdf4", border: "1px solid #e2e8f0", padding: "12px", borderRadius: "10px", marginBottom: "8px" }}>
                  <div style={{ flex: 1, paddingRight: "10px" }}>
                    <strong style={{ display: "block", fontSize: "13px", color: "#0f172a", marginBottom: "4px" }}>
                      {n.title} {!n.is_read && <span style={styles.dotIndicator}>•</span>}
                    </strong>
                    <p style={{ ...styles.alertSnippet, WebkitLineClamp: 3 }}>{n.message}</p>
                  </div>
                  <button type="button" style={styles.alertViewBtn} onClick={() => handleViewAlert(n)}>View</button>
                </div>
              ))}
            </div>
            <div style={styles.modalFooter}>
              <button style={styles.modalActionBtn} onClick={() => setShowNotificationsModal(false)}>Close Alerts</button>
            </div>
          </div>
        </div>
      )}

      {selectedAlert && (
        <div style={styles.modalOverlay} onClick={() => setSelectedAlert(null)}>
          <div style={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <span style={styles.modalEyebrow}>SYSTEM STATUS ALERT</span>
                <h3 style={styles.modalTitle}>{selectedAlert.title}</h3>
              </div>
              <button style={styles.closeModalButton} onClick={() => setSelectedAlert(null)}>✕</button>
            </div>
            <div style={styles.modalBody}>
              <div style={{ backgroundColor: "#f8fafc", padding: "16px", borderRadius: "12px", border: "1px solid #e2e8f0" }}>
                <p style={{ fontSize: "12px", fontWeight: "700", color: "#64748b", margin: "0 0 6px 0" }}>ALERT MESSAGE</p>
                <p style={{ fontSize: "14px", color: "#1e293b", margin: "0", lineHeight: "1.5" }}>{selectedAlert.message}</p>
              </div>
              <p style={{ fontSize: "12px", color: "#94a3b8", margin: "0" }}>
                Received on: {new Date(selectedAlert.created_at).toLocaleString("en-IN")}
              </p>
            </div>
            <div style={styles.modalFooter}>
              <button style={styles.modalActionBtn} onClick={() => setSelectedAlert(null)}>Close Alert</button>
            </div>
          </div>
        </div>
      )}

      {showContactModal && !chatOpen && (
        <div className="customer-modal-overlay customer-contact-overlay" style={styles.modalOverlay} onClick={() => setShowContactModal(false)}>
          <div className="customer-modal-card customer-contact-modal" style={{ ...styles.modalCard, maxWidth: "420px" }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <span style={styles.modalEyebrow}>24/7 ASSISTANCE</span>
                <h3 style={styles.modalTitle}>Contact GoTrip Support</h3>
              </div>
              <button style={styles.closeModalButton} onClick={() => setShowContactModal(false)}>✕</button>
            </div>
            <div style={{ ...styles.modalBody, gap: "14px" }}>
              <p style={{ fontSize: "13px", color: "#64748b", margin: "0 0 4px 0" }}>Choose your preferred way to connect with our team:</p>
              <button style={styles.contactOptionCard} onClick={() => setChatOpen(true)}>
                <div style={{ fontSize: "28px" }}>🤖</div>
                <div style={{ textAlign: "left", flex: 1 }}>
                  <strong style={{ display: "block", fontSize: "15px", color: "#0f172a" }}>Live Chat by Bot</strong>
                  <span style={{ fontSize: "12px", color: "#64748b" }}>Persistent chat until issue is resolved or type 'agent'</span>
                </div>
              </button>
              <a href="tel:+918465826241" style={{ ...styles.contactOptionCard, textDecoration: "none" }}>
                <div style={{ fontSize: "28px" }}>📞</div>
                <div style={{ textAlign: "left", flex: 1 }}>
                  <strong style={{ display: "block", fontSize: "15px", color: "#0f172a" }}>Call Helpline</strong>
                  <span style={{ fontSize: "12px", color: "#64748b" }}>Speak directly with our customer care (+91 84658 26241)</span>
                </div>
              </a>
            </div>
            <div style={styles.modalFooter}>
              <button style={styles.modalCancelAction} onClick={() => setShowContactModal(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {chatOpen && (
        <div style={styles.modalOverlay} onClick={() => { setChatOpen(false); setShowContactModal(false); }}>
          <div style={{ ...styles.modalCard, maxWidth: "480px", height: "560px", display: "flex", flexDirection: "column" }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span style={{ fontSize: "20px" }}>💬</span>
                <div>
                  <h3 style={{ ...styles.modalTitle, fontSize: "16px" }}>GoTrip Active Support Thread</h3>
                  <span style={{ fontSize: "11px", color: "#16a34a", fontWeight: "700" }}>● Active until resolved</span>
                </div>
              </div>
              <button style={styles.closeModalButton} onClick={() => { setChatOpen(false); setShowContactModal(false); }}>✕</button>
            </div>
            <div style={{ flex: 1, padding: "16px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "12px", backgroundColor: "#f8fafc" }}>
              {chatMessages.map((msg, i) => (
                <div key={i} style={{ alignSelf: msg.sender === "user" ? "flex-end" : "flex-start", backgroundColor: msg.sender === "user" ? "#2563eb" : "#ffffff", color: msg.sender === "user" ? "#ffffff" : "#1e293b", padding: "10px 14px", borderRadius: "12px", maxWidth: "80%", fontSize: "13px", boxShadow: "0 2px 4px rgba(0,0,0,0.03)", border: msg.sender === "bot" || msg.sender === "admin" ? "1px solid #e2e8f0" : "none" }}>
                  <strong style={{ display: "block", fontSize: "10px", marginBottom: "2px", opacity: 0.8, textTransform: "uppercase" }}>
                    {msg.sender === "user" ? "You" : msg.sender === "admin" ? "Support Admin" : "GoTrip Bot"}
                  </strong>
                  {msg.text}
                </div>
              ))}
              {chatLoading && (
                <div style={{ alignSelf: "flex-start", backgroundColor: "#ffffff", padding: "8px 12px", borderRadius: "12px", fontSize: "12px", color: "#64748b", border: "1px solid #e2e8f0" }}>Support agent is typing...</div>
              )}
            </div>
            <form onSubmit={handleSendMessage} style={{ padding: "12px 16px", backgroundColor: "#ffffff", borderTop: "1px solid #e2e8f0", display: "flex", gap: "8px" }}>
              <input type="text" placeholder="Type message or type 'agent' to escalate..." value={inputMessage} onChange={e => setInputMessage(e.target.value)} style={{ flex: 1, height: "40px", padding: "0 12px", border: "1px solid #cbd5e1", borderRadius: "8px", fontSize: "13px", outline: "none" }} />
              <button type="submit" style={{ backgroundColor: "#2563eb", color: "#fff", border: "none", padding: "0 16px", borderRadius: "8px", fontWeight: "700", cursor: "pointer", fontSize: "13px" }}>Send</button>
            </form>
          </div>
        </div>
      )}

      {showSupportModal && (
        <div className="customer-modal-overlay customer-support-overlay" style={styles.modalOverlay} onClick={() => setShowSupportModal(false)}>
          <div className="customer-modal-card customer-support-modal" style={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <span style={styles.modalEyebrow}>HELP & ASSISTANCE</span>
                <h2 style={styles.modalTitle}>Customer Support</h2>
              </div>
              <button style={styles.closeModalButton} onClick={() => setShowSupportModal(false)}>✕</button>
            </div>
            <form onSubmit={handleSupportSubmit} style={styles.modalBody}>
              <div style={styles.inputGroupWrapper}>
                <label style={styles.fieldLabel}>Support Subject Category</label>
                <select value={supportSubject} onChange={e => setSupportSubject(e.target.value)} style={styles.selectPackageDropdown}>
                  <option value="Booking Modification">Booking Modification / Date Change</option>
                  <option value="Cancellation & Refund">Cancellation & Refund Query</option>
                  <option value="Driver Coordination">Driver & Cab Coordination</option>
                  <option value="Payment & Billing">Payment & Billing Inquiry</option>
                  <option value="General Query">General Query</option>
                </select>
              </div>
              <div style={styles.inputGroupWrapper}>
                <label style={styles.fieldLabel}>Booking ID</label>
                <input type="text" maxLength={50} required={supportSubject !== "General Query"} placeholder="Example: GT-934123" value={supportBookingReference} onChange={e => setSupportBookingReference(e.target.value)} style={styles.dateInput} />
              </div>
              <div style={styles.inputGroupWrapper}>
                <label style={styles.fieldLabel}>Describe your issue</label>
                <textarea required rows="4" placeholder="Provide details about your trip or query..." value={supportMessage} onChange={e => setSupportMessage(e.target.value)} style={{ ...styles.dateInput, height: "110px", padding: "12px", resize: "vertical" }} />
              </div>
              <div style={styles.modalFooterButtons}>
                <button type="button" style={styles.modalCancelAction} onClick={() => setShowSupportModal(false)}>Cancel</button>
                <button type="submit" style={styles.modalActionBtn}>Submit Ticket</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showFeedbackModal && (
        <div className="customer-modal-overlay customer-feedback-overlay" style={styles.modalOverlay} onClick={() => setShowFeedbackModal(false)}>
          <div className="customer-modal-card customer-feedback-modal" style={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <span style={styles.modalEyebrow}>USER EXPERIENCE</span>
                <h2 style={styles.modalTitle}>Rate Your Experience</h2>
              </div>
              <button style={styles.closeModalButton} onClick={() => setShowFeedbackModal(false)}>✕</button>
            </div>
            <form onSubmit={handleFeedbackSubmit} style={styles.modalBody}>
              <div style={styles.inputGroupWrapper}>
                <label style={styles.fieldLabel}>Rating (1 to 5 Stars)</label>
                <select value={feedbackRating} onChange={e => setFeedbackRating(Number(e.target.value))} style={styles.selectPackageDropdown}>
                  <option value="5">⭐⭐⭐⭐⭐ (5 - Excellent)</option>
                  <option value="4">⭐⭐⭐⭐ (4 - Very Good)</option>
                  <option value="3">⭐⭐⭐ (3 - Average)</option>
                  <option value="2">⭐⭐ (2 - Poor)</option>
                  <option value="1">⭐ (1 - Terrible)</option>
                </select>
              </div>
              <div style={styles.inputGroupWrapper}>
                <label style={styles.fieldLabel}>Comments or Suggestions</label>
                <textarea rows="3" placeholder="Tell us what you liked or how we can improve..." value={feedbackComments} onChange={e => setFeedbackComments(e.target.value)} style={{ ...styles.dateInput, height: "90px", padding: "12px", resize: "vertical" }} />
              </div>
              <div style={styles.modalFooterButtons}>
                <button type="button" style={styles.modalCancelAction} onClick={() => setShowFeedbackModal(false)}>Cancel</button>
                <button type="submit" style={styles.modalActionBtn}>Send Feedback</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {successModalMessage && (
        <div className="app-success-overlay" style={styles.modalOverlay} onClick={() => { const cb = successActionCallback; setSuccessModalMessage(""); if (cb) cb(); }}>
          <div className="app-success-modal" role="dialog" aria-modal="true" aria-labelledby="dashboard-success-title" onClick={(e) => e.stopPropagation()}>
            <div className="app-success-icon" aria-hidden="true">🎉</div>
            <h3 id="dashboard-success-title">Success!</h3>
            <p>{successModalMessage}</p>
            <button className="app-success-action" onClick={() => { const cb = successActionCallback; setSuccessModalMessage(""); if (cb) cb(); }}>Continue</button>
          </div>
        </div>
      )}

    </div>
  );
}

const styles = {
  dashboardPage: { minHeight: "100vh", backgroundColor: "#f8fafc", fontFamily: "'Inter', system-ui, sans-serif", color: "#1e293b" },
  dashboardNav: { backgroundColor: "rgba(255, 255, 255, 0.95)", borderBottom: "1px solid #e2e8f0", position: "sticky", top: 0, zIndex: 100 },
  navContainer: { maxWidth: "1400px", margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 28px", gap: "16px" },
  navBrandArea: { flexShrink: 0 },
  navLogo: { fontSize: "26px", fontWeight: "800", color: "#0f172a", cursor: "pointer" },
  logoSpan: { color: "#2563eb" },
  navRight: { display: "flex", alignItems: "center", gap: "8px", overflowX: "auto" },
  userBadge: { display: "flex", alignItems: "center", gap: "6px", backgroundColor: "#f1f5f9", padding: "6px 12px", borderRadius: "20px", border: "1px solid #e2e8f0" },
  welcomeText: { fontSize: "12px", fontWeight: "700", color: "#334155" },
  navButton: { backgroundColor: "#ffffff", color: "#475569", border: "1px solid #cbd5e1", padding: "7px 12px", borderRadius: "8px", fontSize: "12px", fontWeight: "600", cursor: "pointer", whiteSpace: "nowrap" },
  adminButton: { backgroundColor: "#fef3c7", color: "#b45309", border: "1px solid #fde68a", padding: "7px 12px", borderRadius: "8px", fontSize: "12px", fontWeight: "700", cursor: "pointer" },
  logoutButton: { backgroundColor: "#fef2f2", color: "#dc2626", border: "1px solid #fee2e2", padding: "7px 12px", borderRadius: "8px", fontSize: "12px", fontWeight: "700", cursor: "pointer" },
  notificationBadge: { marginLeft: "5px", backgroundColor: "#dc2626", color: "#fff", padding: "2px 5px", borderRadius: "50%", fontSize: "9px" },
  alertHeaderRow: { display: "flex", flexDirection: "column", gap: "10px", marginBottom: "12px", borderBottom: "1px solid #f1f5f9", paddingBottom: "10px" },
  alertFilterButtons: { display: "flex", gap: "6px" },
  alertTabBtn: { flex: 1, background: "#f1f5f9", border: "1px solid #cbd5e1", padding: "6px", borderRadius: "6px", fontSize: "11px", fontWeight: "700", color: "#64748b", cursor: "pointer" },
  alertTabActive: { backgroundColor: "#2563eb", color: "#ffffff", borderColor: "#2563eb" },
  notificationItem: { display: "flex", alignItems: "center", justifyContent: "space-between" },
  dotIndicator: { color: "#16a34a", fontSize: "16px", marginLeft: "4px" },
  alertViewBtn: { backgroundColor: "#eff6ff", color: "#2563eb", border: "1px solid #bfdbfe", padding: "4px 10px", borderRadius: "6px", fontSize: "11px", fontWeight: "700", cursor: "pointer" },
  heroSection: { backgroundImage: "linear-gradient(135deg, #0f172a 0%, #1e3a8a 50%, #2563eb 100%)", padding: "60px 20px 90px 20px", color: "#ffffff" },
  heroContentContainer: { maxWidth: "750px", margin: "0 auto" },
  heroHeadingWrapper: { textAlign: "center", marginBottom: "36px" },
  eyebrow: { fontSize: "12px", fontWeight: "800", color: "#60a5fa", letterSpacing: "2px", marginBottom: "10px", display: "block" },
  h1: { fontSize: "38px", fontWeight: "800", color: "#ffffff", marginBottom: "12px" },
  heroSubtitle: { fontSize: "16px", color: "#cbd5e1", margin: 0 },
  bookingBox: { backgroundColor: "#ffffff", padding: "40px", borderRadius: "24px", boxSizing: "border-box", color: "#1e293b", boxShadow: "0 25px 50px rgba(0,0,0,0.2)" },
  tripTabs: { display: "flex", gap: "10px", marginBottom: "28px", backgroundColor: "#f1f5f9", padding: "6px", borderRadius: "14px" },
  tripTabBtn: { flex: 1, background: "none", border: "none", padding: "12px", borderRadius: "10px", fontSize: "14px", fontWeight: "700", color: "#64748b", cursor: "pointer" },
  tripTabActive: { backgroundColor: "#ffffff", color: "#2563eb", boxShadow: "0 4px 15px rgba(37,99,235,0.1)" },
  routeForm: { display: "flex", flexDirection: "column", gap: "20px" },
  inputsGrid: { display: "flex", flexDirection: "column", gap: "18px" },
  inputGroupWrapper: { display: "flex", flexDirection: "column", gap: "8px", width: "100%" },
  fieldLabel: { fontSize: "13px", fontWeight: "700", color: "#334155" },
  selectPackageDropdown: { width: "100%", height: "50px", padding: "0 16px", border: "1px solid #cbd5e1", borderRadius: "12px", fontSize: "14px", backgroundColor: "#f8fafc", fontWeight: "600" },
  primaryButton: { backgroundColor: "#2563eb", color: "#ffffff", border: "none", padding: "16px 24px", borderRadius: "12px", fontSize: "16px", fontWeight: "800", cursor: "pointer", width: "100%", marginTop: "8px" },
  fullButton: { marginTop: "20px", width: "100%", padding: "14px", fontSize: "15px" },
  buttonDisabled: { opacity: 0.6, cursor: "not-allowed" },
  dateSection: { marginTop: "28px", paddingTop: "28px", borderTop: "1px solid #f1f5f9" },
  dateLabel: { display: "block", fontWeight: "700", fontSize: "13px", color: "#334155", marginBottom: "8px" },
  dateInput: { width: "100%", height: "50px", padding: "0 16px", border: "1px solid #cbd5e1", borderRadius: "12px", fontSize: "15px", backgroundColor: "#f8fafc", fontWeight: "600", boxSizing: "border-box" },
  dashboardMain: { maxWidth: "1150px", margin: "-40px auto 60px auto", padding: "0 20px", position: "relative", zIndex: 2 },
  resultsSection: { marginTop: "20px" },
  routeSummary: { display: "flex", justifyContent: "space-between", alignItems: "center", backgroundColor: "#ffffff", padding: "24px 28px", borderRadius: "18px", border: "1px solid #e2e8f0", marginBottom: "36px" },
  routePoints: { display: "flex", alignItems: "center", gap: "12px" },
  routePointLabel: { fontSize: "12px", fontWeight: "800", color: "#64748b" },
  routePoint: { fontSize: "16px", fontWeight: "800", color: "#0f172a" },
  distanceBadge: { backgroundColor: "#eff6ff", color: "#1d4ed8", padding: "8px 16px", borderRadius: "20px", fontSize: "13px", fontWeight: "700" },
  resultsHeader: { marginBottom: "24px" },
  h2: { fontSize: "24px", fontWeight: "800", color: "#0f172a", margin: "0 0 4px 0" },
  vehicleGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "28px" },
  vehicleCard: { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "20px", padding: "32px", display: "flex", flexDirection: "column" },
  cardHeaderTop: { display: "flex", justifyContent: "space-between", marginBottom: "20px" },
  vehicleIcon: { fontSize: "30px", backgroundColor: "#eff6ff", width: "60px", height: "60px", borderRadius: "16px", display: "flex", alignItems: "center", justifyContent: "center" },
  categoryBadge: { fontSize: "11px", fontWeight: "800", backgroundColor: "#f0fdf4", color: "#15803d", padding: "6px 12px", borderRadius: "14px" },
  vehicleTitle: { fontSize: "20px", fontWeight: "800", color: "#0f172a", marginBottom: "6px" },
  vehicleRate: { fontSize: "13px", color: "#64748b", marginBottom: "24px", fontWeight: "600" },
  fareContainer: { marginTop: "auto", paddingTop: "20px", borderTop: "1px solid #f1f5f9", display: "flex", justifyContent: "space-between", alignItems: "center" },
  fareLabel: { fontSize: "12px", fontWeight: "700", color: "#64748b" },
  fare: { fontSize: "24px", fontWeight: "800", color: "#2563eb" },
  messageBox: { backgroundColor: "#ffffff", padding: "60px 20px", borderRadius: "20px", border: "1px solid #e2e8f0", textAlign: "center", boxShadow: "0 10px 30px rgba(0, 0, 0, 0.03)" },
  funnyLoaderContainer: { position: "relative", height: "50px", marginBottom: "16px", display: "flex", alignItems: "center", justifyContent: "center" },
  carMovingIcon: { fontSize: "24px", position: "absolute" },
  messageText: { fontSize: "16px", fontWeight: "800", color: "#0f172a", margin: 0 },
  loadingSpinner: { width: "50px", height: "50px", border: "4px solid #e2e8f0", borderTopColor: "#2563eb", borderRadius: "50%" },
  modalOverlay: { position: "fixed", top: 0, left: 0, width: "100vw", height: "100vh", backgroundColor: "rgba(15, 23, 42, 0.65)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: "20px" },
  modalCard: { backgroundColor: "#ffffff", width: "100%", maxWidth: "540px", borderRadius: "24px", overflow: "hidden" },
  modalHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "24px 28px", borderBottom: "1px solid #e2e8f0", backgroundColor: "#f8fafc" },
  modalEyebrow: { fontSize: "11px", fontWeight: "800", color: "#2563eb", letterSpacing: "1px", display: "block", marginBottom: "4px" },
  modalTitle: { fontSize: "18px", fontWeight: "800", color: "#0f172a", margin: 0 },
  closeModalButton: { background: "none", border: "none", fontSize: "18px", fontWeight: "bold", color: "#64748b", cursor: "pointer" },
  modalBody: { padding: "28px", maxHeight: "65vh", overflowY: "auto", display: "flex", flexDirection: "column", gap: "20px" },
  ruleSection: { backgroundColor: "#f8fafc", padding: "18px", borderRadius: "14px", border: "1px solid #e2e8f0" },
  ruleTitle: { color: "#155c3c", fontSize: "14px", fontWeight: "800", margin: "0 0 10px 0" },
  ruleList: { margin: 0, paddingLeft: "18px", fontSize: "13px", color: "#334155", lineHeight: "1.6", display: "flex", flexDirection: "column", gap: "6px" },
  modalFooter: { padding: "20px 28px", borderTop: "1px solid #e2e8f0", backgroundColor: "#f8fafc", display: "flex", justifyContent: "flex-end" },
  modalActionBtn: { backgroundColor: "#2563eb", color: "#ffffff", border: "none", padding: "12px 24px", borderRadius: "10px", fontSize: "14px", fontWeight: "700", cursor: "pointer" },
  modalCancelAction: { backgroundColor: "#e2e8f0", color: "#334155", border: "none", padding: "12px 20px", borderRadius: "10px", fontSize: "14px", fontWeight: "700", cursor: "pointer" },
  modalFooterButtons: { display: "flex", gap: "10px", justifyContent: "flex-end" },
  contactOptionCard: { display: "flex", alignItems: "center", gap: "14px", backgroundColor: "#f8fafc", border: "1px solid #e2e8f0", padding: "14px 16px", borderRadius: "14px", cursor: "pointer", width: "100%", boxSizing: "border-box" }
};
