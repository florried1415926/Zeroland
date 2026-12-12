// The Firebase Admin connection, shared by saved results (Firestore) and teacher sign-in (Firebase Auth).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { App } from "firebase-admin/app";
import { ROOT } from "./content.js";

/** Where the Firebase key can come from: an environment variable holding the JSON, or a file (Render "Secret File"). */
function readServiceAccount(): Record<string, string> | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (raw?.trim()) return JSON.parse(raw);
  const files = [
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    "/etc/secrets/firebase-service-account.json",
    path.join(ROOT, "firebase-service-account.json"),
  ].filter(Boolean) as string[];
  for (const f of files) if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8"));
  return null;
}

let app: Promise<App | null> | null = null;

/** The Firebase Admin app, or null when the server has no Firebase key (local testing). */
export function adminApp(): Promise<App | null> {
  if (!app) {
    app = (async () => {
      if (process.env.ZEROLAND_TEST === "1") return null;
      let account: Record<string, string> | null = null;
      try {
        account = readServiceAccount();
      } catch (e) {
        console.error("The Firebase key could not be read.", e);
      }
      if (!account) return null;
      const { initializeApp, cert } = await import("firebase-admin/app");
      return initializeApp({ credential: cert(account as any) });
    })();
  }
  return app;
}

/**
 * The public Firebase settings the teacher page needs for Google sign-in (not secret: they identify the project).
 * Set FIREBASE_WEB_CONFIG in Render to the `firebaseConfig = { ... }` lines from the Firebase console;
 * the JavaScript form (keys without quotes) is accepted as well as JSON.
 */
export function webConfig(): Record<string, string> | null {
  const raw = process.env.FIREBASE_WEB_CONFIG ?? "";
  if (!raw.trim()) return null;
  const out: Record<string, string> = {};
  for (const m of raw.matchAll(/["']?(\w+)["']?\s*:\s*["']([^"']*)["']/g)) out[m[1]] = m[2];
  return out.apiKey && out.authDomain && out.projectId ? out : null;
}
