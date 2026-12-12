// Teacher sign-in for the teacher page: Google sign-in through Firebase Authentication.
// On a local test server (ZEROLAND_TEST=1) a "test sign-in" with any email stands in for Google.
import type { Auth, User } from "firebase/auth";

export interface TeacherUser {
  name: string;
  email: string;
  photo?: string;
}

export interface TeacherAuth {
  mode: "google" | "test" | "none";
  /** Called now and whenever the sign-in changes (null = signed out) */
  watch(cb: (user: TeacherUser | null) => void): () => void;
  signIn(testEmail?: string): Promise<void>;
  signOut(): Promise<void>;
  /** For the Authorization header; null when signed out */
  token(): Promise<string | null>;
}

const TEST_KEY = "zeroland-test-teacher";

export async function loadTeacherAuth(): Promise<TeacherAuth> {
  const res = await fetch("/api/config");
  const config = (await res.json()) as { firebase: Record<string, string> | null; testSignIn: boolean };

  if (config.testSignIn) {
    const listeners = new Set<(u: TeacherUser | null) => void>();
    const current = (): TeacherUser | null => {
      const email = sessionStorage.getItem(TEST_KEY);
      return email ? { name: email.split("@")[0], email } : null;
    };
    const tell = () => listeners.forEach((l) => l(current()));
    return {
      mode: "test",
      watch(cb) {
        listeners.add(cb);
        cb(current());
        return () => listeners.delete(cb);
      },
      async signIn(email) {
        if (email) sessionStorage.setItem(TEST_KEY, email.trim().toLowerCase());
        tell();
      },
      async signOut() {
        sessionStorage.removeItem(TEST_KEY);
        tell();
      },
      async token() {
        const u = current();
        return u ? `test:${u.email}` : null;
      },
    };
  }

  if (!config.firebase) {
    return {
      mode: "none",
      watch(cb) {
        cb(null);
        return () => {};
      },
      async signIn() {},
      async signOut() {},
      async token() {
        return null;
      },
    };
  }

  const { initializeApp } = await import("firebase/app");
  const { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } = await import("firebase/auth");
  const auth: Auth = getAuth(initializeApp(config.firebase));
  const toUser = (u: User | null): TeacherUser | null =>
    u ? { name: u.displayName ?? u.email ?? "Teacher", email: u.email ?? "", photo: u.photoURL ?? undefined } : null;
  return {
    mode: "google",
    watch: (cb) => onAuthStateChanged(auth, (u) => cb(toUser(u))),
    async signIn() {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      await signInWithPopup(auth, provider);
    },
    signOut: () => signOut(auth),
    token: async () => (auth.currentUser ? auth.currentUser.getIdToken() : null),
  };
}
