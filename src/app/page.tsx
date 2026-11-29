import { cookies } from "next/headers";

import MarvelNexus from "@/components/nexus/nexus-app";
import { loadFirstScreen } from "@/lib/first-screen";
import { SESSION_COOKIE } from "@/lib/session-cookie";

/**
 * Server-rendered first screen (NEXT_LEVEL_PLAN.md 2.4 step C): the session cookie is read here, so
 * a signed-in visitor's first paint is their dashboard and a signed-out visitor's is the sign-in
 * screen, with no loading screen in between. Reading the cookie makes the page render per request.
 * After that the client takes over: sign-in, sign-up and sign-out go through the API, with no reload.
 */
export default async function Home() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return <MarvelNexus initial={await loadFirstScreen(token)} />;
}
