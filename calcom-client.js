/**
 * Cal.com API Client
 * Wraps all Cal.com REST API calls with structured error handling
 */
import axios from "axios";
import { readFileSync } from "fs";
import { resolve } from "path";

// Read .env manually (fixes Windows dotenv encoding issue)
const raw = readFileSync(resolve(".env"), "utf8").replace(/^\uFEFF/, "").replace(/\r/g, "");
const env = Object.fromEntries(raw.split("\n").filter(l => l.includes("=")).map(l => [l.split("=")[0].trim(), l.split("=").slice(1).join("=").trim()]));

const BASE_URL = env.CAL_API_BASE || "https://api.cal.com/v1";
const API_KEY = env.CAL_API_KEY;

if (!API_KEY) {
  throw new Error("CAL_API_KEY environment variable is required");
}

// Axios instance with default config
const client = axios.create({
  baseURL: BASE_URL,
  headers: {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${API_KEY}`,
  },
  timeout: 15000,
});

// Request interceptor — also inject apiKey as query param (v1 fallback)
client.interceptors.request.use((config) => {
  config.params = { ...(config.params || {}), apiKey: API_KEY };
  return config;
});

// Response interceptor — normalize errors
client.interceptors.response.use(
  (res) => res.data,
  (err) => {
    const status = err.response?.status;
    const message = err.response?.data?.message || err.message;
    const error = new Error(`Cal.com API Error [${status}]: ${message}`);
    error.status = status;
    error.raw = err.response?.data;
    throw error;
  }
);

// ── Tool Implementations ─────────────────────────────────────────────────────

/**
 * List all event types for the authenticated user
 */
export async function listEventTypes() {
  const data = await client.get("/event-types");
  const types = data.event_types || [];
  return types.map((et) => ({
    id: et.id,
    title: et.title,
    slug: et.slug,
    length: et.length,
    description: et.description || "",
    hidden: et.hidden,
    requiresConfirmation: et.requiresConfirmation,
  }));
}

/**
 * Get availability for a username + event type
 * @param {Object} params
 * @param {string} params.username - Cal.com username
 * @param {number} params.eventTypeId - Event type ID
 * @param {string} params.dateFrom - ISO date string (YYYY-MM-DD)
 * @param {string} params.dateTo - ISO date string (YYYY-MM-DD)
 * @param {string} [params.timezone] - IANA timezone (default: UTC)
 */
export async function getAvailability({ username, eventTypeId, dateFrom, dateTo, timezone = "UTC" }) {
  const data = await client.get("/availability", {
    params: { username, eventTypeId, dateFrom, dateTo, timeZone: timezone },
  });
  return {
    busy: data.busy || [],
    timeZone: data.timeZone,
    workingHours: data.workingHours || [],
    dateOverrides: data.dateOverrides || [],
  };
}

/**
 * Create a new booking
 * @param {Object} params
 * @param {number} params.eventTypeId
 * @param {string} params.start - ISO datetime (e.g. 2024-12-01T10:00:00Z)
 * @param {string} params.end - ISO datetime
 * @param {Object} params.attendee - { name, email, timeZone }
 * @param {Object} [params.metadata] - optional key-value metadata
 * @param {string} [params.notes] - optional booking notes
 */
export async function createBooking({ eventTypeId, start, end, attendee, metadata = {}, notes = "" }) {
  const payload = {
    eventTypeId,
    start,
    end,
    responses: {
      name: attendee.name,
      email: attendee.email,
      notes,
    },
    timeZone: attendee.timeZone || "UTC",
    language: "en",
    metadata,
  };
  const data = await client.post("/bookings", payload);
  return {
    id: data.id,
    uid: data.uid,
    title: data.title,
    description: data.description,
    startTime: data.startTime,
    endTime: data.endTime,
    status: data.status,
    attendees: data.attendees,
    meetingUrl: data.videoCallData?.url || null,
  };
}

/**
 * Cancel an existing booking
 * @param {Object} params
 * @param {string} params.bookingId - Booking UID or numeric ID
 * @param {string} [params.reason] - Cancellation reason
 */
export async function cancelBooking({ bookingId, reason = "" }) {
  await client.delete(`/bookings/${bookingId}`, {
    params: { reason },
  });
  return { success: true, bookingId, message: "Booking cancelled successfully" };
}

/**
 * Reschedule an existing booking
 * @param {Object} params
 * @param {string} params.bookingId - Booking UID
 * @param {string} params.newStart - New ISO start datetime
 * @param {string} params.newEnd - New ISO end datetime
 * @param {string} [params.reason] - Reschedule reason
 */
export async function rescheduleBooking({ bookingId, newStart, newEnd, reason = "" }) {
  const data = await client.patch(`/bookings/${bookingId}`, {
    start: newStart,
    end: newEnd,
    rescheduleReason: reason,
  });
  return {
    id: data.id,
    uid: data.uid,
    startTime: data.startTime,
    endTime: data.endTime,
    status: data.status,
    message: "Booking rescheduled successfully",
  };
}

/**
 * List bookings with optional filters
 * @param {Object} [filters]
 * @param {string} [filters.status] - "upcoming" | "past" | "cancelled"
 * @param {number} [filters.limit] - max results (default 10)
 * @param {number} [filters.page] - page number
 */
export async function listBookings({ status, limit = 10, page = 1 } = {}) {
  const params = { limit, page };
  if (status) params.status = status;
  const data = await client.get("/bookings", { params });
  const bookings = data.bookings || [];
  return bookings.map((b) => ({
    id: b.id,
    uid: b.uid,
    title: b.title,
    startTime: b.startTime,
    endTime: b.endTime,
    status: b.status,
    attendees: b.attendees?.map((a) => ({ name: a.name, email: a.email })),
    meetingUrl: b.videoCallData?.url || null,
  }));
}
