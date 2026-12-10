// Where the game server is: the dev server during development, otherwise this same site.
export const SERVER_URL = import.meta.env.DEV ? "http://localhost:2567" : window.location.origin;
