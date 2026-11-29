import { Orbit } from "lucide-react";

export function LoadingScreen() {
  return (
    <main className="loading-screen">
      <div className="scanner-orbit"><Orbit size={42} /></div>
      <p className="eyebrow">TVA ARCHIVE LINK</p>
      <h1>Calibrating the timeline</h1>
      <div className="loading-track"><span /></div>
    </main>
  );
}
