import { ExternalLink, Link2Off, LockKeyhole, Play } from "lucide-react";

import type { ContentItem } from "@/lib/content";

export function WatchSource({
  item,
  url,
  loaded,
  unlocked,
  placement,
}: {
  item: ContentItem;
  url?: string;
  loaded: boolean;
  unlocked: boolean;
  placement: "card" | "drawer";
}) {
  const className = `watch-source ${placement}`;
  if (!loaded) return <span className={`${className} unavailable`}><Link2Off size={14} /> Loading watch link…</span>;
  if (!url) return <span className={`${className} unavailable`}><Link2Off size={14} /> Watch link unavailable</span>;
  if (!unlocked) return <span className={`${className} locked`}><LockKeyhole size={14} /> Watch link unlocks after prerequisites</span>;
  return (
    <a className={`${className} available`} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Watch ${item.title} on an approved provider`}>
      <Play size={14} /> Watch {item.kind === "series" ? "series" : item.kind} <ExternalLink size={13} />
    </a>
  );
}
