import type { ApiRequest } from "@/lib/client/gateway";
import type { ContentItem } from "@/lib/content";
import type { SkipReason } from "@/lib/engine/state";

export type NexusApiRequest = ApiRequest;

/** An un-watch waiting for the user to confirm what else it removes. */
export type PendingUnwatch = {
  item: ContentItem;
  episode: number;
  /** Later episodes of the same series that go with it. */
  laterEpisodes: number[];
  /** Other titles whose progress goes with it; their ids are sent as `confirmCleared`. */
  cleared: { item: ContentItem; units: number }[];
  /** The server asked: another device added progress this one had not seen. */
  serverAsked: boolean;
  /** An Undo of a watch that ended a skip: the skip comes back with it. */
  restoreSkip?: SkipReason;
};
