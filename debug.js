/**
 * Debug script — reads .env manually, bypasses dotenv encoding issues
 * Run: node debug.js
 */
import { readFileSync } from "fs";
import { resolve } from "path";

// ── Step 1: Read .env manually ───────────────────────────────────────────────
const envPath = resolve(".env");
let API_KEY = "";

try {
  const raw = readFileSync(envPath, "utf8")
    .replace(/^\uFEFF/, "")  // strip BOM (Windows UTF-8 issue)
    .replace(/\r/g, "");     // strip Windows carriage returns

  console.log("\n📄 Raw .env contents:");
  console.log(raw);
  console.log("─".repeat(40));

  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("CAL_API_KEY=")) {
      API_KEY = trimmed.substring("CAL_API_KEY=".length).trim();
    }
  }
} catch (err) {
  console.log("❌ Could not read .env:", err.message);
  process.exit(1);
}

// ── Step 2: Show what we got ──────────────────────────────────────────────────
console.log("\n🔍 Debug Info:");
console.log("  API Key found:", !!API_KEY);
console.log("  API Key value:", API_KEY ? API_KEY.slice(0, 20) + "..." : "MISSING");
console.log("  Key length:", API_KEY.length);

// ── Step 3: Format checks ─────────────────────────────────────────────────────
console.log("\n🔑 Key format check:");
if (API_KEY.startsWith("cal_live_") || API_KEY.startsWith("cal_test_")) {
  console.log("  ✅ Key format correct");
} else {
  console.log("  ❌ Key format wrong — got:", JSON.stringify(API_KEY.slice(0, 30)));
}
if (API_KEY.includes(" ")) console.log("  ❌ Key contains spaces!");
if (API_KEY.includes('"') || API_KEY.includes("'")) console.log("  ❌ Key contains quotes!");

// ── Step 4: Test API ──────────────────────────────────────────────────────────
console.log("\n📡 Testing Cal.com API v1...");
try {
  const url = `https://api.cal.com/v1/event-types?apiKey=${API_KEY}`;
  const res = await fetch(url);
  const data = await res.json();
  console.log("  Status:", res.status);
  if (res.status === 200) {
    console.log("  ✅ API key works! Event types found:", data.event_types?.length ?? 0);
  } else {
    console.log("  ❌ Response:", JSON.stringify(data));
  }
} catch (err) {
  console.log("  ❌ Network error:", err.message);
}

console.log("\nDone!\n");
