/**
 * Cal.com MCP Server
 * Exposes Cal.com scheduling tools via Model Context Protocol
 * Transport: Streamable HTTP (primary) + SSE (optional) + stdio (testing)
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import express from "express";
import { z } from "zod";
import dotenv from "dotenv";
import {
  listEventTypes,
  getAvailability,
  createBooking,
  cancelBooking,
  rescheduleBooking,
  listBookings,
} from "./calcom-client.js";
import { logger } from "./logger.js";

dotenv.config();

// ── MCP Server Setup ─────────────────────────────────────────────────────────

const server = new McpServer({
  name: "calcom-mcp",
  version: "1.0.0",
});

// ── Tool: list_event_types ────────────────────────────────────────────────────

server.tool(
  "list_event_types",
  "List all Cal.com event types available for booking (e.g. 15-min call, 30-min demo).",
  {},
  async () => {
    logger.info("list_event_types", "Fetching event types");
    try {
      const types = await listEventTypes();
      logger.info("list_event_types", `Returned ${types.length} event types`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(types, null, 2),
          },
        ],
      };
    } catch (err) {
      logger.error("list_event_types", err.message, { status: err.status });
      throw new Error(`Failed to list event types: ${err.message}`);
    }
  }
);

// ── Tool: get_availability ────────────────────────────────────────────────────

server.tool(
  "get_availability",
  "Get available time slots for a Cal.com user and event type within a date range.",
  {
    username: z.string().describe("Cal.com username of the host"),
    eventTypeId: z.number().int().positive().describe("Numeric ID of the event type"),
    dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Start date in YYYY-MM-DD format"),
    dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("End date in YYYY-MM-DD format"),
    timezone: z.string().optional().describe("IANA timezone (default: UTC)"),
  },
  async ({ username, eventTypeId, dateFrom, dateTo, timezone }) => {
    logger.info("get_availability", `Checking availability for ${username}`, { eventTypeId, dateFrom, dateTo });
    try {
      const availability = await getAvailability({ username, eventTypeId, dateFrom, dateTo, timezone });
      logger.info("get_availability", "Availability fetched", { busySlots: availability.busy.length });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(availability, null, 2),
          },
        ],
      };
    } catch (err) {
      logger.error("get_availability", err.message, { status: err.status });
      throw new Error(`Failed to get availability: ${err.message}`);
    }
  }
);

// ── Tool: create_booking ──────────────────────────────────────────────────────

server.tool(
  "create_booking",
  "Create a new booking/appointment on Cal.com.",
  {
    eventTypeId: z.number().int().positive().describe("Numeric ID of the event type to book"),
    start: z.string().describe("Start datetime in ISO 8601 format (e.g. 2024-12-01T10:00:00Z)"),
    end: z.string().describe("End datetime in ISO 8601 format"),
    attendeeName: z.string().min(1).describe("Full name of the attendee"),
    attendeeEmail: z.string().email().describe("Email address of the attendee"),
    attendeeTimezone: z.string().optional().describe("IANA timezone of the attendee (default: UTC)"),
    notes: z.string().optional().describe("Additional notes or agenda for the meeting"),
    metadata: z.record(z.string()).optional().describe("Optional key-value metadata"),
  },
  async ({ eventTypeId, start, end, attendeeName, attendeeEmail, attendeeTimezone, notes, metadata }) => {
    logger.info("create_booking", `Creating booking for ${attendeeEmail}`, { eventTypeId, start });
    try {
      const booking = await createBooking({
        eventTypeId,
        start,
        end,
        attendee: {
          name: attendeeName,
          email: attendeeEmail,
          timeZone: attendeeTimezone || "UTC",
        },
        notes,
        metadata,
      });
      logger.info("create_booking", `Booking created: ${booking.uid}`, { status: booking.status });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(booking, null, 2),
          },
        ],
      };
    } catch (err) {
      logger.error("create_booking", err.message, { status: err.status });
      throw new Error(`Failed to create booking: ${err.message}`);
    }
  }
);

// ── Tool: cancel_booking ──────────────────────────────────────────────────────

server.tool(
  "cancel_booking",
  "Cancel an existing Cal.com booking by its UID or numeric ID.",
  {
    bookingId: z.string().describe("The booking UID or numeric ID to cancel"),
    reason: z.string().optional().describe("Reason for cancellation"),
  },
  async ({ bookingId, reason }) => {
    logger.info("cancel_booking", `Cancelling booking ${bookingId}`);
    try {
      const result = await cancelBooking({ bookingId, reason });
      logger.info("cancel_booking", `Booking ${bookingId} cancelled`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    } catch (err) {
      logger.error("cancel_booking", err.message, { status: err.status });
      throw new Error(`Failed to cancel booking: ${err.message}`);
    }
  }
);

// ── Tool: reschedule_booking ──────────────────────────────────────────────────

server.tool(
  "reschedule_booking",
  "Reschedule an existing Cal.com booking to a new time slot.",
  {
    bookingId: z.string().describe("The booking UID to reschedule"),
    newStart: z.string().describe("New start datetime in ISO 8601 format"),
    newEnd: z.string().describe("New end datetime in ISO 8601 format"),
    reason: z.string().optional().describe("Reason for rescheduling"),
  },
  async ({ bookingId, newStart, newEnd, reason }) => {
    logger.info("reschedule_booking", `Rescheduling booking ${bookingId}`, { newStart, newEnd });
    try {
      const result = await rescheduleBooking({ bookingId, newStart, newEnd, reason });
      logger.info("reschedule_booking", `Booking ${bookingId} rescheduled`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    } catch (err) {
      logger.error("reschedule_booking", err.message, { status: err.status });
      throw new Error(`Failed to reschedule booking: ${err.message}`);
    }
  }
);

// ── Tool: list_bookings ───────────────────────────────────────────────────────

server.tool(
  "list_bookings",
  "List bookings with optional filters for status, pagination.",
  {
    status: z.enum(["upcoming", "cancelled"]).optional().describe("Filter by booking status"),
    limit: z.number().int().min(1).max(100).optional().describe("Number of results (default: 10)"),
    page: z.number().int().min(1).optional().describe("Page number (default: 1)"),
  },
  async ({ status, limit, page }) => {
    logger.info("list_bookings", "Fetching bookings", { status, limit, page });
    try {
      const bookings = await listBookings({ status, limit, page });
      logger.info("list_bookings", `Returned ${bookings.length} bookings`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(bookings, null, 2),
          },
        ],
      };
    } catch (err) {
      logger.error("list_bookings", err.message, { status: err.status });
      throw new Error(`Failed to list bookings: ${err.message}`);
    }
  }
);

// ── Transport Layer ───────────────────────────────────────────────────────────

const transport = process.env.TRANSPORT || "http";

if (transport === "stdio") {
  // Local testing via stdio
  logger.info("server", "Starting in stdio mode");
  const stdioTransport = new StdioServerTransport();
  await server.connect(stdioTransport);

} else {
  // HTTP server (Streamable HTTP + SSE)
  const app = express();
  app.use(express.json());

  // Health check
  app.get("/health", (req, res) => {
    res.json({ status: "ok", server: "calcom-mcp", version: "1.0.0" });
  });

  // MCP manifest / server info
  app.get("/", (req, res) => {
    res.json({
      name: "calcom-mcp",
      version: "1.0.0",
      description: "Cal.com scheduling MCP server",
      tools: [
        "list_event_types",
        "get_availability",
        "create_booking",
        "cancel_booking",
        "reschedule_booking",
        "list_bookings",
      ],
      transport: ["streamable-http", "sse"],
    });
  });

  // ── Streamable HTTP transport (recommended) ───────────────────────────────
  app.post("/mcp", async (req, res) => {
    try {
      const httpTransport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => crypto.randomUUID(),
      });
      res.on("close", () => httpTransport.close());
      await server.connect(httpTransport);
      await httpTransport.handleRequest(req, res, req.body);
    } catch (err) {
      logger.error("http-transport", err.message);
      if (!res.headersSent) {
        res.status(500).json({ error: "Internal server error", message: err.message });
      }
    }
  });

  app.get("/mcp", async (req, res) => {
    try {
      const httpTransport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => crypto.randomUUID(),
      });
      res.on("close", () => httpTransport.close());
      await server.connect(httpTransport);
      await httpTransport.handleRequest(req, res);
    } catch (err) {
      logger.error("http-transport", err.message);
      if (!res.headersSent) {
        res.status(500).json({ error: "Internal server error", message: err.message });
      }
    }
  });

  // ── SSE transport (optional) ──────────────────────────────────────────────
  const sseTransports = new Map();

  app.get("/sse", async (req, res) => {
    logger.info("sse", "New SSE connection");
    const sseTransport = new SSEServerTransport("/sse-messages", res);
    sseTransports.set(sseTransport.sessionId, sseTransport);
    res.on("close", () => {
      sseTransports.delete(sseTransport.sessionId);
      logger.info("sse", `Session ${sseTransport.sessionId} closed`);
    });
    await server.connect(sseTransport);
  });

  app.post("/sse-messages", async (req, res) => {
    const sessionId = req.query.sessionId;
    const sseTransport = sseTransports.get(sessionId);
    if (!sseTransport) {
      return res.status(404).json({ error: "Session not found" });
    }
    await sseTransport.handlePostMessage(req, res, req.body);
  });

  // Global error handler
  app.use((err, req, res, next) => {
    logger.error("express", err.message, { stack: err.stack });
    res.status(500).json({ error: "Internal server error" });
  });

  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    logger.info("server", `Cal.com MCP Server running on port ${PORT}`, {
      endpoints: {
        health: `http://localhost:${PORT}/health`,
        manifest: `http://localhost:${PORT}/`,
        mcp_http: `http://localhost:${PORT}/mcp`,
        mcp_sse: `http://localhost:${PORT}/sse`,
      },
    });
    console.log(`\n🚀 Cal.com MCP Server ready at http://localhost:${PORT}`);
    console.log(`   MCP (Streamable HTTP): POST http://localhost:${PORT}/mcp`);
    console.log(`   MCP (SSE):             GET  http://localhost:${PORT}/sse`);
    console.log(`   Health:                GET  http://localhost:${PORT}/health\n`);
  });
}
