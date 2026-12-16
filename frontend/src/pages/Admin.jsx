import { useEffect, useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import API from "../services/api";
import Sidebar from "../components/Sidebar";
import { Headphones, Phone, Star, Tag } from "lucide-react";

export default function Admin() {
  const navigate = useNavigate();

  const [bookings, setBookings] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [selectedDriverId, setSelectedDriverId] = useState("");
  const [fleetVehicles, setFleetVehicles] = useState([]);
  const [newFleetVehicle, setNewFleetVehicle] = useState({ model: "", registration: "", category: "" });
  const [fleetLoading, setFleetLoading] = useState(false);
  const [driverDocuments, setDriverDocuments] = useState([]);
  const [driverDocumentBusy, setDriverDocumentBusy] = useState("");
  const [pricing, setPricing] = useState([]);
  const [feedbackList, setFeedbackList] = useState([]);
  const [ticketsList, setTicketsList] = useState([]);

  const [loading, setLoading] = useState(true);
  const [pricingLoading, setPricingLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [refundFilter, setRefundFilter] = useState("all");

  const [selectedBooking, setSelectedBooking] = useState(null);
  const [confirmingBooking, setConfirmingBooking] = useState(false);
  const [cancellationReviewBusy, setCancellationReviewBusy] = useState("");
  const [cancellationReviewError, setCancellationReviewError] = useState("");
  const [paymentProof, setPaymentProof] = useState(null);
  const [loadingProof, setLoadingProof] = useState(false);
  const [refundReference, setRefundReference] = useState("");

  const [selectedTicket, setSelectedTicket] = useState(null);
  const [resolutionText, setResolutionText] = useState("");

  const [editingPrice, setEditingPrice] = useState(null);
  const [newPrice, setNewPrice] = useState("");

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [successModalMessage, setSuccessModalMessage] = useState("");
  const [successActionCallback, setSuccessActionCallback] = useState(null);

  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const [expandedRoutes, setExpandedRoutes] = useState({});

  const [showPricingModal, setShowPricingModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showTicketsModal, setShowTicketsModal] = useState(false);
  const [showContactModal, setShowContactModal] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState([
    { sender: "bot", text: "Hello Admin! I am your GoTrip Admin Assistant. How can I assist you with platform management today?" }
  ]);
  const [inputMessage, setInputMessage] = useState("");
  const [chatLoading, setChatLoading] = useState(false);

  const toggleRouteExpand = (id) => {
    setExpandedRoutes((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const loadBookings = async () => {
    try {
      setLoading(true);
      setError("");
      const response = await API.get("/admin/bookings");
      setBookings(response.data || []);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to load bookings");
    } finally {
      setLoading(false);
    }
  };

  const loadPricing = async () => {
    try {
      setPricingLoading(true);
      const response = await API.get("/pricing");
      setPricing(response.data || []);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to load pricing");
    } finally {
      setPricingLoading(false);
    }
  };

  const loadSupportData = async () => {
    try {
      const response = await API.get("/admin/support-data");
      setFeedbackList(response.data?.feedback || []);
      setTicketsList(response.data?.tickets || []);
    } catch (err) {
      console.error("Failed to load support data", err);
    }
  };

  const loadDrivers = async () => {
    try {
      const response = await API.get("/admin/drivers");
      setDrivers(response.data || []);
    } catch (err) {
      console.error("Failed to load drivers", err);
    }
  };

  const loadFleetVehicles = async () => {
    setFleetLoading(true);
    try {
      const response = await API.get("/admin/fleet-vehicles");
      setFleetVehicles(response.data || []);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to load GoTrip fleet vehicles.");
    } finally {
      setFleetLoading(false);
    }
  };

  useEffect(() => {
    loadBookings();
    loadPricing();
    loadSupportData();
    loadDrivers();
    loadFleetVehicles();
  }, []);

  useEffect(() => {
    async function fetchPaymentProof() {
      if (!selectedBooking?.id) {
        setPaymentProof(null);
        return;
      }
      try {
        setLoadingProof(true);
        const res = await API.get(`/admin/bookings/${selectedBooking.id}/payment`);
        setPaymentProof(res.data || null);
      } catch (err) {
        setPaymentProof(null);
      } finally {
        setLoadingProof(false);
      }
    }
    fetchPaymentProof();
  }, [selectedBooking?.id]);

  useEffect(() => {
    let active = true;
    async function fetchDriverDocuments() {
      if (!selectedDriverId) { setDriverDocuments([]); return; }
      try {
        const response = await API.get(`/admin/drivers/${selectedDriverId}/documents`);
        if (active) setDriverDocuments(response.data || []);
      } catch {
        if (active) setDriverDocuments([]);
      }
    }
    fetchDriverDocuments();
    return () => { active = false; };
  }, [selectedDriverId]);

  const totalBookings = bookings.length;
  const confirmedBookings = bookings.filter((b) => String(b.status).toLowerCase() === "confirmed").length;
  const pendingBookings = bookings.filter((b) => String(b.status).toLowerCase() === "pending").length;
  const cancelledBookings = bookings.filter((b) => String(b.status).toLowerCase() === "cancelled").length;
  const confirmedAmount = bookings
    .filter((booking) => String(booking.status).toLowerCase() === "confirmed")
    .reduce((total, booking) => total + Number(booking.total_fare || 0), 0);
  const cancelledAmount = bookings
    .filter((booking) => ["cancelled", "canceled"].includes(String(booking.status).toLowerCase()))
    .reduce((total, booking) => total + Number(booking.total_fare || 0), 0);

  const filteredBookings = useMemo(() => {
    const searchText = search.toLowerCase().trim();
    return bookings.filter((booking) => {
      const customer = booking.customer_name || booking.name || "";
      const mobile = booking.mobile || "";
      const bookingReference = booking.booking_reference || "";
      const from = booking.from_location || "";
      const to = booking.to_location || "";
      const utr = booking.transaction_ref || "";

      const matchesSearch =
        !searchText ||
        String(bookingReference).toLowerCase().includes(searchText) ||
        String(customer).toLowerCase().includes(searchText) ||
        String(mobile).toLowerCase().includes(searchText) ||
        String(from).toLowerCase().includes(searchText) ||
        String(to).toLowerCase().includes(searchText) ||
        String(utr).toLowerCase().includes(searchText);

      const bookingStatus = String(booking.status || "pending").toLowerCase();
      const matchesStatus = statusFilter === "all" || bookingStatus === statusFilter;
      const refundStatus = String(booking.refund_status || "not_required").toLowerCase();
      const matchesRefund = refundFilter === "all" || refundStatus === refundFilter;
      return matchesSearch && matchesStatus && matchesRefund;
    });
  }, [bookings, search, statusFilter, refundFilter]);

  const totalPages = Math.ceil(filteredBookings.length / itemsPerPage) || 1;
  const paginatedBookings = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredBookings.slice(start, start + itemsPerPage);
  }, [filteredBookings, currentPage]);

  const updateBookingStatus = async (bookingId, status) => {
    try {
      const response = await API.patch(`/admin/bookings/${bookingId}/status`, { status });
      setSelectedBooking((prev) => prev?.id === bookingId ? { ...prev, ...response.data?.booking, status } : prev);
      setSuccessModalMessage("Booking status updated successfully.");
      await loadBookings();
    } catch (err) {
      setError(err.response?.data?.message || "Unable to update booking status");
    }
  };

  const confirmBookingForDriver = async (bookingId) => {
    setConfirmingBooking(true);
    setError("");
    setMessage("");
    try {
      const response = await API.patch(`/admin/bookings/${bookingId}/status`, { status: "confirmed" });
      setSelectedBooking((current) => current?.id === bookingId ? { ...current, ...response.data?.booking, status: "confirmed" } : current);
      setMessage("Booking confirmed. Choose a driver and send the ride request below.");
      await loadBookings();
    } catch (err) {
      setError(err.response?.data?.message || "Unable to confirm this booking.");
    } finally {
      setConfirmingBooking(false);
    }
  };

  const updateRefundStatus = async (bookingId) => {
    if (!refundReference.trim()) {
      setError("Enter the refund transfer UTR or reference before marking it processed.");
      return;
    }
    try {
      const response = await API.patch(`/admin/bookings/${bookingId}/refund-status`, {
        refundReference: refundReference.trim(),
      });
      setPaymentProof((prev) => prev ? { ...prev, ...response.data?.payment } : prev);
      setSelectedBooking((prev) => prev?.id === bookingId ? {
        ...prev,
        payment_status: response.data?.payment?.status || "verified",
        refund_status: "processed",
        refund_processed_at: response.data?.payment?.refund_processed_at || new Date().toISOString(),
        refund_reference: response.data?.payment?.refund_reference || refundReference.trim(),
      } : prev);
      setSuccessModalMessage("Refund marked processed. The customer has been emailed.");
      await loadBookings();
    } catch (err) {
      setError(err.response?.data?.message || "Unable to update refund status");
    }
  };

  const updatePaymentStatus = async (bookingId, paymentStatus) => {
    try {
      await API.patch(`/admin/bookings/${bookingId}/payment-status`, { status: paymentStatus });
      setPaymentProof(prev => prev ? { ...prev, status: paymentStatus } : { status: paymentStatus });
      setSuccessModalMessage("Payment status updated successfully.");
      await loadBookings();
    } catch (err) {
      setError(err.response?.data?.message || "Unable to update payment status");
    }
  };

  const assignDriver = async (bookingId) => {
    if (!selectedDriverId) return setError("Choose a driver first.");
    try {
      const response = await API.patch(`/admin/bookings/${bookingId}/driver`, { driverId: Number(selectedDriverId) });
      const driver = drivers.find((item) => String(item.id) === String(selectedDriverId));
      setSelectedBooking((prev) => prev?.id === bookingId ? {
        ...prev,
        ...response.data?.booking,
        driver_name: driver?.name || "Driver",
      } : prev);
      setSuccessModalMessage("Driver assigned. The ride request will appear on their dashboard.");
      await loadBookings();
    } catch (err) {
      setError(err.response?.data?.message || "Unable to assign this driver.");
    }
  };

  const addFleetVehicle = async (event) => {
    event.preventDefault();
    try {
      const response = await API.post("/admin/fleet-vehicles", newFleetVehicle);
      setFleetVehicles((current) => [...current, response.data.vehicle]);
      setNewFleetVehicle({ model: "", registration: "", category: "" });
      setSuccessModalMessage("GoTrip fleet vehicle added.");
    } catch (err) {
      setError(err.response?.data?.message || "Unable to add fleet vehicle.");
    }
  };

  const assignFleetVehicle = async (vehicle, assignedDriverId, isActive = vehicle.is_active) => {
    try {
      const response = await API.patch(`/admin/fleet-vehicles/${vehicle.id}`, {
        model: vehicle.model,
        registration: vehicle.registration,
        category: vehicle.category,
        isActive,
        assignedDriverId: isActive ? (assignedDriverId || null) : null,
      });
      setFleetVehicles((current) => current.map((item) => String(item.id) === String(vehicle.id) ? { ...item, ...response.data.vehicle, driver_name: drivers.find((driver) => String(driver.id) === String(assignedDriverId))?.name || null } : item));
      await Promise.all([loadDrivers(), loadFleetVehicles()]);
      setSuccessModalMessage("GoTrip fleet assignment updated.");
    } catch (err) {
      setError(err.response?.data?.message || "Unable to update the fleet assignment.");
      await loadFleetVehicles();
    }
  };

  const reviewDriverCancellation = async (bookingId, decision) => {
    setCancellationReviewBusy(decision);
    setCancellationReviewError("");
    try {
      const response = await API.patch(`/admin/bookings/${bookingId}/driver-cancellation`, { decision });
      setSelectedBooking((prev) => prev?.id === bookingId ? {
        ...prev,
        driver_cancel_request_status: decision,
        ...(decision === "approved" ? { status: "cancelled", driver_status: "cancelled" } : {}),
      } : prev);
      setSuccessModalMessage(response.data?.message || (decision === "approved" ? "Driver cancellation approved. The booking is cancelled; review any pending customer refund." : "Driver cancellation request declined."));
      await loadBookings();
    } catch (err) {
      setCancellationReviewError(err.response?.data?.message || "Unable to review this cancellation request. Please refresh and try again.");
    } finally {
      setCancellationReviewBusy("");
    }
  };

  const reviewDriverDocument = async (driverId, documentType, reviewStatus) => {
    const key = `${documentType}:${reviewStatus}`;
    setDriverDocumentBusy(key);
    try {
      const response = await API.patch(`/admin/drivers/${driverId}/documents/${documentType}/review`, { reviewStatus });
      setDriverDocuments((current) => current.map((document) => document.document_type === documentType ? response.data.document : document));
    } catch (err) {
      setError(err.response?.data?.message || "Unable to update driver document status.");
    } finally {
      setDriverDocumentBusy("");
    }
  };

  const downloadDriverDocument = async (driverId, documentType) => {
    try {
      const response = await API.get(`/admin/drivers/${driverId}/documents/${documentType}`, { responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = driverDocuments.find((doc) => doc.document_type === documentType)?.file_name || `${documentType}-document`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to download this driver document.");
    }
  };

  const updatePrice = async (pricingId) => {
    const price = Number(newPrice);
    if (!price || price <= 0) {
      setError("Please enter a valid price.");
      return;
    }
    try {
      await API.patch(`/admin/pricing/${pricingId}`, { ratePerKm: price });
      setSuccessModalMessage("Pricing updated successfully.");
      setEditingPrice(null);
      setNewPrice("");
      await loadPricing();
    } catch (err) {
      setError(err.response?.data?.message || "Unable to update pricing");
    }
  };

  const handleTicketResolutionSubmit = async (e) => {
    e.preventDefault();
    if (!selectedTicket) return;

    try {
      setError("");
      setMessage("");

      await API.patch(`/admin/tickets/${selectedTicket.id}/resolve`, {
        resolution: resolutionText,
        status: "resolved"
      });

      setSuccessModalMessage(`Support ticket #TK-${selectedTicket.id} resolved successfully and notification sent.`);
      setSelectedTicket(null);
      setResolutionText("");
      await loadSupportData();
    } catch (err) {
      setError(err.response?.data?.message || "Unable to submit ticket resolution");
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!inputMessage.trim()) return;

    const userMsg = inputMessage.trim();
    setChatMessages((prev) => [...prev, { sender: "user", text: userMsg }]);
    setInputMessage("");
    setChatLoading(true);

    setTimeout(() => {
      let botReply = "As an admin, you can manage bookings, verify advance payments, adjust pricing tiers, and resolve customer support tickets.";
      const lower = userMsg.toLowerCase();

      if (lower.includes("booking") || lower.includes("status")) {
        botReply = "You can update any reservation's status directly from the bookings table or by clicking the Booking Reference ID.";
      } else if (lower.includes("payment") || lower.includes("utr")) {
        botReply = "Click on any booking reference to inspect the customer's UPI payment proof and UTR reference number.";
      } else if (lower.includes("ticket") || lower.includes("support")) {
        botReply = "Click on 'Support Tickets' in the header to view open customer tickets and write resolution responses.";
      } else if (lower.includes("price") || lower.includes("rate")) {
        botReply = "Use 'Pricing Management' to update per-kilometer rates across outstation and local vehicle fleets.";
      }

      setChatMessages((prev) => [...prev, { sender: "bot", text: botReply }]);
      setChatLoading(false);
    }, 700);
  };

  const formatDateTime = (dateStr) => {
    if (!dateStr) return "-";
    const value = new Date(dateStr);
    if (Number.isNaN(value.getTime())) return dateStr;
    return value.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    });
  };

  const formatTravelDateTime = (dateValue, timeValue) => {
    if (!dateValue) return "-";
    const datePart = String(dateValue).slice(0, 10);
    const timePart = String(timeValue || "").slice(0, 8);
    if (!timePart) {
      const [year, month, day] = datePart.split("-").map(Number);
      return year && month && day
        ? new Date(year, month - 1, day, 12).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
        : datePart;
    }
    const parsed = new Date(`${datePart}T${timePart}+05:30`);
    return Number.isNaN(parsed.getTime()) ? `${datePart} ${timePart.slice(0, 5)}` : parsed.toLocaleString("en-IN", {
      day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata",
    });
  };

  const formatMoney = (amount) =>
    Number(amount || 0).toLocaleString("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2
    });

  const statusClass = (status) => String(status || "pending").toLowerCase().replace(/\s+/g, "-");

  const effectiveUtr = paymentProof?.transaction_ref || selectedBooking?.transaction_ref;
  const effectiveAmount = paymentProof?.amount || selectedBooking?.advance_amount;
  const effectiveUpi = paymentProof?.upi_id || selectedBooking?.upi_id || "8465826241-3@ybl";
  const effectiveRefundStatus = paymentProof?.refund_status || selectedBooking?.refund_status || "not_required";
  const effectivePaymentStatus = effectiveRefundStatus === "processed"
    ? "verified"
    : paymentProof?.status || selectedBooking?.payment_status || "pending";
  const effectiveRefundAmount = paymentProof?.refund_amount || selectedBooking?.refund_amount;
  const effectiveRefundReference = paymentProof?.refund_reference || selectedBooking?.refund_reference;

  return (
    <div className="admin-page has-sidebar" style={styles.adminPage}>
      <Sidebar actions={[
        { label: "Pricing", icon: Tag, onClick: () => setShowPricingModal(true) },
        { label: "Feedback", icon: Star, badge: feedbackList.length, onClick: () => setShowFeedbackModal(true) },
        { label: "Support tickets", icon: Headphones, badge: ticketsList.filter((t) => t.status === "open" || t.status === "in_progress").length, onClick: async () => { await loadSupportData(); setShowTicketsModal(true); } },
        { label: "Contact", icon: Phone, onClick: () => setShowContactModal(true) },
      ]} />

      <main className="admin-container" style={styles.adminContainer}>
        <div className="admin-heading" style={styles.titleRow}>
          <div>
            <span style={styles.eyebrow}>ADMINISTRATION PANEL</span>
            <h1 style={styles.h1}>Booking Management</h1>
            <p style={styles.subtitle}>
              Review customer reservations, confirm trips, manage fares, and support travellers.
            </p>
          </div>
          <button
            type="button"
            style={styles.refreshButton}
            onClick={() => {
              loadBookings();
              loadPricing();
              loadSupportData();
              loadDrivers();
              loadFleetVehicles();
            }}
          >
            ↻ Refresh Data
          </button>
        </div>

        {message && <div style={styles.successMessage}>{message}</div>}
        {error && <div style={styles.errorMessage}>{error}</div>}

        <section className="admin-stats" style={styles.statsGrid}>
          <div style={styles.statCard}>
            <div style={styles.statIconBox}>📋</div>
            <div>
              <span style={styles.statLabel}>Total Bookings</span>
              <strong style={styles.statValue}>{totalBookings}</strong>
            </div>
          </div>
          <div style={{ ...styles.statCard, borderLeft: "4px solid #16a34a" }}>
            <div style={{ ...styles.statIconBox, backgroundColor: "#dcfce7", color: "#16a34a" }}>✓</div>
            <div>
              <span style={styles.statLabel}>Confirmed</span>
              <strong style={styles.statValue}>{confirmedBookings}</strong>
            </div>
          </div>
          <div style={{ ...styles.statCard, borderLeft: "4px solid #ca8a04" }}>
            <div style={{ ...styles.statIconBox, backgroundColor: "#fef9c3", color: "#ca8a04" }}>⏳</div>
            <div>
              <span style={styles.statLabel}>Pending</span>
              <strong style={styles.statValue}>{pendingBookings}</strong>
            </div>
          </div>
          <div style={{ ...styles.statCard, borderLeft: "4px solid #dc2626" }}>
            <div style={{ ...styles.statIconBox, backgroundColor: "#fee2e2", color: "#dc2626" }}>×</div>
            <div>
              <span style={styles.statLabel}>Cancelled</span>
              <strong style={styles.statValue}>{cancelledBookings}</strong>
            </div>
          </div>
          <div style={{ ...styles.statCard, borderLeft: "4px solid #16845b" }}>
            <div style={{ ...styles.statIconBox, backgroundColor: "#dcfce7", color: "#16845b" }}>₹</div>
            <div>
              <span style={styles.statLabel}>Confirmed Amount</span>
              <strong style={styles.statValue}>{formatMoney(confirmedAmount)}</strong>
            </div>
          </div>
          <div style={{ ...styles.statCard, borderLeft: "4px solid #dc2626" }}>
            <div style={{ ...styles.statIconBox, backgroundColor: "#fee2e2", color: "#dc2626" }}>↩</div>
            <div>
              <span style={styles.statLabel}>Cancelled Amount</span>
              <strong style={styles.statValue}>{formatMoney(cancelledAmount)}</strong>
            </div>
          </div>
        </section>

        <section style={{ ...styles.adminSection, marginTop: "18px" }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "12px" }}>
            <div><span style={styles.eyebrow}>GOTRIP-OWNED VEHICLES</span><h2 style={{ margin: "4px 0 0", color: "#173729", fontSize: "18px" }}>Fleet management</h2></div>
            <small style={{ color: "#64748b" }}>Add company vehicles and assign one active vehicle to each driver.</small>
          </div>
          <form onSubmit={addFleetVehicle} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "8px", marginBottom: "14px" }}>
            {[["model", "Vehicle model", "Ertiga"], ["registration", "Registration number", "KA 05 AB 1234"], ["category", "Category", "SUV"]].map(([field, label, placeholder]) => <label key={field} style={{ color: "#456453", fontSize: "11px", fontWeight: 750 }}>{label}<input required value={newFleetVehicle[field]} maxLength={field === "model" ? 100 : field === "registration" ? 30 : 40} onChange={(event) => setNewFleetVehicle((current) => ({ ...current, [field]: event.target.value }))} placeholder={placeholder} style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: "4px", padding: "9px 10px", border: "1px solid #cbd9ce", borderRadius: "8px", color: "#173729", background: "#fff" }} /></label>)}
            <button type="submit" className="viewButton" style={{ ...styles.viewButton, alignSelf: "end", minHeight: "38px" }}>Add GoTrip vehicle</button>
          </form>
          {fleetLoading ? <p style={{ color: "#64748b", fontSize: "13px" }}>Loading fleet…</p> : fleetVehicles.length === 0 ? <p style={{ color: "#64748b", fontSize: "13px" }}>No GoTrip vehicles added yet.</p> : <div style={{ display: "grid", gap: "8px" }}>
            {fleetVehicles.map((vehicle) => <div key={vehicle.id} style={{ display: "grid", gridTemplateColumns: "minmax(190px, 1.2fr) minmax(145px, .7fr) minmax(180px, 1fr) auto", alignItems: "center", gap: "10px", padding: "10px 12px", border: "1px solid #dbe8df", borderRadius: "10px", background: "#f9fbf9" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "5px" }}>
                {[['model', 'Model'], ['registration', 'Registration'], ['category', 'Category']].map(([field, label]) => <label key={field} style={{ color: "#64748b", fontSize: "10px" }}>{label}<input value={vehicle[field] || ""} onChange={(event) => setFleetVehicles((current) => current.map((item) => String(item.id) === String(vehicle.id) ? { ...item, [field]: event.target.value } : item))} maxLength={field === "model" ? 100 : field === "registration" ? 30 : 40} style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: "3px", padding: "6px", border: "1px solid #cbd9ce", borderRadius: "6px", color: "#173729", background: "#fff" }} /></label>)}
                <button type="button" className="viewButton" style={{ ...styles.viewButton, alignSelf: "end" }} onClick={() => assignFleetVehicle(vehicle, vehicle.assigned_driver_id)}>Save details</button>
              </div>
              <span style={{ color: vehicle.is_active ? "#187447" : "#8b3a31", fontSize: "12px", fontWeight: 750 }}>{vehicle.is_active ? "Active fleet vehicle" : "Inactive"}</span>
              <label style={{ color: "#456453", fontSize: "11px", fontWeight: 750 }}>Assigned driver<select value={vehicle.assigned_driver_id || ""} disabled={!vehicle.is_active} onChange={(event) => assignFleetVehicle(vehicle, event.target.value)} style={{ display: "block", width: "100%", marginTop: "4px", padding: "8px", border: "1px solid #cbd9ce", borderRadius: "8px", color: "#173729", background: "#fff" }}><option value="">Unassigned</option>{drivers.map((driver) => <option key={driver.id} value={driver.id}>{driver.name || driver.mobile || driver.email}</option>)}</select></label>
              <button type="button" className="viewButton" style={styles.viewButton} onClick={() => assignFleetVehicle(vehicle, vehicle.assigned_driver_id, !vehicle.is_active)}>{vehicle.is_active ? "Deactivate" : "Activate"}</button>
            </div>)}
          </div>}
        </section>

        <section className="admin-bookings-panel" style={styles.adminSection}>
          <div style={styles.bookingControls}>
            <div style={styles.searchBoxContainer}>
              <span style={styles.searchIcon}>⌕</span>
              <input
                type="text"
                placeholder="Search reference, customer name, mobile, route, or UTR..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={styles.searchInput}
              />
            </div>
            <div style={styles.filterButtonsGroup}>
              {["all", "pending", "confirmed", "completed", "cancelled"].map((st) => (
                <button
                  key={st}
                  type="button"
                  style={{
                    ...styles.filterBtn,
                    ...(statusFilter === st ? styles.filterBtnActive : {})
                  }}
                  onClick={() => setStatusFilter(st)}
                >
                  {st === "all" ? "All" : st.charAt(0).toUpperCase() + st.slice(1)}
                </button>
              ))}
            </div>
            <label className="refund-filter-control">
              Refund status
              <select
                className="refund-status-filter"
                value={refundFilter}
                onChange={(e) => {
                  setRefundFilter(e.target.value);
                  setCurrentPage(1);
                }}
              >
                <option value="all">All refunds</option>
                <option value="pending">Pending</option>
                <option value="processed">Processed</option>
                <option value="not_required">Not required</option>
              </select>
            </label>
          </div>

          <div className="admin-table-wrapper" style={styles.tableWrapper}>
            {loading ? (
              <div style={styles.messageBox}>
                <div style={styles.funnyLoaderContainer}>
                  <div className="app-car-loader" style={styles.carMovingIcon}>🚗💨</div>
                  <div className="app-spinner" style={styles.loadingSpinner}></div>
                </div>
                <p style={styles.messageText}>Admin dashboard loading travel data...</p>
              </div>
            ) : paginatedBookings.length === 0 ? (
              <div style={styles.messageBox}>
                <p style={styles.messageText}>No bookings found matching your filter criteria.</p>
              </div>
            ) : (
              <table style={styles.table}>
                <thead>
                  <tr style={styles.tableHeaderRow}>
                    <th style={styles.th}>Booking Reference</th>
                    <th style={styles.th}>Customer</th>
                    <th style={styles.th}>Route & Addresses</th>
                    <th style={styles.th}>Booking / Pickup Time</th>
                    <th style={styles.th}>Vehicle</th>
                    <th style={styles.th}>Fare</th>
                    <th style={styles.th}>Status</th>
                    <th style={styles.th}>Refund Status</th>
                    <th style={styles.th}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedBookings.map((booking) => {
                    const isExpanded = !!expandedRoutes[booking.id];
                    return (
                      <tr key={booking.id} style={styles.tableBodyRow}>
                        <td style={styles.td}>
                          <div style={styles.clickableRefText} onClick={() => { setRefundReference(""); setSelectedDriverId(booking.assigned_driver_id ? String(booking.assigned_driver_id) : ""); setSelectedBooking(booking); }}>
                            {booking.booking_reference}
                          </div>
                          <small style={styles.subId}>ID: #{booking.id}</small>
                        </td>
                        <td style={styles.td}>
                          <div style={styles.boldText}>{booking.customer_name || booking.name || "Customer"}</div>
                          {booking.mobile && <small style={styles.subId}>{booking.mobile}</small>}
                        </td>
                        <td style={styles.td}>
                          <div style={styles.routeCellContainer}>
                            <div style={isExpanded ? styles.routeExpandedText : styles.routeTruncatedText}>
                              <span style={styles.routeMarkerFrom}>From:</span> {booking.from_location}
                              <br />
                              <span style={styles.routeMarkerTo}>To:</span> {booking.to_location}
                            </div>
                            <button
                              type="button"
                              style={styles.seeMoreToggleBtn}
                              onClick={() => toggleRouteExpand(booking.id)}
                            >
                              {isExpanded ? "▲ See Less" : "▼ See More"}
                            </button>
                          </div>
                        </td>
                        <td style={styles.td}>
                          <div style={{ fontSize: "12px", color: "#64748b" }}>
                            Booked: {formatDateTime(booking.created_at)}
                          </div>
                          <strong style={{ fontSize: "13px", color: "#1e293b" }}>
                            Pickup: {formatTravelDateTime(booking.travel_date, booking.travel_time)}
                          </strong>
                        </td>
                        <td style={styles.td}>
                          <span className="vehicleBadge" style={styles.vehicleBadge}>🚕 {booking.vehicle_type}</span>
                        </td>
                        <td style={styles.td}>
                          <strong className="fareText" style={styles.fareText}>{formatMoney(booking.total_fare)}</strong>
                        </td>
                        <td style={styles.td}>
                          <select
                            className={`status-select ${statusClass(booking.status)}`}
                            value={booking.status || "pending"}
                            onChange={(e) => updateBookingStatus(booking.id, e.target.value)}
                            style={styles.inlineStatusSelect}
                          >
                            <option value="pending">⏳ Pending</option>
                            <option value="confirmed">✓ Confirmed</option>
                            <option value="completed">✓ Completed</option>
                            <option value="cancelled">✕ Cancelled</option>
                          </select>
                        </td>
                        <td style={styles.td}>
                          <span className={`refund-status-badge ${(booking.refund_status || "not-required").replaceAll("_", "-")}`}>
                            {booking.refund_status === "pending"
                              ? "Refund pending"
                              : booking.refund_status === "processed"
                                ? "Refund processed"
                                : "—"}
                          </span>
                        </td>
                        <td style={styles.td}>
                          <button
                            type="button"
                            className="viewButton"
                            style={styles.viewButton}
                            onClick={() => { setRefundReference(""); setSelectedDriverId(booking.assigned_driver_id ? String(booking.assigned_driver_id) : ""); setSelectedBooking(booking); }}
                          >
                            Verify Details
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {!loading && filteredBookings.length > itemsPerPage && (
            <div style={styles.paginationContainer}>
              <button
                type="button"
                style={{
                  ...styles.pageBtn,
                  ...(currentPage === 1 ? styles.pageBtnDisabled : {})
                }}
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
              >
                Previous
              </button>

              <span style={styles.pageIndicator}>
                Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong>
              </span>

              <button
                type="button"
                style={{
                  ...styles.pageBtn,
                  ...(currentPage === totalPages ? styles.pageBtnDisabled : {})
                }}
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
              >
                Next
              </button>
            </div>
          )}
        </section>
      </main>

      {/* MODAL 1: PRICING CONFIGURATION */}
      {showPricingModal && (
        <div className="admin-modal-overlay" style={styles.modalOverlay} onClick={() => setShowPricingModal(false)}>
          <div style={{ ...styles.modalCard, maxWidth: "750px" }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <span style={styles.modalEyebrow}>FLEET SETUP</span>
                <h3 style={styles.modalTitle}>Pricing Management</h3>
              </div>
              <button type="button" style={styles.closeModalBtn} onClick={() => setShowPricingModal(false)}>
                ✕
              </button>
            </div>

            <div style={{ ...styles.modalBody, maxHeight: "70vh" }}>
              <p style={{ fontSize: "13px", color: "#64748b", margin: "0 0 16px 0" }}>
                Update outstation and local vehicle rates per kilometre across the fleet.
              </p>

              <div style={styles.pricingGrid}>
                {pricingLoading ? (
                  <div style={styles.messageBox}>
                    <div className="app-spinner" style={styles.loadingSpinner}></div>
                  </div>
                ) : pricing.length === 0 ? (
                  <div style={styles.messageBox}>
                    <p style={styles.messageText}>No pricing records found.</p>
                  </div>
                ) : (
                  pricing.map((item) => (
                    <div className="admin-pricing-card" style={styles.pricingCard} key={item.id}>
                      <img
                        className="admin-pricing-image"
                        src={String(item.vehicle_type || "").toLowerCase().includes("7") ? "/images/gotrip-hills-suv.jpg" : "/images/gotrip-ghats-hero.jpg"}
                        alt={`${item.vehicle_type} vehicle on a scenic road`}
                      />
                      <div style={styles.pricingHeaderTop}>
                        <span
                          style={{
                            ...styles.fleetBadge,
                            backgroundColor: item.trip_type === "local" ? "#e0f2fe" : "#dcfce7",
                            color: item.trip_type === "local" ? "#0369a1" : "#166534"
                          }}
                        >
                          {item.trip_type ? item.trip_type.toUpperCase() : "OUTSTATION"}
                        </span>
                      </div>

                      <h3 style={styles.pricingTitle}>{item.vehicle_type}</h3>
                      <p style={styles.pricingSubtitle}>Active rate setup</p>

                      <div style={styles.pricingRateBox}>
                        {editingPrice === item.id ? (
                          <div style={styles.editPriceWrapper}>
                            <div style={styles.priceInputGroup}>
                              <span>₹</span>
                              <input
                                type="number"
                                min="1"
                                step="0.01"
                                value={newPrice}
                                onChange={(e) => setNewPrice(e.target.value)}
                                style={styles.priceInputField}
                                autoFocus
                              />
                              <span>/ KM</span>
                            </div>

                            <div style={styles.editActionButtons}>
                              <button
                                type="button"
                                style={styles.saveRateBtn}
                                onClick={() => updatePrice(item.id)}
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                style={styles.cancelRateBtn}
                                onClick={() => {
                                  setEditingPrice(null);
                                  setNewPrice("");
                                }}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div style={styles.displayRateContainer}>
                            <strong className="admin-pricing-rate" style={styles.rateAmount}>{formatMoney(item.rate_per_km)}</strong>
                            <span style={styles.rateUnit}> / KM</span>
                          </div>
                        )}
                      </div>

                      {editingPrice !== item.id && (
                        <button
                          type="button"
                          className="admin-pricing-edit"
                          style={styles.editRateButton}
                          onClick={() => {
                            setEditingPrice(item.id);
                            setNewPrice(item.rate_per_km);
                          }}
                        >
                          Edit Rate
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div style={styles.modalFooter}>
              <button
                type="button"
                className="admin-modal-close-action"
                style={styles.modalCloseAction}
                onClick={() => setShowPricingModal(false)}
              >
                Close Window
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: FEEDBACK REVIEWS */}
      {showFeedbackModal && (
        <div className="admin-modal-overlay" style={styles.modalOverlay} onClick={() => setShowFeedbackModal(false)}>
          <div className="admin-feedback-modal" style={{ ...styles.modalCard, maxWidth: "700px" }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <span style={styles.modalEyebrow}>RATINGS & REVIEWS</span>
                <h3 style={styles.modalTitle}>Customer Feedback Reviews</h3>
              </div>
              <button type="button" style={styles.closeModalBtn} onClick={() => setShowFeedbackModal(false)}>
                ✕
              </button>
            </div>

            <div style={{ ...styles.modalBody, maxHeight: "65vh" }}>
              {feedbackList.length === 0 ? (
                <div style={styles.messageBox}>
                  <p style={styles.messageText}>No customer feedback submitted yet.</p>
                </div>
              ) : (
                <div style={styles.tableWrapper}>
                  <table className="admin-feedback-table" style={styles.table}>
                    <thead>
                      <tr style={styles.tableHeaderRow}>
                        <th style={styles.th}>Rating</th>
                        <th style={styles.th}>Comments</th>
                        <th style={styles.th}>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {feedbackList.map((item) => (
                        <tr key={item.id} style={styles.tableBodyRow}>
                          <td style={styles.td}>
                            <strong style={{ color: "#ca8a04" }}>{"⭐".repeat(item.rating)}</strong> ({item.rating}/5)
                          </td>
                          <td style={styles.td}>{item.comments || "No comments provided"}</td>
                          <td style={styles.td}>{formatDateTime(item.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div style={styles.modalFooter}>
              <button
                type="button"
                style={styles.modalCloseAction}
                onClick={() => setShowFeedbackModal(false)}
              >
                Close Window
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: SUPPORT TICKETS POP-UP */}
      {showTicketsModal && (
        <div className="admin-modal-overlay" style={styles.modalOverlay} onClick={() => setShowTicketsModal(false)}>
          <div style={{ ...styles.modalCard, maxWidth: "850px" }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <span style={styles.modalEyebrow}>CUSTOMER ASSISTANCE</span>
                <h3 style={styles.modalTitle}>Support Tickets Resolution</h3>
              </div>
              <button type="button" style={styles.closeModalBtn} onClick={() => setShowTicketsModal(false)}>
                ✕
              </button>
            </div>

            <div style={{ ...styles.modalBody, maxHeight: "65vh" }}>
              {ticketsList.length === 0 ? (
                <div style={styles.messageBox}>
                  <p style={styles.messageText}>No support tickets found.</p>
                </div>
              ) : (
                <div style={styles.tableWrapper}>
                  <table style={styles.table}>
                    <thead>
                      <tr style={styles.tableHeaderRow}>
                        <th style={styles.th}>Ticket ID</th>
                        <th style={styles.th}>Customer Email</th>
                        <th style={styles.th}>Subject</th>
                        <th style={styles.th}>Query Description</th>
                        <th style={styles.th}>Date</th>
                        <th style={styles.th}>Status</th>
                        <th style={styles.th}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ticketsList.map((ticket) => (
                        <tr key={ticket.id} style={styles.tableBodyRow}>
                          <td style={styles.td}>
                            <div
                              style={styles.clickableRefText}
                              onClick={() => {
                                setSelectedTicket(ticket);
                                setResolutionText(ticket.resolution || "");
                              }}
                            >
                              #TK-{ticket.id}
                            </div>
                          </td>
                          <td style={styles.td}>{ticket.email || "Not Provided"}</td>
                          <td style={styles.td}>
                            <strong>{ticket.subject}</strong>
                          </td>
                          <td style={styles.td}>{ticket.message}</td>
                          <td style={styles.td}>{formatDateTime(ticket.created_at)}</td>
                          <td style={styles.td}>
                            <span
                              style={{
                                padding: "4px 10px",
                                borderRadius: "8px",
                                fontSize: "12px",
                                fontWeight: "700",
                                backgroundColor:
                                  ticket.status === "resolved" ? "#f0fdf4" : ticket.status === "closed" ? "#f1f5f9" : "#fef9c3",
                                color:
                                  ticket.status === "resolved" ? "#15803d" : ticket.status === "closed" ? "#64748b" : "#854d0e"
                              }}
                            >
                              {ticket.status.toUpperCase()}
                            </span>
                          </td>
                          <td style={styles.td}>
                            <button
                              type="button"
                              className="viewButton"
                              style={styles.viewButton}
                              onClick={() => {
                                setSelectedTicket(ticket);
                                setResolutionText(ticket.resolution || "");
                              }}
                            >
                              Resolve / Reply
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div style={styles.modalFooter}>
              <button
                type="button"
                style={styles.modalCloseAction}
                onClick={() => setShowTicketsModal(false)}
              >
                Close Window
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: TICKET RESOLUTION DIALOG */}
      {selectedTicket && (
        <div className="admin-modal-overlay" style={styles.modalOverlay} onClick={() => setSelectedTicket(null)}>
          <div style={{ ...styles.modalCard, maxWidth: "540px" }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <span style={styles.modalEyebrow}>TICKET RESOLUTION</span>
                <h3 style={styles.modalTitle}>Support Ticket #TK-{selectedTicket.id}</h3>
              </div>
              <button type="button" style={styles.closeModalBtn} onClick={() => setSelectedTicket(null)}>
                ✕
              </button>
            </div>

            <form onSubmit={handleTicketResolutionSubmit} style={styles.modalBody}>
              <div style={styles.modalRouteSummary}>
                <div style={{ width: "100%" }}>
                  <small style={styles.modalSubLabel}>ISSUE SUBJECT</small>
                  <strong style={{ display: "block", fontSize: "14px", color: "#0f172a" }}>{selectedTicket.subject}</strong>
                  <div style={{ marginTop: "8px" }}>
                    <small style={styles.modalSubLabel}>CUSTOMER MESSAGE</small>
                    <p style={{ fontSize: "13px", color: "#334155", margin: "2px 0 0 0", lineHeight: "1.4" }}>
                      {selectedTicket.message}
                    </p>
                  </div>
                </div>
              </div>

              <div style={styles.inputGroupWrapper}>
                <label style={styles.fieldLabel}>Write Resolution Description / Response</label>
                <textarea
                  required
                  rows="4"
                  placeholder="Type the resolution or response for the customer..."
                  value={resolutionText}
                  onChange={(e) => setResolutionText(e.target.value)}
                  style={{ ...styles.dateInput, height: "110px", padding: "10px" }}
                />
              </div>

              <div style={styles.modalFooterButtons}>
                <button
                  type="button"
                  style={styles.modalCancelAction}
                  onClick={() => setSelectedTicket(null)}
                >
                  Cancel
                </button>
                <button type="submit" style={styles.modalActionBtn}>
                  Submit Response & Resolve
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: CONTACT US */}
      {showContactModal && !chatOpen && (
        <div className="admin-modal-overlay" style={styles.modalOverlay} onClick={() => setShowContactModal(false)}>
          <div style={{ ...styles.modalCard, maxWidth: "420px" }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <span style={styles.modalEyebrow}>24/7 ASSISTANCE</span>
                <h3 style={styles.modalTitle}>Contact Support</h3>
              </div>
              <button type="button" style={styles.closeModalBtn} onClick={() => setShowContactModal(false)}>
                ✕
              </button>
            </div>
            <div style={{ ...styles.modalBody, gap: "14px" }}>
              <button
                type="button"
                style={styles.contactOptionCard}
                onClick={() => setChatOpen(true)}
              >
                <div style={{ fontSize: "28px" }}>🤖</div>
                <div style={{ textAlign: "left", flex: 1 }}>
                  <strong style={{ display: "block", fontSize: "15px", color: "#0f172a" }}>Live Chat by Bot</strong>
                  <span style={{ fontSize: "12px", color: "#64748b" }}>Instant answers to admin & platform queries</span>
                </div>
              </button>

              <a
                href="tel:+918465826241"
                style={{ ...styles.contactOptionCard, textDecoration: "none" }}
              >
                <div style={{ fontSize: "28px" }}>📞</div>
                <div style={{ textAlign: "left", flex: 1 }}>
                  <strong style={{ display: "block", fontSize: "15px", color: "#0f172a" }}>Call Helpline</strong>
                  <span style={{ fontSize: "12px", color: "#64748b" }}>Speak directly with technical support (+91 84658 26241)</span>
                </div>
              </a>
            </div>
            <div style={styles.modalFooter}>
              <button type="button" style={styles.modalCancelAction} onClick={() => setShowContactModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 6: LIVE CHAT BY BOT */}
      {chatOpen && (
        <div
          style={styles.modalOverlay}
          onClick={() => {
            setChatOpen(false);
            setShowContactModal(false);
          }}
        >
          <div
            style={{ ...styles.modalCard, maxWidth: "460px", height: "520px", display: "flex", flexDirection: "column" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={styles.modalHeader}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span style={{ fontSize: "20px" }}>🤖</span>
                <div>
                  <h3 style={{ ...styles.modalTitle, fontSize: "16px" }}>GoTrip Admin Assistant</h3>
                  <span style={{ fontSize: "11px", color: "#16a34a", fontWeight: "700" }}>● Online</span>
                </div>
              </div>
              <button
                type="button"
                style={styles.closeModalBtn}
                onClick={() => {
                  setChatOpen(false);
                  setShowContactModal(false);
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ flex: 1, padding: "16px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "12px", backgroundColor: "#f8fafc" }}>
              {chatMessages.map((msg, index) => (
                <div
                  key={index}
                  style={{
                    alignSelf: msg.sender === "user" ? "flex-end" : "flex-start",
                    backgroundColor: msg.sender === "user" ? "#2563eb" : "#ffffff",
                    color: msg.sender === "user" ? "#ffffff" : "#1e293b",
                    padding: "10px 14px",
                    borderRadius: "12px",
                    maxWidth: "80%",
                    fontSize: "13px",
                    boxShadow: "0 2px 4px rgba(0,0,0,0.03)",
                    border: msg.sender === "bot" ? "1px solid #e2e8f0" : "none"
                  }}
                >
                  {msg.text}
                </div>
              ))}
              {chatLoading && (
                <div style={{ alignSelf: "flex-start", backgroundColor: "#ffffff", padding: "8px 12px", borderRadius: "12px", fontSize: "12px", color: "#64748b", border: "1px solid #e2e8f0" }}>
                  Bot is typing...
                </div>
              )}
            </div>

            <form onSubmit={handleSendMessage} style={{ padding: "12px 16px", backgroundColor: "#ffffff", borderTop: "1px solid #e2e8f0", display: "flex", gap: "8px" }}>
              <input
                type="text"
                placeholder="Ask about bookings, pricing, or tickets..."
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                style={{ flex: 1, height: "40px", padding: "0 12px", border: "1px solid #cbd5e1", borderRadius: "8px", fontSize: "13px", outline: "none" }}
              />
              <button type="submit" style={{ backgroundColor: "#2563eb", color: "#fff", border: "none", padding: "0 16px", borderRadius: "8px", fontWeight: "700", cursor: "pointer", fontSize: "13px" }}>
                Send
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 7: SUCCESS ACKNOWLEDGEMENT */}
      {successModalMessage && (
        <div
          className="app-success-overlay"
          style={styles.modalOverlay}
          onClick={() => {
            const cb = successActionCallback;
            setSuccessModalMessage("");
            setSuccessActionCallback(null);
            if (cb) cb();
          }}
        >
          <div className="app-success-modal" role="dialog" aria-modal="true" aria-labelledby="admin-success-title" onClick={(e) => e.stopPropagation()}>
            <div className="app-success-icon" aria-hidden="true">🎉</div>
            <h3 id="admin-success-title">Success!</h3>
            <p>
              {successModalMessage}
            </p>
            <button
              type="button"
              className="app-success-action"
              onClick={() => {
                const cb = successActionCallback;
                setSuccessModalMessage("");
                setSuccessActionCallback(null);
                if (cb) cb();
              }}
            >
              Continue
            </button>
          </div>
        </div>
      )}

      {/* MODAL 8: INSPECTION & ADVANCE PAYMENT AUDIT */}
      {selectedBooking && (
        <div className="admin-modal-overlay" style={styles.modalOverlay} onClick={() => setSelectedBooking(null)}>
          <div style={{ ...styles.modalCard, maxWidth: "600px" }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <span style={styles.modalEyebrow}>PAYMENT & BOOKING VERIFICATION</span>
                <h3 style={styles.modalTitle}>{selectedBooking.booking_reference}</h3>
              </div>
              <button type="button" style={styles.closeModalBtn} onClick={() => setSelectedBooking(null)}>
                ✕
              </button>
            </div>

            <div style={styles.modalBody}>
              <div style={styles.modalRouteSummary}>
                <div style={{ marginBottom: "6px" }}>
                  <small style={styles.modalSubLabel}>BOOKING TIME (BOOKED ON)</small>
                  <strong>{formatDateTime(selectedBooking.created_at)}</strong>
                </div>
                <div style={{ marginBottom: "6px" }}>
                  <small style={styles.modalSubLabel}>SCHEDULED PICKUP TIME</small>
                  <strong style={{ color: "#2563eb" }}>{formatTravelDateTime(selectedBooking.travel_date, selectedBooking.travel_time)}</strong>
                </div>
                <div>
                  <small style={styles.modalSubLabel}>ROUTE</small>
                  <strong>{selectedBooking.from_location} → {selectedBooking.to_location}</strong>
                </div>
              </div>

              <div style={{ marginBottom: "14px", padding: "12px 14px", borderRadius: "10px", border: "1px solid #dbe8df", background: "#f0f8f2" }}>
                <label style={{ display: "block", marginBottom: "8px", color: "#1e4733", fontSize: "13px", fontWeight: 800 }}>
                  Driver assignment {selectedBooking.driver_name ? `· Current: ${selectedBooking.driver_name}` : ""}
                  <select
                    value={selectedDriverId}
                    onChange={(event) => setSelectedDriverId(event.target.value)}
                    disabled={selectedBooking.status !== "confirmed" || !drivers.length}
                    style={{ display: "block", width: "100%", marginTop: "6px", padding: "10px", border: "1px solid #cbd9ce", borderRadius: "8px", color: "#173729", background: "#fff" }}
                  >
                    <option value="">{drivers.length ? "Choose a driver" : "No driver accounts available"}</option>
                    {drivers.map((driver) => <option key={driver.id} value={driver.id}>{driver.name || driver.mobile || driver.email}{driver.driver_online ? " · Online" : " · Offline"}</option>)}
                  </select>
                </label>
                <button type="button" className="viewButton" style={styles.viewButton} disabled={selectedBooking.status !== "confirmed" || !selectedDriverId} onClick={() => assignDriver(selectedBooking.id)}>
                  Send ride request
                </button>
                {selectedBooking.status === "pending" && <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "9px", marginTop: "9px" }}>
                  <span style={{ color: "#6b5424", fontSize: "12px" }}>This booking is pending. Confirm it before assigning a driver.</span>
                  <button type="button" className="viewButton" style={styles.viewButton} disabled={confirmingBooking} onClick={() => confirmBookingForDriver(selectedBooking.id)}>{confirmingBooking ? "Confirming…" : "Confirm booking"}</button>
                </div>}
                {selectedDriverId && (() => {
                  const selectedDriver = drivers.find((driver) => String(driver.id) === String(selectedDriverId));
                  const fleetLabel = [selectedDriver?.driver_vehicle_model, selectedDriver?.driver_vehicle_registration, selectedDriver?.driver_vehicle_category].filter(Boolean).join(" · ");
                  return <small style={{ display: "block", marginTop: "9px", color: "#456453" }}>GoTrip fleet vehicle: {fleetLabel || "None assigned. Assign one in Fleet management."}</small>;
                })()}
                {selectedBooking.status !== "confirmed" && selectedBooking.status !== "pending" && <small style={{ display: "block", marginTop: "6px", color: "#64748b" }}>Only a confirmed booking can be assigned.</small>}
              </div>

              {selectedDriverId && <div style={{ marginBottom: "14px", padding: "12px 14px", borderRadius: "10px", border: "1px solid #dbe8df", background: "#f8fbf8" }}>
                <strong style={{ display: "block", marginBottom: "8px", color: "#1e4733", fontSize: "13px" }}>Driver documents</strong>
                {driverDocuments.length === 0 ? <small style={{ color: "#64748b" }}>No documents uploaded yet.</small> : driverDocuments.map((document) => <div key={document.document_type} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px", padding: "8px 0", borderTop: "1px solid #e2e8e2", fontSize: "12px" }}>
                  <span><strong>{document.document_type.replaceAll("_", " ")}</strong> · {document.review_status} · {document.file_name}</span>
                  <span style={{ display: "flex", gap: "6px" }}>
                    <button type="button" className="viewButton" style={styles.viewButton} onClick={() => downloadDriverDocument(selectedDriverId, document.document_type)}>View file</button>
                    {document.review_status !== "approved" && <button type="button" className="viewButton" style={styles.viewButton} disabled={Boolean(driverDocumentBusy)} onClick={() => reviewDriverDocument(selectedDriverId, document.document_type, "approved")}>{driverDocumentBusy === `${document.document_type}:approved` ? "Saving…" : "Approve"}</button>}
                    {document.review_status !== "rejected" && <button type="button" className="viewButton" style={styles.viewButton} disabled={Boolean(driverDocumentBusy)} onClick={() => reviewDriverDocument(selectedDriverId, document.document_type, "rejected")}>{driverDocumentBusy === `${document.document_type}:rejected` ? "Saving…" : "Reject"}</button>}
                  </span>
                </div>)}
              </div>}

              {selectedBooking.driver_cancel_request_status === "pending" && <div style={{ marginBottom: "14px", padding: "12px 14px", borderRadius: "10px", border: "1px solid #edc878", background: "#fff8e7" }}>
                <strong style={{ display: "block", color: "#724c09", fontSize: "13px" }}>Driver cancellation request · awaiting review</strong>
                <p style={{ margin: "7px 0 10px", color: "#523d17", fontSize: "13px", lineHeight: 1.45 }}>{selectedBooking.driver_cancel_request_reason || "No reason supplied."}</p>
                {cancellationReviewError && <p role="alert" style={{ margin: "0 0 10px", color: "#9b1c1c", fontSize: "12px", lineHeight: 1.45 }}>{cancellationReviewError}</p>}
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  <button type="button" className="viewButton" style={styles.viewButton} disabled={Boolean(cancellationReviewBusy)} onClick={() => reviewDriverCancellation(selectedBooking.id, "approved")}>{cancellationReviewBusy === "approved" ? "Approving…" : "Approve cancellation"}</button>
                  <button type="button" className="viewButton" style={styles.viewButton} disabled={Boolean(cancellationReviewBusy)} onClick={() => reviewDriverCancellation(selectedBooking.id, "rejected")}>{cancellationReviewBusy === "rejected" ? "Declining…" : "Decline request"}</button>
                </div>
              </div>}

              {/* PAYMENT VERIFICATION PROOF AUDIT */}
              <div style={{ backgroundColor: "#eff6ff", border: "1px solid #bfdbfe", padding: "16px", borderRadius: "12px" }}>
                <span style={{ fontSize: "11px", fontWeight: "800", color: "#1d4ed8", textTransform: "uppercase", display: "block", marginBottom: "8px" }}>
                  💳 Advance UPI Payment Verification Proof
                </span>
                {loadingProof ? (
                  <p style={{ fontSize: "13px", color: "#64748b", margin: 0 }}>Loading payment proof...</p>
                ) : effectiveUtr ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "13px", color: "#1e293b" }}>
                    <div>
                      <strong>Amount Paid:</strong> {effectiveAmount ? `₹${effectiveAmount}` : "200/150"}
                    </div>
                    <div>
                      <strong>Target UPI ID:</strong> {effectiveUpi}
                    </div>
                    <div>
                      <strong>Transaction UTR / ID:</strong>{" "}
                      <span style={{ backgroundColor: "#dbeafe", padding: "2px 8px", borderRadius: "4px", fontWeight: "700", color: "#1e40af", letterSpacing: "0.5px" }}>
                        {effectiveUtr}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "4px", paddingTop: "8px", borderTop: "1px solid #bfdbfe" }}>
                      <strong>Payment Status:</strong>
                      <select
                        className={`status-select ${statusClass(effectivePaymentStatus)}`}
                        value={effectivePaymentStatus || "pending"}
                        onChange={async (e) => {
                          const newStatus = e.target.value;
                          await updatePaymentStatus(selectedBooking.id, newStatus);
                        }}
                        style={styles.inlineStatusSelect}
                      >
                        <option value="pending">⏳ Pending</option>
                        <option value="verified">✓ Verified</option>
                        <option value="rejected">✕ Rejected</option>
                      </select>
                    </div>
                    {effectiveRefundStatus !== "not_required" && (
                      <div style={{ marginTop: "8px", padding: "10px", borderRadius: "8px", background: "#fff7ed", border: "1px solid #fed7aa" }}>
                        <div style={{ fontSize: "13px", color: "#7c2d12", fontWeight: 700 }}>
                          Full refund: ₹{Number(effectiveRefundAmount || effectiveAmount || 0).toLocaleString("en-IN")} · {effectiveRefundStatus === "pending" ? "Needs UPI transfer" : "Processed"}
                        </div>
                        {effectiveRefundStatus === "pending" ? (
                          <>
                            <p style={{ margin: "6px 0 10px", fontSize: "12px", color: "#7c2d12" }}>Transfer the refund to the customer’s original UPI payment first. Then mark it processed to email the customer.</p>
                            <label style={{ display: "block", marginBottom: "8px", color: "#334155", fontSize: "12px", fontWeight: 700 }}>
                              Refund transfer UTR / reference
                              <input
                                type="text"
                                value={refundReference}
                                onChange={(event) => setRefundReference(event.target.value)}
                                placeholder="Enter the UTR from your refund transfer"
                                maxLength={100}
                                style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: "5px", padding: "9px 10px", border: "1px solid #cbd5e1", borderRadius: "7px", color: "#17251f", background: "#fff" }}
                              />
                            </label>
                            <button type="button" className="viewButton" style={styles.viewButton} disabled={!refundReference.trim()} onClick={() => updateRefundStatus(selectedBooking.id)}>Mark refund processed</button>
                          </>
                        ) : (
                          <small style={{ display: "block", marginTop: "4px", color: "#166534" }}>
                            Refund date: {selectedBooking.refund_processed_at ? formatDateTime(selectedBooking.refund_processed_at) : "Recorded"}
                            {effectiveRefundReference ? ` · Refund UTR: ${effectiveRefundReference}` : ""}. The customer was notified.
                          </small>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <p style={{ fontSize: "13px", color: "#dc2626", margin: 0 }}>
                    No payment was collected for this booking, so no refund is due.
                  </p>
                )}
              </div>

              <div style={{ backgroundColor: "#f8fafc", padding: "12px 16px", borderRadius: "10px", border: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "13px", fontWeight: "700", color: "#475569" }}>Booking Status:</span>
                <select
                  className={`status-select ${statusClass(selectedBooking.status)}`}
                  value={selectedBooking.status || "pending"}
                  onChange={async (e) => {
                    const newStatus = e.target.value;
                    await updateBookingStatus(selectedBooking.id, newStatus);
                  }}
                  style={styles.inlineStatusSelect}
                >
                  <option value="pending">⏳ Pending Review</option>
                  <option value="confirmed">✓ Confirmed</option>
                  <option value="completed">✓ Completed</option>
                  <option value="cancelled">✕ Cancelled</option>
                </select>
              </div>

              <div style={styles.modalInfoGrid}>
                <div style={styles.modalInfoItem}>
                  <span>Customer Name</span>
                  <strong>{selectedBooking.customer_name || selectedBooking.name || "Customer"}</strong>
                </div>
                <div style={styles.modalInfoItem}>
                  <span>Mobile Contact</span>
                  <strong>{selectedBooking.mobile || "-"}</strong>
                </div>
                <div style={styles.modalInfoItem}>
                  <span>Vehicle Category</span>
                  <strong>{selectedBooking.vehicle_type}</strong>
                </div>
                <div style={styles.modalInfoItem}>
                  <span>Total Distance</span>
                  <strong>{Number(selectedBooking.distance_km || 0).toFixed(0)} KM</strong>
                </div>
              </div>
            </div>

            <div style={styles.modalFooter}>
              <button
                type="button"
                style={styles.modalCloseAction}
                onClick={() => setSelectedBooking(null)}
              >
                Close Window
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  adminPage: {
    minHeight: "100vh",
    backgroundColor: "#f8fafc",
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
    color: "#1e293b",
  },
  adminNav: {
    backgroundColor: "#ffffff",
    borderBottom: "1px solid #e2e8f0",
    boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.02)",
    position: "sticky",
    top: 0,
    zIndex: 100,
  },
  navContainer: {
    maxWidth: "1280px",
    margin: "0 auto",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "14px 24px",
    flexWrap: "wrap",
    gap: "10px",
  },
  navLogo: {
    fontSize: "24px",
    fontWeight: "800",
    color: "#0f172a",
    letterSpacing: "-0.5px",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: "10px",
  },
  logoSpan: {
    color: "#2563eb",
  },
  adminBadgeTag: {
    fontSize: "11px",
    backgroundColor: "#fef3c7",
    color: "#b45309",
    border: "1px solid #fde68a",
    padding: "2px 8px",
    borderRadius: "6px",
    textTransform: "uppercase",
  },
  navRight: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    flexWrap: "wrap",
  },
  navButtonPrimary: {
    backgroundColor: "#eff6ff",
    color: "#2563eb",
    border: "1px solid #bfdbfe",
    padding: "8px 14px",
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: "700",
    cursor: "pointer",
  },
  navButton: {
    backgroundColor: "#ffffff",
    color: "#334155",
    border: "1px solid #cbd5e1",
    padding: "8px 14px",
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer",
  },
  adminContainer: {
    maxWidth: "1280px",
    margin: "0 auto",
    padding: "36px 20px 60px 20px",
  },
  titleRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: "28px",
    gap: "16px",
  },
  eyebrow: {
    fontSize: "11px",
    fontWeight: "800",
    color: "#2563eb",
    letterSpacing: "1.5px",
    marginBottom: "6px",
    display: "block",
    textTransform: "uppercase",
  },
  h1: {
    fontSize: "28px",
    fontWeight: "800",
    color: "#0f172a",
    margin: "0 0 6px 0",
  },
  subtitle: {
    fontSize: "14px",
    color: "#64748b",
    margin: 0,
  },
  refreshButton: {
    backgroundColor: "#eff6ff",
    color: "#2563eb",
    border: "1px solid #bfdbfe",
    padding: "10px 18px",
    borderRadius: "10px",
    fontSize: "13px",
    fontWeight: "700",
    cursor: "pointer",
  },
  successMessage: {
    backgroundColor: "#f0fdf4",
    color: "#166534",
    border: "1px solid #bbf7d0",
    padding: "12px 18px",
    borderRadius: "10px",
    fontSize: "14px",
    fontWeight: "600",
    marginBottom: "20px",
  },
  errorMessage: {
    backgroundColor: "#fef2f2",
    color: "#991b1b",
    border: "1px solid #fecaca",
    padding: "12px 18px",
    borderRadius: "10px",
    fontSize: "14px",
    fontWeight: "600",
    marginBottom: "20px",
  },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: "20px",
    marginBottom: "36px",
  },
  statCard: {
    backgroundColor: "#ffffff",
    padding: "20px",
    borderRadius: "14px",
    border: "1px solid #e2e8f0",
    display: "flex",
    alignItems: "center",
    gap: "16px",
    borderLeft: "4px solid #2563eb",
  },
  statIconBox: {
    width: "48px",
    height: "48px",
    borderRadius: "12px",
    backgroundColor: "#eff6ff",
    color: "#2563eb",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "20px",
    fontWeight: "bold",
  },
  statLabel: {
    fontSize: "12px",
    fontWeight: "600",
    color: "#64748b",
    display: "block",
    marginBottom: "2px",
  },
  statValue: {
    fontSize: "22px",
    fontWeight: "800",
    color: "#0f172a",
  },
  adminSection: {
    backgroundColor: "#ffffff",
    borderRadius: "18px",
    border: "1px solid #e2e8f0",
    padding: "28px",
    marginBottom: "36px",
  },
  bookingControls: {
    display: "flex",
    gap: "14px",
    marginBottom: "20px",
    flexWrap: "wrap",
    alignItems: "center",
  },
  searchBoxContainer: {
    position: "relative",
    flex: "1",
    minWidth: "260px",
  },
  searchIcon: {
    position: "absolute",
    left: "14px",
    top: "50%",
    transform: "translateY(-50%)",
    color: "#64748b",
  },
  searchInput: {
    width: "100%",
    height: "46px",
    padding: "0 14px 0 40px",
    border: "1px solid #cbd5e1",
    borderRadius: "10px",
    fontSize: "14px",
    backgroundColor: "#f8fafc",
    boxSizing: "border-box",
  },
  filterButtonsGroup: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
  },
  filterBtn: {
    backgroundColor: "#f1f5f9",
    color: "#475569",
    border: "1px solid #cbd5e1",
    padding: "10px 16px",
    borderRadius: "10px",
    fontSize: "13px",
    fontWeight: "700",
    cursor: "pointer",
  },
  filterBtnActive: {
    backgroundColor: "#2563eb",
    color: "#ffffff",
    borderColor: "#2563eb",
  },
  tableWrapper: {
    overflowX: "auto",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    textAlign: "left",
    fontSize: "14px",
  },
  tableHeaderRow: {
    borderBottom: "2px solid #e2e8f0",
    backgroundColor: "#f8fafc",
  },
  th: {
    padding: "12px 16px",
    fontSize: "12px",
    fontWeight: "700",
    color: "#475569",
    textTransform: "uppercase",
  },
  tableBodyRow: {
    borderBottom: "1px solid #f1f5f9",
  },
  td: {
    padding: "14px 16px",
    color: "#334155",
    verticalAlign: "top",
  },
  clickableRefText: {
    fontWeight: "700",
    color: "#2563eb",
    cursor: "pointer",
    textDecoration: "underline",
  },
  subId: {
    fontSize: "12px",
    color: "#64748b",
  },
  boldText: {
    fontWeight: "600",
    color: "#1e293b",
  },
  routeCellContainer: {
    maxWidth: "280px",
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },
  routeTruncatedText: {
    fontSize: "13px",
    color: "#334155",
    lineHeight: "1.4",
    display: "-webkit-box",
    WebkitLineClamp: 2,
    WebkitBoxOrient: "vertical",
    overflow: "hidden",
  },
  routeExpandedText: {
    fontSize: "13px",
    color: "#334155",
    lineHeight: "1.5",
    wordBreak: "break-word",
  },
  routeMarkerFrom: {
    fontWeight: "700",
    color: "#16a34a",
    fontSize: "11px",
  },
  routeMarkerTo: {
    fontWeight: "700",
    color: "#dc2626",
    fontSize: "11px",
  },
  seeMoreToggleBtn: {
    background: "none",
    border: "none",
    color: "#2563eb",
    fontSize: "12px",
    fontWeight: "700",
    cursor: "pointer",
    padding: 0,
    textAlign: "left",
    marginTop: "2px",
  },
  vehicleBadge: {
    backgroundColor: "#f1f5f9",
    padding: "4px 10px",
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: "600",
  },
  fareText: {
    fontWeight: "800",
    color: "#2563eb",
  },
  inlineStatusSelect: {
    padding: "6px 10px",
    borderRadius: "8px",
    border: "1px solid #cbd5e1",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer",
  },
  viewButton: {
    backgroundColor: "#eff6ff",
    color: "#2563eb",
    border: "1px solid #bfdbfe",
    padding: "6px 12px",
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: "700",
    cursor: "pointer",
  },
  paginationContainer: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: "24px",
    paddingTop: "16px",
    borderTop: "1px solid #e2e8f0",
  },
  pageBtn: {
    backgroundColor: "#ffffff",
    color: "#334155",
    border: "1px solid #cbd5e1",
    padding: "8px 16px",
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: "700",
    cursor: "pointer",
  },
  pageBtnDisabled: {
    opacity: 0.5,
    cursor: "not-allowed",
    backgroundColor: "#f8fafc",
  },
  pageIndicator: {
    fontSize: "13px",
    color: "#64748b",
  },
  modalOverlay: {
    position: "fixed",
    top: 0,
    left: 0,
    width: "100vw",
    height: "100vh",
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    backdropFilter: "blur(4px)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
    padding: "20px",
  },
  modalCard: {
    backgroundColor: "#ffffff",
    width: "100%",
    maxWidth: "540px",
    borderRadius: "20px",
    boxShadow: "0 25px 50px rgba(0, 0, 0, 0.25)",
    overflow: "hidden",
  },
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "20px 24px",
    borderBottom: "1px solid #e2e8f0",
    backgroundColor: "#f8fafc",
  },
  modalEyebrow: {
    fontSize: "11px",
    fontWeight: "800",
    color: "#2563eb",
    letterSpacing: "1px",
    display: "block",
    marginBottom: "2px",
  },
  modalTitle: {
    fontSize: "18px",
    fontWeight: "800",
    color: "#0f172a",
    margin: 0,
  },
  closeModalBtn: {
    background: "none",
    border: "none",
    fontSize: "18px",
    fontWeight: "bold",
    color: "#64748b",
    cursor: "pointer",
  },
  modalBody: {
    padding: "24px",
    overflowY: "auto",
    display: "flex",
    flexDirection: "column",
    gap: "18px",
  },
  modalRouteSummary: {
    backgroundColor: "#f8fafc",
    color: "#263e2e",
    padding: "14px 16px",
    borderRadius: "10px",
    border: "1px solid #e2e8f0",
  },
  modalSubLabel: {
    fontSize: "10px",
    fontWeight: "700",
    color: "#64748b",
    display: "block",
    marginBottom: "2px",
  },
  modalInfoGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "12px",
  },
  modalInfoItem: {
    backgroundColor: "#f8fafc",
    padding: "10px 12px",
    borderRadius: "8px",
    border: "1px solid #e2e8f0",
    display: "flex",
    flexDirection: "column",
    gap: "2px",
    fontSize: "13px",
    color: "#64748b",
  },
  modalFooter: {
    padding: "16px 24px",
    borderTop: "1px solid #e2e8f0",
    backgroundColor: "#f8fafc",
    display: "flex",
    justifyContent: "flex-end",
  },
  modalCloseAction: {
    backgroundColor: "#2563eb",
    color: "#ffffff",
    border: "none",
    padding: "10px 18px",
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: "700",
    cursor: "pointer",
  },
  messageBox: {
    padding: "40px 20px",
    textAlign: "center",
    color: "#64748b",
  },
  funnyLoaderContainer: {
    position: "relative",
    height: "50px",
    marginBottom: "16px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  carMovingIcon: {
    fontSize: "24px",
    position: "absolute",
  },
  messageText: {
    fontSize: "14px",
    fontWeight: "600",
    margin: 0,
  },
  loadingSpinner: {
    width: "40px",
    height: "40px",
    border: "4px solid #e2e8f0",
    borderTopColor: "#2563eb",
    borderRadius: "50%",
  },
  pricingGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: "20px",
  },
  pricingCard: {
    backgroundColor: "#f8fafc",
    border: "1px solid #e2e8f0",
    borderRadius: "14px",
    padding: "20px",
    display: "flex",
    flexDirection: "column",
  },
  pricingHeaderTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "12px",
  },
  pricingIcon: {
    fontSize: "24px",
  },
  fleetBadge: {
    fontSize: "11px",
    fontWeight: "700",
    padding: "3px 8px",
    borderRadius: "6px",
    textTransform: "uppercase",
  },
  pricingTitle: {
    fontSize: "16px",
    fontWeight: "800",
    color: "#0f172a",
    margin: "0 0 2px 0",
  },
  pricingSubtitle: {
    fontSize: "12px",
    color: "#64748b",
    margin: "0 0 16px 0",
  },
  pricingRateBox: {
    marginTop: "auto",
    marginBottom: "16px",
  },
  displayRateContainer: {
    display: "flex",
    alignItems: "baseline",
  },
  rateAmount: {
    fontSize: "20px",
    fontWeight: "800",
    color: "#2563eb",
  },
  rateUnit: {
    fontSize: "12px",
    color: "#64748b",
    fontWeight: "600",
  },
  editPriceWrapper: {
    display: "flex",
    flexDirection: "column",
    gap: "10px",
  },
  priceInputGroup: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    backgroundColor: "#ffffff",
    border: "1px solid #cbd5e1",
    borderRadius: "8px",
    padding: "6px 10px",
    fontWeight: "600",
  },
  priceInputField: {
    width: "100%",
    border: "none",
    outline: "none",
    fontSize: "15px",
    fontWeight: "700",
    color: "#0f172a",
    backgroundColor: "transparent",
  },
  editActionButtons: {
    display: "flex",
    gap: "8px",
  },
  saveRateBtn: {
    flex: 1,
    backgroundColor: "#2563eb",
    color: "#ffffff",
    border: "none",
    padding: "8px",
    borderRadius: "6px",
    fontWeight: "700",
    cursor: "pointer",
  },
  cancelRateBtn: {
    flex: 1,
    backgroundColor: "#e2e8f0",
    color: "#334155",
    border: "none",
    padding: "8px",
    borderRadius: "6px",
    fontWeight: "700",
    cursor: "pointer",
  },
  editRateButton: {
    backgroundColor: "#ffffff",
    color: "#334155",
    border: "1px solid #cbd5e1",
    padding: "8px",
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: "700",
    cursor: "pointer",
  },
  fieldLabel: {
    fontSize: "13px",
    fontWeight: "700",
    color: "#334155",
    display: "block",
    marginBottom: "6px",
  },
  inputGroupWrapper: {
    display: "flex",
    flexDirection: "column",
  },
  dateInput: {
    width: "100%",
    padding: "10px 14px",
    border: "1px solid #cbd5e1",
    borderRadius: "10px",
    fontSize: "14px",
    outline: "none",
    backgroundColor: "#f8fafc",
    boxSizing: "border-box",
    fontFamily: "inherit",
  },
  modalFooterButtons: {
    display: "flex",
    gap: "10px",
    justifyContent: "flex-end",
  },
  modalCancelAction: {
    backgroundColor: "#e2e8f0",
    color: "#334155",
    border: "none",
    padding: "10px 18px",
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: "700",
    cursor: "pointer",
  },
  modalActionBtn: {
    backgroundColor: "#16a34a",
    color: "#ffffff",
    border: "none",
    padding: "10px 18px",
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: "700",
    cursor: "pointer",
    boxShadow: "0 2px 8px rgba(22, 163, 74, 0.25)",
  },
  contactOptionCard: {
    display: "flex",
    alignItems: "center",
    gap: "14px",
    backgroundColor: "#f8fafc",
    border: "1px solid #e2e8f0",
    padding: "14px 16px",
    borderRadius: "14px",
    cursor: "pointer",
    width: "100%",
    boxSizing: "border-box",
  },
};
