/**
 * Cal.com Voice Agent Integration
 * ─────────────────────────────────────────────────────────────────────────────
 * Connects a voice AI agent (e.g. Vapi, Retell, ElevenLabs, Twilio)
 * to the Cal.com MCP server so callers can:
 *   - Book appointments by voice
 *   - Check availability
 *   - Cancel or reschedule bookings
 *
 * Usage:
 *   node voice-agent.js
 *
 * Requires: Cal.com MCP server running at http://localhost:3000
 */

import express from "express";
import dotenv from "dotenv";
import {
  listEventTypes,
  getAvailability,
  createBooking,
  cancelBooking,
  rescheduleBooking,
  listBookings,
} from "./calcom-client.js";

dotenv.config();

const app = express();
app.use(express.json());

// ── Helpers ──────────────────────────────────────────────────────────────────

function speak(text) {
  // Returns SSML-friendly text for voice agents
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function formatTime(isoString) {
  return new Date(isoString).toLocaleString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

// ── Voice Webhook Handlers ────────────────────────────────────────────────────

/**
 * POST /voice/intent
 * Central intent router — voice agent sends recognized intent + slots here.
 *
 * Body:
 * {
 *   intent: "book" | "check_availability" | "cancel" | "reschedule" | "list",
 *   slots: { ... intent-specific data ... },
 *   callId: "optional-call-identifier"
 * }
 */
app.post("/voice/intent", async (req, res) => {
  const { intent, slots = {}, callId } = req.body;
  console.log(`[voice] callId=${callId} intent=${intent}`, slots);

  try {
    switch (intent) {
      case "list_event_types": {
        const types = await listEventTypes();
        if (types.length === 0) {
          return res.json({ speech: speak("I couldn't find any meeting types. Please contact support.") });
        }
        const names = types.map((t) => `${t.title}, which is ${t.length} minutes`).join("; ");
        return res.json({
          speech: speak(`Here are the available meeting types: ${names}. Which would you like to book?`),
          data: types,
        });
      }

      case "check_availability": {
        const { username, eventTypeId, dateFrom, dateTo, timezone } = slots;
        if (!username || !eventTypeId || !dateFrom || !dateTo) {
          return res.json({
            speech: speak("I need a few more details. Who are you trying to meet with, and what dates work for you?"),
            missingSlots: ["username", "eventTypeId", "dateFrom", "dateTo"].filter(
              (k) => !slots[k]
            ),
          });
        }
        const avail = await getAvailability({ username, eventTypeId, dateFrom, dateTo, timezone });
        const busyCount = avail.busy.length;
        return res.json({
          speech: speak(
            busyCount === 0
              ? `Great news! There are no conflicts between ${dateFrom} and ${dateTo}. Would you like to book a slot?`
              : `I found ${busyCount} busy period${busyCount > 1 ? "s" : ""} between ${dateFrom} and ${dateTo}. I can help you find a free slot.`
          ),
          data: avail,
        });
      }

      case "book": {
        const { eventTypeId, start, end, attendeeName, attendeeEmail, attendeeTimezone, notes } = slots;
        const missing = ["eventTypeId", "start", "end", "attendeeName", "attendeeEmail"].filter(
          (k) => !slots[k]
        );
        if (missing.length > 0) {
          return res.json({
            speech: speak(`I still need: ${missing.join(", ")}. Could you provide those?`),
            missingSlots: missing,
          });
        }
        const booking = await createBooking({
          eventTypeId,
          start,
          end,
          attendee: { name: attendeeName, email: attendeeEmail, timeZone: attendeeTimezone || "UTC" },
          notes,
        });
        return res.json({
          speech: speak(
            `Your booking is confirmed! ${booking.title} is scheduled for ${formatTime(booking.startTime)}. ` +
              (booking.meetingUrl ? `Your meeting link will be sent to ${attendeeEmail}.` : `A confirmation will be sent to ${attendeeEmail}.`)
          ),
          data: booking,
        });
      }

      case "cancel": {
        const { bookingId, reason } = slots;
        if (!bookingId) {
          return res.json({
            speech: speak("What is the booking ID or confirmation number you'd like to cancel?"),
            missingSlots: ["bookingId"],
          });
        }
        await cancelBooking({ bookingId, reason });
        return res.json({
          speech: speak(`Your booking ${bookingId} has been successfully cancelled. Is there anything else I can help you with?`),
          data: { success: true, bookingId },
        });
      }

      case "reschedule": {
        const { bookingId, newStart, newEnd, reason } = slots;
        const missing = ["bookingId", "newStart", "newEnd"].filter((k) => !slots[k]);
        if (missing.length > 0) {
          return res.json({
            speech: speak(`To reschedule, I need: ${missing.join(", ")}. What would you like to change it to?`),
            missingSlots: missing,
          });
        }
        const result = await rescheduleBooking({ bookingId, newStart, newEnd, reason });
        return res.json({
          speech: speak(`Done! Your booking has been rescheduled to ${formatTime(result.startTime)}.`),
          data: result,
        });
      }

      case "list_bookings": {
        const { status = "upcoming", limit = 3 } = slots;
        const bookings = await listBookings({ status, limit });
        if (bookings.length === 0) {
          return res.json({
            speech: speak(`You have no ${status} bookings.`),
            data: [],
          });
        }
        const summary = bookings
          .map((b) => `${b.title} on ${formatTime(b.startTime)}`)
          .join("; ");
        return res.json({
          speech: speak(`You have ${bookings.length} ${status} booking${bookings.length > 1 ? "s" : ""}: ${summary}.`),
          data: bookings,
        });
      }

      default:
        return res.json({
          speech: speak(
            "I can help you book, reschedule, or cancel appointments, or check availability. What would you like to do?"
          ),
        });
    }
  } catch (err) {
    console.error(`[voice] Error handling intent ${intent}:`, err.message);
    return res.status(500).json({
      speech: speak("I'm sorry, something went wrong while accessing the calendar. Please try again in a moment."),
      error: err.message,
    });
  }
});

/**
 * GET /voice/health
 * Health check for voice platform webhooks
 */
app.get("/voice/health", (req, res) => {
  res.json({ status: "ok", service: "calcom-voice-agent" });
});

/**
 * POST /voice/vapi
 * Vapi.ai specific webhook handler
 * Vapi sends: { message: { type, toolCalls, ... } }
 */
app.post("/voice/vapi", async (req, res) => {
  const { message } = req.body;
  if (message?.type === "tool-calls") {
    const results = [];
    for (const toolCall of message.toolCalls || []) {
      const { name, parameters } = toolCall.function || {};
      // Proxy to our intent handler
      try {
        const fakeReq = { body: { intent: name, slots: parameters } };
        let response;
        await new Promise((resolve) => {
          const fakeRes = {
            json: (data) => { response = data; resolve(); },
            status: () => fakeRes,
          };
          app._router.handle(
            { ...fakeReq, method: "POST", url: "/voice/intent" },
            fakeRes,
            () => resolve()
          );
        });
        results.push({ toolCallId: toolCall.id, result: JSON.stringify(response?.data || {}) });
      } catch (err) {
        results.push({ toolCallId: toolCall.id, result: `Error: ${err.message}` });
      }
    }
    return res.json({ results });
  }
  res.json({ status: "ok" });
});

const PORT = process.env.VOICE_PORT || 3001;
app.listen(PORT, () => {
  console.log(`\n🎙️  Cal.com Voice Agent running on port ${PORT}`);
  console.log(`   Intent webhook: POST http://localhost:${PORT}/voice/intent`);
  console.log(`   Vapi webhook:   POST http://localhost:${PORT}/voice/vapi`);
  console.log(`   Health:         GET  http://localhost:${PORT}/voice/health\n`);
});
