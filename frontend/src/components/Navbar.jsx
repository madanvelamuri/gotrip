import Sidebar from "./Sidebar";

// Public navigation is presented as the same responsive sidebar used after sign-in.
export default function Navbar({ links = [], actions = [] }) {
  return <Sidebar publicMode publicLinks={links} actions={actions} />;
}
