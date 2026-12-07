export default function AuthScenicPanel({ signup = false }) {
  const image = signup ? "/images/gotrip-hills-suv.jpg" : "/images/gotrip-ghats-hero.jpg";
  const alt = signup
    ? "A modern cab ready for a trip through the green hills"
    : "A cab travelling through a scenic mountain landscape";

  return (
    <aside className="auth-scenic-aside">
      <img src={image} alt={alt} />
      <div className="auth-scenic-copy">
        <span>THE JOURNEY IS YOURS</span>
        <h2>{signup ? "A little more adventure." : "Go a little further."}</h2>
        <p>{signup ? "Create your account and make room for the good roads ahead." : "From a quick city ride to a green escape, your next trip starts here."}</p>
      </div>
      <div className="auth-scenic-badge"><span>✦</span> Thoughtful rides, clearer fares</div>
    </aside>
  );
}
