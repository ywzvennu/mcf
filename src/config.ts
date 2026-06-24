/**
 * Runtime configuration for the MCF client.
 *
 * `VITE_API_BASE_URL` points at the MCS server's HTTP API (default a local dev
 * server). The WebSocket base is derived from it. Override via a `.env` file
 * (see `.env.example`).
 */
const DEFAULT_API_BASE = 'http://127.0.0.1:8080'

export const apiBaseUrl: string = import.meta.env.VITE_API_BASE_URL ?? DEFAULT_API_BASE

/** WebSocket base URL derived from the HTTP API base (http→ws, https→wss). */
export const wsBaseUrl: string = apiBaseUrl.replace(/^http/, 'ws')
