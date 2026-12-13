// Requests from the teacher page to the server, signed with the teacher's Google sign-in.
import type { TeacherAuth } from "./teacherAuth";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** The sign-in in use; every request sends its token. */
let auth: TeacherAuth | null = null;
/** Called when the server says the sign-in is no longer valid */
let onSignedOut = () => {};

export function setApiAuth(a: TeacherAuth | null, signedOut: () => void) {
  auth = a;
  onSignedOut = signedOut;
}
export const currentAuth = () => auth;

export async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const token = await auth?.token();
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Couldn't reach the Zeroland server. Check your connection and try again.");
  }
  const out = await res.json().catch(() => ({}));
  if (res.status === 401 && out.error === "signed-out") onSignedOut();
  if (!res.ok) throw new ApiError(res.status, out.message ?? "Something went wrong.");
  return out as T;
}
