import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, BadgeCheck, CarFront, CircleDollarSign, Compass, House, Info, LogIn, Phone, Send, ShieldCheck, UserPlus } from "lucide-react";
import API from "../services/api";
import Navbar from "../components/Navbar";

export default function About() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("General Query");
  const [bookingReference, setBookingReference] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState({ type: "", text: "" });

  async function submitInquiry(event) {
    event.preventDefault();
    setSubmitting(true);
    setNotice({ type: "", text: "" });
    try {
      await API.post("/support/ticket", {
        userId: null,
        contactEmail: email.trim(),
        subject: `[Website inquiry]: ${subject}`,
        message: message.trim(),
        bookingReference: bookingReference.trim(),
      });
      setNotice({ type: "success", text: "Thanks for reaching out. Your inquiry has been sent to the GoTrip support team." });
      setEmail("");
      setSubject("General Query");
      setBookingReference("");
      setMessage("");
    } catch (error) {
      setNotice({ type: "error", text: error.response?.data?.message || "We couldn't send your inquiry. Please try again in a moment." });
    } finally {
      setSubmitting(false);
    }
  }

  function openPricing() {
    navigate("/");
    window.setTimeout(() => document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth" }), 120);
  }

  return (
    <div className="about-page has-sidebar">
      <Navbar links={[
        { label: "Home", path: "/", icon: House },
        { label: "Pricing", icon: CircleDollarSign, onClick: openPricing },
        { label: "About & contact", path: "/about", icon: Info },
      ]} actions={[
        { label: "Contact us", icon: Phone, onClick: () => document.getElementById("about-inquiry")?.scrollIntoView({ behavior: "smooth", block: "center" }) },
        { label: "Sign in", icon: LogIn, onClick: () => navigate("/signin") },
        { label: "Create account", icon: UserPlus, onClick: () => navigate("/signup") },
      ]} />

      <main className="about-main">
        <section className="about-hero">
          <div className="about-hero-copy">
            <span className="about-eyebrow"><Compass size={14} /> OUR MISSION</span>
            <h1>Good journeys begin with feeling cared for.</h1>
            <p>GoTrip brings dependable local rides and outstation travel together, with clear fares, comfortable vehicles, and real support along the way.</p>
            <button type="button" className="about-primary" onClick={() => navigate("/dashboard")}>Plan your next ride <ArrowRight size={16} /></button>
          </div>
          <div className="about-hero-image">
            <img src="/images/gotrip-ghats-hero.jpg" alt="A GoTrip car on a scenic green mountain road" />
            <div className="about-image-caption"><span><CarFront size={18} /></span><div><strong>Travel at your pace</strong><small>City trips and open-road getaways</small></div></div>
          </div>
        </section>

        <section className="about-values" aria-label="Our travel promise">
          <article><span><ShieldCheck size={19} /></span><div><h2>Thoughtful travel</h2><p>Comfort and care from pickup to drop-off.</p></div></article>
          <article><span><CircleDollarSign size={19} /></span><div><h2>Clear fares</h2><p>Review vehicle rates before you book.</p></div></article>
          <article><span><BadgeCheck size={19} /></span><div><h2>Here to help</h2><p>Reach out when you need a hand planning.</p></div></article>
        </section>

        <section className="about-contact-section" id="about-inquiry">
          <div className="about-contact-copy">
            <span className="about-eyebrow">LET'S TALK</span>
            <h2>How can we help with your trip?</h2>
            <p>Send a question, booking request, or partnership inquiry. Our team will review it in the support portal.</p>
            <a href="tel:+918465826241"><Phone size={17} /> Call GoTrip support <span>+91 84658 26241</span></a>
          </div>
          <form className="about-inquiry-card" onSubmit={submitInquiry}>
            <div className="about-form-heading"><span><Send size={18} /></span><div><h3>Send an inquiry</h3><p>We’ll route your message to the right team.</p></div></div>
            <label htmlFor="about-email">Email address</label>
            <input id="about-email" type="email" autoComplete="email" required placeholder="name@example.com" value={email} onChange={(event) => setEmail(event.target.value)} />
            <label htmlFor="about-subject">What can we help with?</label>
            <select id="about-subject" value={subject} onChange={(event) => setSubject(event.target.value)}>
              <option value="General Query">General inquiry</option>
              <option value="Booking Assistance">Booking assistance</option>
              <option value="Corporate Travel">Corporate partnership</option>
              <option value="Billing Question">Billing question</option>
            </select>
            {subject === "Booking Assistance" && <>
              <label htmlFor="about-booking-reference">Booking ID</label>
              <input id="about-booking-reference" type="text" maxLength={50} required placeholder="Example: GT-934123" value={bookingReference} onChange={(event) => setBookingReference(event.target.value)} />
            </>}
            <label htmlFor="about-message">Your message</label>
            <textarea id="about-message" required rows="5" maxLength={2000} placeholder="Tell us a little about what you need…" value={message} onChange={(event) => setMessage(event.target.value)} />
            {notice.text && <p className={`about-form-notice ${notice.type}`} role={notice.type === "error" ? "alert" : "status"}>{notice.text}</p>}
            <button className="about-primary about-submit" type="submit" disabled={submitting} aria-busy={submitting}>
              {submitting ? <><span className="about-button-spinner" /> Sending inquiry…</> : <>Send inquiry <ArrowRight size={16} /></>}
            </button>
            <small className="about-privacy-note">Your details are used only to respond to this inquiry.</small>
          </form>
        </section>
      </main>
    </div>
  );
}
