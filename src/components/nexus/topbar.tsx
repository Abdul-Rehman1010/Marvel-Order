import { CircleUserRound, CloudOff, LogOut, Orbit, Search } from "lucide-react";

import { InstallAppButton } from "@/components/nexus/install-app";

export function Topbar({
  username,
  hasRecoveryCode,
  offline,
  onOpenLore,
  onOpenAccount,
  onOpenSearch,
  onLogout,
}: {
  username: string;
  /** False shows the small alert dot on the account button (no recovery code yet). */
  hasRecoveryCode: boolean;
  offline: boolean;
  onOpenLore: () => void;
  onOpenAccount: () => void;
  onOpenSearch: () => void;
  onLogout: () => void;
}) {
  return (
    <header className="topbar">
      <div className="brand-lockup compact">
        <div className="brand-mark"><span>D</span></div>
        <div><strong>DOOM FLIX</strong><small>WATCH PROTOCOL</small></div>
      </div>
      {offline && <span className="sync-chip" aria-hidden="true"><CloudOff size={14} /> Offline — changes will sync</span>}
      <span className="sr-only" role="status">{offline ? "Offline. Your changes are kept and will sync when the connection is back." : ""}</span>
      <nav>
        <button onClick={() => onOpenLore()}><Orbit size={15} /> Lore brief</button>
      </nav>
      <div className="operator-block">
        <button type="button" className="operator-name" onClick={() => onOpenAccount()} aria-label={`Open account: ${username}`} aria-haspopup="dialog">
          <CircleUserRound size={18} />
          <span><small>OPERATOR</small><strong>{username}</strong></span>
          {!hasRecoveryCode && <i className="operator-alert" aria-hidden="true" />}
        </button>
        <InstallAppButton />
        <button className="icon-button" onClick={() => onOpenSearch()} aria-label="Search the archive (Ctrl K)"><Search size={17} /></button>
        <button className="mobile-lore-action" onClick={() => onOpenLore()} aria-label="Open lore brief"><Orbit size={17} /><span>Lore</span></button>
        <button className="icon-button" onClick={onLogout} aria-label="Log out"><LogOut size={17} /></button>
      </div>
    </header>
  );
}
