export default function OtpCodeInput({ value, onChange, disabled = false, label = "Six-digit email code", autoFocus = false }) {
  const code = String(value || "").replace(/\D/g, "").slice(0, 6);

  return (
    <div className="otp-entry" onClick={(event) => event.currentTarget.querySelector("input")?.focus()}>
      <div className="otp-entry-cells" aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => (
          <span
            className={`otp-entry-cell${code[index] ? " is-filled" : ""}${code.length === index ? " is-current" : ""}`}
            key={index}
          >
            {code[index] || ""}
          </span>
        ))}
      </div>
      <input
        className="otp-entry-native"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        value={code}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
        disabled={disabled}
        autoFocus={autoFocus}
        aria-label={label}
        aria-describedby={`${label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-hint`}
      />
      <span className="otp-entry-sr-hint" id={`${label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-hint`}>
        Enter the six-digit code from your email.
      </span>
    </div>
  );
}
