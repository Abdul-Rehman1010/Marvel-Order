import { BarChart3, CalendarDays, CircleUserRound, CloudOff, Download, ListChecks, LogOut, Orbit, Search } from "lucide-react";

import { CardMenu, type CardMenuItem } from "@/components/nexus/card-menu";
import { useInstallApp } from "@/components/nexus/install-app";

/**
 * The top bar (package 2.6): brand · Lore · Stats (3.4) · Plan (3.3) · search · the account menu
 * (Account, Stats, Catch up, Install app, Log out). Phones have no room for a Stats button beside
 * Plan and Lore, so Stats is also in the account menu.
 */
export function Topbar({
  username,
  hasRecoveryCode,
  offline,
  onOpenLore,
  onOpenPlan,
  onOpenStats,
  onOpenAccount,
  onOpenCatchUp,
  onOpenSearch,
  onLogout,
}: {
  username: string;
  /** False shows the small alert dot on the account button (no recovery code yet). */
  hasRecoveryCode: boolean;
  offline: boolean;
  onOpenLore: () => void;
  onOpenPlan: () => void;
  onOpenStats: () => void;
  onOpenAccount: () => void;
  onOpenCatchUp: () => void;
  onOpenSearch: () => void;
  onLogout: () => void;
}) {
  const install = useInstallApp();
  const accountItems: CardMenuItem[] = [
    { key: "account", label: hasRecoveryCode ? "Account" : "Account · save a recovery code", icon: <CircleUserRound size={15} />, onSelect: onOpenAccount },
    { key: "stats", label: "Stats", icon: <BarChart3 size={15} />, onSelect: onOpenStats },
    { key: "catch-up", label: "Catch up", icon: <ListChecks size={15} />, onSelect: onOpenCatchUp },
    ...(install.available ? [{ key: "install", label: "Install app", icon: <Download size={15} />, onSelect: () => void install.install() }] : []),
    { key: "logout", label: "Log out", icon: <LogOut size={15} />, onSelect: onLogout },
  ];

  return (
    <header className="topbar">
      <div className="brand-lockup compact">
        <div className="brand-mark"><span>D</span></div>
        <div><strong>DOOM FLIX</strong><small>WATCH PROTOCOL</small></div>
      </div>
      {offline && <span className="sync-chip" aria-hidden="true"><CloudOff size={14} /> Offline — changes will sync</span>}
      <span className="sr-only" role="status">{offline ? "Offline. Your changes are kept and will sync when the connection is back." : ""}</span>
      <nav aria-label="Views">
        <button onClick={() => onOpenLore()}><Orbit size={15} /> Lore brief</button>
        <button onClick={() => onOpenStats()}><BarChart3 size={15} /> Stats</button>
        <button onClick={() => onOpenPlan()}><CalendarDays size={15} /> Plan</button>
      </nav>
      <div className="operator-block">
        <button className="icon-button" onClick={() => onOpenSearch()} aria-label="Search the archive (Ctrl K)"><Search size={17} /></button>
        <button className="mobile-lore-action mobile-plan-action" onClick={() => onOpenPlan()} aria-label="Open the plan"><CalendarDays size={17} /><span>Plan</span></button>
        <button className="mobile-lore-action" onClick={() => onOpenLore()} aria-label="Open lore brief"><Orbit size={17} /><span>Lore</span></button>
        <CardMenu
          label={`Account menu: ${username}`}
          items={accountItems}
          className="card-menu account-menu"
          triggerClassName="operator-name"
          trigger={
            <>
              <CircleUserRound size={18} />
              <span><small>OPERATOR</small><strong>{username}</strong></span>
              {!hasRecoveryCode && <i className="operator-alert" aria-hidden="true" />}
            </>
          }
        />
      </div>
      {install.guide}
    </header>
  );
}
