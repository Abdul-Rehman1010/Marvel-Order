/**
 * The session cookie's name, in a module of its own so the server-rendered page can read the cookie
 * without importing `session.ts`, which opens the database. A signed-out visitor's page never
 * touches the database (2.4 step C).
 */
export const SESSION_COOKIE = "nexus_session";
