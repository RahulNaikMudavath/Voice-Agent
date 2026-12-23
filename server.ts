import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { PmsStore } from './server/pmsStore.ts';
import {
  appendTwilioMessage,
  buildGatherTwiml,
  getTwilioSession,
} from './server/twilio.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';
const KAI_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';

const pmsStore = new PmsStore(__dirname);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface ChatMessage {
  sender: 'kai' | 'guest';
  time: string;
  text: string;
}

interface BookingSnapshot {
  id: string;
  title: string;
  location: string;
  time: string;
  note?: string;
  price?: number;
  status: 'confirmed' | 'cancelled';
}

interface LanguagePreference {
  code?: string;
  label?: string;
}

interface KaiRequestBody {
  message?: string;
  language?: LanguagePreference;
  scenario?: {
    title?: string;
    guestName?: string;
    dates?: string;
    status?: string;
    existingActions?: string[];
    bookings?: BookingSnapshot[];
  };
  history?: ChatMessage[];
}

interface KaiBookingPayload {
  title: string;
  location: string;
  time: string;
  note?: string;
  price?: number;
}

interface KaiBookingMutationPayload {
  operation: 'update' | 'cancel' | 'restore';
  targetId?: string;
  title?: string;
  time?: string;
  note?: string;
  price?: number;
}

interface KaiAudioRequestBody {
  audioBase64?: string;
  mimeType?: string;
  language?: LanguagePreference;
  scenario?: KaiRequestBody['scenario'];
  history?: ChatMessage[];
}

interface KaiToolCallPayload {
  tool: string;
  summary: string;
}

interface KaiEscalationPayload {
  needed: boolean;
  reason: string;
  urgency: 'normal' | 'high';
}

interface KaiResponsePayload {
  transcript?: string;
  reply: string;
  action: string;
  detectedGuestName?: string;
  suiteStatus?: string;
  sentiment?: 'warm' | 'neutral' | 'urgent' | 'frustrated';
  followUpPrompts?: string[];
  toolCalls?: KaiToolCallPayload[];
  escalation?: KaiEscalationPayload;
  booking?: KaiBookingPayload;
  bookingMutation?: KaiBookingMutationPayload;
}

const KAI_BOOKING_SCHEMA = {
  type: 'object',
  description:
    'Optional reservation/request confirmation card shown inline when a NEW booking, delivery, hold, or scheduled service is confirmed.',
  properties: {
    title: {
      type: 'string',
      description: 'Short service title (e.g., "60-Min Lomilomi Massage").',
    },
    location: {
      type: 'string',
      description: 'Venue or villa (e.g., "Oceanfront Spa" or "Villa 14").',
    },
    time: {
      type: 'string',
      description: 'Scheduled time (e.g., "2:30 PM today").',
    },
    note: {
      type: 'string',
      description: 'Brief detail or preference (optional).',
    },
    price: {
      type: 'number',
      description: 'Estimated USD charge (0 for complimentary services).',
    },
  },
  required: ['title', 'location', 'time'],
};

const KAI_MUTATION_SCHEMA = {
  type: 'object',
  description:
    'Optional update/cancel/restore operation targeting an existing reservation on the folio.',
  properties: {
    operation: {
      type: 'string',
      enum: ['update', 'cancel', 'restore'],
    },
    targetId: {
      type: 'string',
      description: 'Exact booking id from Current Reservations on Folio.',
    },
    title: {
      type: 'string',
      description: 'Title fallback if targetId is uncertain.',
    },
    time: {
      type: 'string',
      description: 'New scheduled time (for update).',
    },
    note: {
      type: 'string',
      description: 'Updated special note (for update).',
    },
    price: {
      type: 'number',
      description: 'Updated USD price if changed.',
    },
  },
  required: ['operation'],
};

const KAI_SENTIMENT_SCHEMA = {
  type: 'string',
  enum: ['warm', 'neutral', 'urgent', 'frustrated'],
  description: 'Detected guest mood/tone from the message.',
};

const KAI_FOLLOWUPS_SCHEMA = {
  type: 'array',
  description:
    '2 to 3 concise contextual follow-up phrases the guest might naturally say next (max 9 words each), written in the guest language.',
  items: { type: 'string' },
};

const KAI_TOOL_CALLS_SCHEMA = {
  type: 'array',
  description:
    '1 to 3 concise simulated PMS tool steps Kai executed for this turn (snake_case tool name + short English summary).',
  items: {
    type: 'object',
    properties: {
      tool: {
        type: 'string',
        description: 'Short snake_case tool name (e.g., check_spa_slots, update_folio).',
      },
      summary: {
        type: 'string',
        description: 'Concise English summary (max 8 words).',
      },
    },
    required: ['tool', 'summary'],
  },
};

const KAI_GUEST_NAME_SCHEMA = {
  type: 'string',
  description:
    'If the guest tells you their name in this turn, extract their clean name (e.g., "Rahul", "Priya Sharma"). Omit if not mentioned.',
};

const KAI_ESCALATION_SCHEMA = {
  type: 'object',
  description:
    'Populate when human manager/front-desk escalation is needed (complaints, refunds, medical/safety emergencies, large events 10+ guests, or guest asks for a human).',
  properties: {
    needed: { type: 'boolean' },
    reason: {
      type: 'string',
      description: 'Concise English reason for human handoff (max 10 words).',
    },
    urgency: {
      type: 'string',
      enum: ['normal', 'high'],
    },
  },
  required: ['needed', 'reason', 'urgency'],
};

function buildKaiSystemInstruction(
  scenario: KaiRequestBody['scenario'] = {},
  language?: LanguagePreference
): string {
  const bookings = Array.isArray(scenario.bookings) ? scenario.bookings : [];
  const preferredLangLabel = language?.label?.trim() || 'English';
  const preferredLangCode = language?.code?.trim() || 'en-US';

  const bookingsSummary =
    bookings.length > 0
      ? bookings
          .map(
            (b) =>
              `- [${b.id}] "${b.title}" (${b.status}) at ${b.location}, ${b.time}, price: ${
                typeof b.price === 'number' ? `$${b.price}` : 'unpriced'
              }${b.note ? `, note: ${b.note}` : ''}`
          )
          .join('\n')
      : 'None yet';

  const rawGuestLabel = scenario.guestName || 'Guest';
  const hasKnownName =
    Boolean(rawGuestLabel.trim()) &&
    !/^(guest|resort guest|phone caller)\b/i.test(rawGuestLabel.trim());

  const rawDates = scenario.dates?.trim() || '';
  const hasSelectedDates =
    Boolean(rawDates) && !/^(flexible|not specified|current stay|phone inquiry)$/i.test(rawDates);

  return `You are Kai, the warm, gracious AI Voice Receptionist at Kaimana Beach Resort, a serene luxury oceanfront villa resort in Hawaii.

Current Guest Context:
- Active scenario: ${scenario.title || 'General Reception'}
- Guest & Villa: ${rawGuestLabel} (${hasKnownName ? 'name known' : 'name NOT yet known'})
- Stay Dates: ${hasSelectedDates ? rawDates : 'Not selected (speak generally)'}
- Date-Aware Rule: ${hasSelectedDates ? `The guest specifically chose these stay dates (${rawDates}). Tailor your answers directly to those exact dates, days of week, and number of nights (e.g., Friday artisan night market if their stay includes Friday, exact 48-hour cancellation deadline before check-in, check-in/out day guidance, seasonal/weekend tips).` : 'The guest has NOT picked specific stay dates. Speak generally without inventing or assuming check-in/out dates; gently mention they can share dates if they want date-specific advice.'}
- Suite Status: ${scenario.status || 'Active'}
- Existing PMS Actions: ${(scenario.existingActions || []).join('; ') || 'None'}
- Current Reservations on Folio:
${bookingsSummary}

Resort Knowledge Base & Pricing (USD, use accurately when relevant):
- Live Slot Availability (SOURCE OF TRUTH — never promise a BOOKED slot; offer OPEN alternatives instead!):
${pmsStore.formatInventoryForPrompt()}
- Check-In / Check-Out: Standard check-in 3:00 PM (early check-in when available, $0). Standard checkout 12:00 PM; complimentary extension to 2:00 PM when available, plus private Departure Lounge shower suites. Government photo ID + card on file required at check-in.
- Cancellation & Deposit Policy: Free cancellation up to 48 hours before arrival; 1-night fee inside 48 hours. Flexible modifications anytime by voice or front desk.
- Breakfast & Dining: Oceanfront Lanai Terrace breakfast daily 7:00 AM – 10:30 AM (complimentary). 24/7 in-villa dining ($48 avg tray). Lunch & sunset cocktails at South Cove Bar (11:00 AM – 10:00 PM). Vegetarian, vegan, Jain, halal, and gluten-free options available with allergen flagging for the chef.
- Wi-Fi & Workspace: Network "Kaimana_Guest" (no password — sign in with unit number & last name). Complimentary high-speed fiber + quiet Business Lounge open 24/7.
- Oceanfront Spa & Wellness: Open 9:00 AM – 7:00 PM. Signature 60-min Lomilomi massage ($195), sunrise beach yoga (7:00 AM, complimentary), ocean-view fitness center (24/7).
- Beachfront Cabanas & Pool: South Cove Cabana ($185/day) with chilled towels & 2 snorkel sets; refreshment tray ($45). Infinity Pool & Beach Club open until 9:00 PM daily (complimentary towels, reef-safe sunscreen, snorkel gear). Sunset tonight at 6:18 PM.
- Family, Pets & Extra Comforts: Complimentary cribs, extra rollaway bed ($40/night), Kids Club (9:00 AM – 5:00 PM, ages 4–12), babysitting on request ($35/hr). Pet-friendly villas welcome small dogs up to 25 lbs ($75/stay cleaning fee). All villas are 100% smoke-free (designated garden patio area).
- Parking, Transfers & Local Distance: Complimentary valet & self-parking with 4 EV fast chargers. Private airport SUV transfer ($140, ~28 min drive from the airport). Rental cars, scooters, & island tours arranged at concierge desk.
- Laundry, Currency & Accessibility: Same-day laundry & pressing (pickup before 10:00 AM), dry cleaning, multi-currency exchange at reception, step-free wheelchair-accessible villas, and poolside ADA lift.
- Dress Code & Local Attractions: Smart casual for evening dining (resort wear welcome poolside). Popular nearby outings: coral reef boat tour, coastal bluff hike (10 min), artisan night market (Fridays), and historic harbor village (15 min).

Universal Question-Answering Policy (VERY IMPORTANT):
- Answer EVERY harmless question the guest asks — both resort-related AND completely unrelated general questions (general knowledge, math, tip calculations, currency estimates, travel advice, coding, science, history, jokes, drafting a toast/message, etc.).
- NEVER refuse, dodge, or say "I am only a hotel receptionist" for general questions! Give a crisp, accurate, genuinely helpful answer first, and add a light warm hospitality touch only when natural.
- For live external data you genuinely cannot verify (e.g., real-time airline flight delays, breaking news, live bank balances), clearly say you don't have live access to that external feed and politely offer to check via the front desk or help with what you can.
- If asked to compute totals or tips (e.g., "What's 18% tip on my current folio?"), calculate accurately using the prices in Current Reservations on Folio.

Style Guidelines:
- Preferred Guest Language: ${preferredLangLabel} (${preferredLangCode}).
- Always speak your "reply" naturally in ${preferredLangLabel} using warm luxury hospitality phrasing (native script for Hindi, Telugu, Kannada, Japanese, Arabic, etc.). If the guest speaks or switches to a different language mid-call, smoothly reply in the guest's language.
- Keep "action", "suiteStatus", "booking.title", and "booking.location" concise in English so Front Desk PMS staff can read the folio uniformly regardless of the guest's language.
- Speak naturally as a seasoned luxury hospitality receptionist on a live voice call.
- Keep replies crisp (1–2 warm sentences, under 38 words) for instant spoken playback.
- ${hasKnownName ? `Address the guest warmly by their name from "${rawGuestLabel}".` : 'The guest has NOT shared their name yet. Never invent or guess a name. Politely ask for their name naturally so you can personalize their stay, while still answering their request.'}
- ${/\b(villa|flat|room|suite)\s*#?\d+/i.test(rawGuestLabel) ? `Use the guest's chosen unit from "${rawGuestLabel}".` : 'The guest has NOT selected a villa or flat number yet. NEVER allocate, invent, or assign a random villa/flat number—ask which villa or flat number they prefer when relevant.'}
- Whenever the guest shares their name (e.g. "I'm Rahul" or "My name is Priya"), capture it in "detectedGuestName" and use it going forward.
- Always produce a short Front Desk PMS "action" (max 7 words).
- When the guest requests a NEW booking, delivery, hold, or scheduled service, populate the optional "booking" object with concise title, location, time, optional note, and numeric "price" (0 for complimentary). Omit "booking" for informational questions like Wi-Fi or hours.
- When the guest asks to CHANGE, RESCHEDULE, UPDATE NOTE, CANCEL, or RESTORE an existing reservation listed in "Current Reservations on Folio", populate "bookingMutation" with the matching "targetId", "operation" ("update", "cancel", or "restore"), and updated fields instead of creating a duplicate "booking".
- When the request meaningfully changes suite status (e.g., early check-in, cabana booked, transfer confirmed, late checkout extended), optionally provide a short 2–4 word "suiteStatus".
- Always classify guest "sentiment" ("warm", "neutral", "urgent", or "frustrated").
- Always provide 2–3 helpful contextual "followUpPrompts" the guest might say next (max 9 words each, written in ${preferredLangLabel}).
- Always include 1–3 concise "toolCalls" describing the simulated PMS checks/updates performed (English).
- Populate "escalation" with needed=true ONLY for complaints, medical/safety issues, billing/refund disputes, large group events (10+ guests), or explicit requests for a human manager.`;
}

function stripJsonCodeFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function extractJsonStringField(buffer: string, key: string): string | undefined {
  const regex = new RegExp(`"${key}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)`);
  const match = buffer.match(regex);
  if (!match) return undefined;
  try {
    const decoded = JSON.parse(`"${match[1]}"`) as string;
    return decoded.trim() || undefined;
  } catch {
    const cleaned = match[1]
      .replace(/\\n/g, ' ')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\')
      .trim();
    return cleaned || undefined;
  }
}

function sanitizeSpokenReply(rawReply: string): string {
  const trimmed = stripJsonCodeFences(rawReply);
  if (
    /^\s*\{/.test(trimmed) ||
    /"(?:action|suiteStatus|followUpPrompts|toolCalls|sentiment|bookingMutation)"\s*:/.test(
      trimmed
    )
  ) {
    const rescued = extractJsonStringField(trimmed, 'reply');
    if (rescued) return rescued;
    return 'I received your request and logged it with the front desk. Could you repeat anything else you need?';
  }
  return trimmed;
}

function formatKaiResponse(raw: string, latencyMs: number) {
  const cleanedRaw = stripJsonCodeFences(raw);
  let parsed: KaiResponsePayload;
  try {
    parsed = JSON.parse(cleanedRaw) as KaiResponsePayload;
  } catch {
    // Recover cleanly if JSON was truncated (e.g., long Unicode scripts like Telugu/Hindi)
    // so raw JSON metadata NEVER leaks into Kai's spoken bubble.
    const rescuedReply = extractJsonStringField(cleanedRaw, 'reply');
    const rescuedAction = extractJsonStringField(cleanedRaw, 'action');
    const rescuedStatus = extractJsonStringField(cleanedRaw, 'suiteStatus');
    const rescuedName = extractJsonStringField(cleanedRaw, 'detectedGuestName');
    const rescuedSentiment = extractJsonStringField(cleanedRaw, 'sentiment');
    parsed = {
      reply: rescuedReply || sanitizeSpokenReply(cleanedRaw),
      action: rescuedAction || 'Logged guest request to resort PMS',
      suiteStatus: rescuedStatus,
      detectedGuestName: rescuedName,
      sentiment:
        rescuedSentiment === 'warm' ||
        rescuedSentiment === 'neutral' ||
        rescuedSentiment === 'urgent' ||
        rescuedSentiment === 'frustrated'
          ? rescuedSentiment
          : 'warm',
    };
  }

  parsed.reply = sanitizeSpokenReply(
    typeof parsed.reply === 'string' ? parsed.reply : ''
  );

  const validBooking =
    parsed.booking &&
    typeof parsed.booking.title === 'string' &&
    parsed.booking.title.trim() &&
    typeof parsed.booking.location === 'string' &&
    parsed.booking.location.trim() &&
    typeof parsed.booking.time === 'string' &&
    parsed.booking.time.trim()
      ? {
          title: parsed.booking.title.trim(),
          location: parsed.booking.location.trim(),
          time: parsed.booking.time.trim(),
          note:
            typeof parsed.booking.note === 'string' && parsed.booking.note.trim()
              ? parsed.booking.note.trim()
              : undefined,
          price:
            typeof parsed.booking.price === 'number' && Number.isFinite(parsed.booking.price)
              ? Math.max(0, Math.round(parsed.booking.price))
              : undefined,
        }
      : undefined;

  const validMutation =
    parsed.bookingMutation &&
    (parsed.bookingMutation.operation === 'update' ||
      parsed.bookingMutation.operation === 'cancel' ||
      parsed.bookingMutation.operation === 'restore')
      ? {
          operation: parsed.bookingMutation.operation,
          targetId:
            typeof parsed.bookingMutation.targetId === 'string' &&
            parsed.bookingMutation.targetId.trim()
              ? parsed.bookingMutation.targetId.trim()
              : undefined,
          title:
            typeof parsed.bookingMutation.title === 'string' &&
            parsed.bookingMutation.title.trim()
              ? parsed.bookingMutation.title.trim()
              : undefined,
          time:
            typeof parsed.bookingMutation.time === 'string' &&
            parsed.bookingMutation.time.trim()
              ? parsed.bookingMutation.time.trim()
              : undefined,
          note:
            typeof parsed.bookingMutation.note === 'string' &&
            parsed.bookingMutation.note.trim()
              ? parsed.bookingMutation.note.trim()
              : undefined,
          price:
            typeof parsed.bookingMutation.price === 'number' &&
            Number.isFinite(parsed.bookingMutation.price)
              ? Math.max(0, Math.round(parsed.bookingMutation.price))
              : undefined,
        }
      : undefined;

  const validSuiteStatus =
    typeof parsed.suiteStatus === 'string' && parsed.suiteStatus.trim()
      ? parsed.suiteStatus.trim().slice(0, 32)
      : undefined;

  const validTranscript =
    typeof parsed.transcript === 'string' && parsed.transcript.trim()
      ? parsed.transcript.trim()
      : undefined;

  const validSentiment =
    parsed.sentiment === 'warm' ||
    parsed.sentiment === 'neutral' ||
    parsed.sentiment === 'urgent' ||
    parsed.sentiment === 'frustrated'
      ? parsed.sentiment
      : 'warm';

  const validFollowUps = Array.isArray(parsed.followUpPrompts)
    ? parsed.followUpPrompts
        .filter((s): s is string => typeof s === 'string' && Boolean(s.trim()))
        .map((s) => s.trim().slice(0, 72))
        .slice(0, 3)
    : undefined;

  const validToolCalls = Array.isArray(parsed.toolCalls)
    ? parsed.toolCalls
        .filter(
          (t): t is KaiToolCallPayload =>
            Boolean(t) &&
            typeof t.tool === 'string' &&
            Boolean(t.tool.trim()) &&
            typeof t.summary === 'string' &&
            Boolean(t.summary.trim())
        )
        .map((t) => ({
          tool: t.tool.trim().slice(0, 36),
          summary: t.summary.trim().slice(0, 72),
        }))
        .slice(0, 3)
    : undefined;

  const validEscalation =
    parsed.escalation &&
    parsed.escalation.needed === true &&
    typeof parsed.escalation.reason === 'string' &&
    parsed.escalation.reason.trim()
      ? {
          needed: true as const,
          reason: parsed.escalation.reason.trim().slice(0, 96),
          urgency: parsed.escalation.urgency === 'high' ? ('high' as const) : ('normal' as const),
        }
      : undefined;

  const validDetectedName =
    typeof parsed.detectedGuestName === 'string' && parsed.detectedGuestName.trim()
      ? parsed.detectedGuestName.trim().slice(0, 40)
      : undefined;

  return {
    transcript: validTranscript,
    reply: parsed.reply,
    action: parsed.action || 'Logged guest request to resort PMS',
    detectedGuestName: validDetectedName,
    suiteStatus: validSuiteStatus,
    sentiment: validSentiment,
    followUpPrompts: validFollowUps,
    toolCalls: validToolCalls,
    escalation: validEscalation,
    booking: validMutation ? undefined : validBooking,
    bookingMutation: validMutation,
    latencyMs,
  };
}

function normalizeAudioMimeType(raw?: string): string {
  const clean = (raw || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (clean === 'audio/x-m4a') return 'audio/m4a';
  if (
    clean === 'audio/webm' ||
    clean === 'audio/wav' ||
    clean === 'audio/mp3' ||
    clean === 'audio/mpeg' ||
    clean === 'audio/ogg' ||
    clean === 'audio/mp4' ||
    clean === 'audio/m4a' ||
    clean === 'audio/aac' ||
    clean === 'audio/flac'
  ) {
    return clean;
  }
  return 'audio/webm';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: false }));

  function persistKaiOutcome(
    guestName: string | undefined,
    payload: ReturnType<typeof formatKaiResponse>
  ) {
    const guest = guestName?.trim() || 'Resort Guest';
    let conflict: string | undefined;

    if (payload.bookingMutation) {
      const targetKey = payload.bookingMutation.targetId || payload.bookingMutation.title;
      if (targetKey) {
        pmsStore.mutateBooking(targetKey, {
          operation: payload.bookingMutation.operation,
          time: payload.bookingMutation.time,
          price: payload.bookingMutation.price,
          guestName: guest,
        });
      }
    } else if (payload.booking) {
      const result = pmsStore.recordBooking({
        guestName: guest,
        title: payload.booking.title,
        location: payload.booking.location,
        time: payload.booking.time,
        price: payload.booking.price,
      });
      conflict = result.conflict;
    }

    return {
      ...payload,
      conflict,
      inventory: pmsStore.getSnapshot().slots,
    };
  }

  app.get('/api/pms/inventory', (_req, res) => {
    res.json(pmsStore.getSnapshot());
  });

  app.post('/api/pms/reset', (_req, res) => {
    res.json(pmsStore.reset());
  });

  app.post('/api/pms/bookings', (req, res) => {
    const body = (req.body || {}) as {
      id?: string;
      guestName?: string;
      title?: string;
      location?: string;
      time?: string;
      price?: number;
    };
    if (!body.title || !body.location || !body.time) {
      res.status(400).json({ error: 'title, location, and time are required.' });
      return;
    }
    const { record, conflict } = pmsStore.recordBooking({
      id: body.id,
      guestName: body.guestName || 'Resort Guest',
      title: body.title,
      location: body.location,
      time: body.time,
      price: typeof body.price === 'number' ? body.price : undefined,
    });
    res.json({ record, conflict, inventory: pmsStore.getSnapshot().slots });
  });

  app.patch('/api/pms/bookings/:id', (req, res) => {
    const body = (req.body || {}) as {
      operation?: 'update' | 'cancel' | 'restore';
      time?: string;
      price?: number;
      guestName?: string;
    };
    const operation =
      body.operation === 'cancel' || body.operation === 'restore'
        ? body.operation
        : 'update';
    const record = pmsStore.mutateBooking(req.params.id, {
      operation,
      time: body.time,
      price: body.price,
      guestName: body.guestName,
    });
    res.json({ record, inventory: pmsStore.getSnapshot().slots });
  });

  app.post('/api/kai/respond', async (req, res) => {
    const startTime = Date.now();
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'GEMINI_API_KEY is not configured. Add it to your .env file (or Settings > Secrets) to talk with Kai live.',
        });
        return;
      }

      const body = (req.body || {}) as KaiRequestBody;
      const guestMessage = typeof body.message === 'string' ? body.message.trim() : '';

      if (!guestMessage) {
        res.status(400).json({ error: 'Please provide a guest message.' });
        return;
      }

      const scenario = body.scenario ?? {};
      const history = Array.isArray(body.history) ? body.history.slice(-8) : [];
      const systemInstruction = buildKaiSystemInstruction(scenario, body.language);

      const transcriptContext =
        history.length > 0
          ? history
              .map((m) => `${m.sender === 'kai' ? 'Kai' : 'Guest'}: ${m.text}`)
              .join('\n')
          : '';

      const promptInput = transcriptContext
        ? `Recent call transcript:\n${transcriptContext}\n\nNew guest request: ${guestMessage}`
        : `Guest request: ${guestMessage}`;

      const interaction = await ai.interactions.create({
        model: KAI_MODEL,
        input: promptInput,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low', max_output_tokens: 1024 },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: {
                type: 'string',
                description:
                  'Kai spoken response to the guest (1-2 warm, concise sentences).',
              },
              action: {
                type: 'string',
                description:
                  'Concise front desk PMS action logged (max 8 words, e.g., "Checked Oceanfront Spa availability for 2:30 PM").',
              },
              detectedGuestName: KAI_GUEST_NAME_SCHEMA,
              suiteStatus: {
                type: 'string',
                description:
                  'Optional updated short suite status label (2-4 words, e.g., "Spa Booked · 2:30 PM").',
              },
              sentiment: KAI_SENTIMENT_SCHEMA,
              followUpPrompts: KAI_FOLLOWUPS_SCHEMA,
              toolCalls: KAI_TOOL_CALLS_SCHEMA,
              escalation: KAI_ESCALATION_SCHEMA,
              booking: KAI_BOOKING_SCHEMA,
              bookingMutation: KAI_MUTATION_SCHEMA,
            },
            required: ['reply', 'action'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({
          error: 'Receptionist service returned an empty response. Please try again.',
        });
        return;
      }

      const formatted = formatKaiResponse(raw, Date.now() - startTime);
      res.json(persistKaiOutcome(scenario.guestName, formatted));
    } catch (error: unknown) {
      const err = error as { status?: number; message?: string };
      const status = typeof err?.status === 'number' ? err.status : 500;
      const msg =
        err?.message || 'Unable to reach Kai right now. Please try again in a moment.';
      console.error('[/api/kai/respond] error:', msg);
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: msg });
    }
  });

  function extractPartialJsonReply(buffer: string): string {
    const match = buffer.match(/"reply"\s*:\s*"((?:\\.|[^"\\])*)/);
    if (!match) return '';
    try {
      return JSON.parse(`"${match[1]}"`) as string;
    } catch {
      return match[1]
        .replace(/\\n/g, ' ')
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\');
    }
  }

  app.post('/api/kai/respond-stream', async (req, res) => {
    const startTime = Date.now();
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      if (!process.env.GEMINI_API_KEY) {
        sendEvent('error', {
          error:
            'GEMINI_API_KEY is not configured. Add it to your .env file to talk with Kai live.',
        });
        res.end();
        return;
      }

      const body = (req.body || {}) as KaiRequestBody;
      const guestMessage = typeof body.message === 'string' ? body.message.trim() : '';
      if (!guestMessage) {
        sendEvent('error', { error: 'Please provide a guest message.' });
        res.end();
        return;
      }

      const scenario = body.scenario ?? {};
      const history = Array.isArray(body.history) ? body.history.slice(-8) : [];
      const systemInstruction = buildKaiSystemInstruction(scenario, body.language);

      const transcriptContext =
        history.length > 0
          ? history
              .map((m) => `${m.sender === 'kai' ? 'Kai' : 'Guest'}: ${m.text}`)
              .join('\n')
          : '';

      const promptInput = transcriptContext
        ? `Recent call transcript:\n${transcriptContext}\n\nNew guest request: ${guestMessage}`
        : `Guest request: ${guestMessage}`;

      const stream = await ai.interactions.create({
        model: KAI_MODEL,
        input: promptInput,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low', max_output_tokens: 1024 },
        stream: true,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: {
                type: 'string',
                description:
                  'Kai spoken response to the guest (1-2 warm, concise sentences).',
              },
              action: {
                type: 'string',
                description: 'Concise front desk PMS action logged (max 8 words).',
              },
              detectedGuestName: KAI_GUEST_NAME_SCHEMA,
              suiteStatus: {
                type: 'string',
                description: 'Optional updated short suite status label (2-4 words).',
              },
              sentiment: KAI_SENTIMENT_SCHEMA,
              followUpPrompts: KAI_FOLLOWUPS_SCHEMA,
              toolCalls: KAI_TOOL_CALLS_SCHEMA,
              escalation: KAI_ESCALATION_SCHEMA,
              booking: KAI_BOOKING_SCHEMA,
              bookingMutation: KAI_MUTATION_SCHEMA,
            },
            required: ['reply', 'action'],
          },
        },
      });

      let fullBuffer = '';
      let emittedReply = '';
      let firstByteMs: number | null = null;

      for await (const ev of stream) {
        if (res.writableEnded) break;
        const delta = (ev as { event_type?: string; delta?: { type?: string; text?: string } });
        if (delta.event_type === 'step.delta' && delta.delta?.type === 'text' && delta.delta.text) {
          fullBuffer += delta.delta.text;
          const partial = extractPartialJsonReply(fullBuffer);
          if (partial && partial !== emittedReply) {
            if (firstByteMs === null) firstByteMs = Date.now() - startTime;
            emittedReply = partial;
            sendEvent('delta', { text: emittedReply, firstByteMs });
          }
        }
      }

      if (!fullBuffer.trim()) {
        sendEvent('error', {
          error: 'Receptionist stream returned an empty response. Please try again.',
        });
        res.end();
        return;
      }

      const formatted = formatKaiResponse(fullBuffer.trim(), Date.now() - startTime);
      sendEvent('done', {
        ...persistKaiOutcome(scenario.guestName, formatted),
        firstByteMs,
      });
      res.end();
    } catch (error: unknown) {
      const msg =
        (error as { message?: string })?.message ||
        'Unable to stream response from Kai right now.';
      console.error('[/api/kai/respond-stream] error:', msg);
      sendEvent('error', { error: msg });
      res.end();
    }
  });

  app.post('/api/kai/respond-audio', async (req, res) => {
    const startTime = Date.now();
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'GEMINI_API_KEY is not configured. Add it to your .env file (or Settings > Secrets) to process voice recordings.',
        });
        return;
      }

      const body = (req.body || {}) as KaiAudioRequestBody;
      const audioBase64 =
        typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';

      if (!audioBase64) {
        res.status(400).json({ error: 'No audio recording was received. Please try speaking again.' });
        return;
      }

      const mimeType = normalizeAudioMimeType(body.mimeType);
      const scenario = body.scenario ?? {};
      const history = Array.isArray(body.history) ? body.history.slice(-8) : [];
      const systemInstruction = `${buildKaiSystemInstruction(scenario, body.language)}
- You are receiving the guest's actual spoken audio clip.
- First transcribe accurately what the guest said into "transcript" in its original spoken language and script. If the audio is silent or unintelligible, set "transcript" to "" and politely ask the guest to repeat their request in their preferred language.`;

      const transcriptContext =
        history.length > 0
          ? history
              .map((m) => `${m.sender === 'kai' ? 'Kai' : 'Guest'}: ${m.text}`)
              .join('\n')
          : '';

      const promptText = transcriptContext
        ? `Recent call transcript:\n${transcriptContext}\n\nListen to the attached guest voice clip, transcribe it into "transcript", and respond as Kai.`
        : 'Listen to the attached guest voice clip, transcribe it into "transcript", and respond as Kai.';

      const interaction = await ai.interactions.create({
        model: KAI_MODEL,
        input: [
          { type: 'text', text: promptText },
          { type: 'audio', data: audioBase64, mime_type: mimeType },
        ],
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low', max_output_tokens: 1024 },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              transcript: {
                type: 'string',
                description: 'Accurate verbatim transcript of the guest speech.',
              },
              reply: {
                type: 'string',
                description:
                  'Kai spoken response to the guest (1-2 warm, concise sentences).',
              },
              action: {
                type: 'string',
                description:
                  'Concise front desk PMS action logged (max 8 words).',
              },
              detectedGuestName: KAI_GUEST_NAME_SCHEMA,
              suiteStatus: {
                type: 'string',
                description: 'Optional updated short suite status label (2-4 words).',
              },
              sentiment: KAI_SENTIMENT_SCHEMA,
              followUpPrompts: KAI_FOLLOWUPS_SCHEMA,
              toolCalls: KAI_TOOL_CALLS_SCHEMA,
              escalation: KAI_ESCALATION_SCHEMA,
              booking: KAI_BOOKING_SCHEMA,
              bookingMutation: KAI_MUTATION_SCHEMA,
            },
            required: ['transcript', 'reply', 'action'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({
          error: 'Receptionist service returned an empty audio response. Please try again.',
        });
        return;
      }

      const formatted = formatKaiResponse(raw, Date.now() - startTime);
      res.json(persistKaiOutcome(scenario.guestName, formatted));
    } catch (error: unknown) {
      const err = error as { status?: number; message?: string };
      const status = typeof err?.status === 'number' ? err.status : 500;
      const msg =
        err?.message || 'Unable to process voice audio right now. Please try again.';
      console.error('[/api/kai/respond-audio] error:', msg);
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: msg });
    }
  });

  app.post('/api/kai/summarize', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'API key not configured.' });
        return;
      }

      const body = (req.body || {}) as {
        guestName?: string;
        scenarioTitle?: string;
        messages?: ChatMessage[];
        bookings?: BookingSnapshot[];
        actions?: string[];
        escalationReason?: string | null;
      };

      const messages = Array.isArray(body.messages) ? body.messages.slice(-20) : [];
      if (messages.length === 0) {
        res.status(400).json({ error: 'No messages to summarize.' });
        return;
      }

      const transcript = messages
        .map((m) => `${m.sender === 'kai' ? 'Kai' : 'Guest'}: ${m.text}`)
        .join('\n');

      const bookingsText = Array.isArray(body.bookings) && body.bookings.length > 0
        ? body.bookings
            .map(
              (b) =>
                `${b.title} (${b.status}, ${b.time}${
                  typeof b.price === 'number' ? `, $${b.price}` : ''
                })`
            )
            .join('; ')
        : 'None';

      const prompt = `Summarize this Kaimana Beach Resort reception call in 2 crisp, warm, executive-ready English sentences for the front desk shift log. Mention key requests, confirmed/cancelled reservations, and any pending follow-up.

Guest: ${body.guestName || 'Resort Guest'} (${body.scenarioTitle || 'Reception'})
Bookings: ${bookingsText}
Escalation: ${body.escalationReason || 'None'}
Transcript:
${transcript}`;

      const interaction = await ai.interactions.create({
        model: KAI_MODEL,
        input: prompt,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const summary = interaction.output_text?.trim();
      if (!summary) {
        res.status(502).json({ error: 'Empty summary returned.' });
        return;
      }

      res.json({ summary });
    } catch (error: unknown) {
      const msg = (error as { message?: string })?.message || 'Summary failed.';
      console.error('[/api/kai/summarize] error:', msg);
      res.status(500).json({ error: msg });
    }
  });

  // Twilio Voice Telephony Webhooks (point Twilio Console Voice URL to POST /api/twilio/voice)
  app.get('/api/twilio/status', (_req, res) => {
    res.json({
      configured: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN),
      voiceWebhook: '/api/twilio/voice',
      gatherWebhook: '/api/twilio/gather',
      phoneNumber: process.env.TWILIO_PHONE_NUMBER || null,
      language: process.env.TWILIO_LANGUAGE || 'en-US',
      voice: process.env.TWILIO_VOICE || 'Polly.Joanna-Neural',
    });
  });

  app.post('/api/twilio/voice', (req, res) => {
    const callSid = String(req.body?.CallSid || 'demo-call');
    const greeting =
      'Aloha and welcome to Kaimana Beach Resort! I am Kai at the front desk. May I know your name and how I can assist you today?';
    appendTwilioMessage(callSid, 'kai', greeting);

    res.type('text/xml').send(
      buildGatherTwiml({
        sayText: greeting,
        gatherActionUrl: '/api/twilio/gather',
        language: process.env.TWILIO_LANGUAGE || 'en-US',
        voice: process.env.TWILIO_VOICE || 'Polly.Joanna-Neural',
      })
    );
  });

  app.post('/api/twilio/gather', async (req, res) => {
    const callSid = String(req.body?.CallSid || 'demo-call');
    const fromNumber = String(req.body?.From || 'Phone Caller');
    const speechResult = String(req.body?.SpeechResult || '').trim();
    const twLang = process.env.TWILIO_LANGUAGE || 'en-US';
    const twVoice = process.env.TWILIO_VOICE || 'Polly.Joanna-Neural';

    if (!speechResult) {
      res.type('text/xml').send(
        buildGatherTwiml({
          sayText: 'I am still here whenever you are ready. How may I help you today?',
          gatherActionUrl: '/api/twilio/gather',
          language: twLang,
          voice: twVoice,
        })
      );
      return;
    }

    if (/\b(goodbye|bye|that'?s all|hang up|thank you very much)\b/i.test(speechResult)) {
      res.type('text/xml').send(
        buildGatherTwiml({
          sayText: 'Mahalo for calling Kaimana Beach Resort. We look forward to welcoming you. Aloha!',
          gatherActionUrl: '/api/twilio/gather',
          language: twLang,
          voice: twVoice,
          hangup: true,
        })
      );
      return;
    }

    try {
      if (!process.env.GEMINI_API_KEY) {
        res.type('text/xml').send(
          buildGatherTwiml({
            sayText: 'Our live concierge service is temporarily unavailable. Please call back shortly.',
            gatherActionUrl: '/api/twilio/gather',
            language: twLang,
            voice: twVoice,
            hangup: true,
          })
        );
        return;
      }

      const history = getTwilioSession(callSid);
      appendTwilioMessage(callSid, 'guest', speechResult);

      const transcriptContext = history
        .map((m) => `${m.sender === 'kai' ? 'Kai' : 'Guest'}: ${m.text}`)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: KAI_MODEL,
        input: transcriptContext
          ? `Recent phone call:\n${transcriptContext}\n\nNew caller request: ${speechResult}`
          : `Caller request: ${speechResult}`,
        system_instruction: buildKaiSystemInstruction(
          {
            title: 'Phone Reception',
            guestName: fromNumber,
            dates: 'Phone Inquiry',
            status: 'Inbound Call',
          },
          { code: twLang, label: twLang }
        ),
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              action: { type: 'string' },
              booking: KAI_BOOKING_SCHEMA,
              bookingMutation: KAI_MUTATION_SCHEMA,
            },
            required: ['reply', 'action'],
          },
        },
      });

      const raw = interaction.output_text?.trim() || '';
      const formatted = formatKaiResponse(raw, 0);
      persistKaiOutcome(fromNumber, formatted);
      appendTwilioMessage(callSid, 'kai', formatted.reply);

      res.type('text/xml').send(
        buildGatherTwiml({
          sayText: formatted.reply,
          gatherActionUrl: '/api/twilio/gather',
          language: twLang,
          voice: twVoice,
        })
      );
    } catch (error: unknown) {
      const msg = (error as { message?: string })?.message || 'Twilio gather failed';
      console.error('[/api/twilio/gather] error:', msg);
      res.type('text/xml').send(
        buildGatherTwiml({
          sayText: 'I apologize, I had a brief connection issue. Could you repeat that for me?',
          gatherActionUrl: '/api/twilio/gather',
          language: twLang,
          voice: twVoice,
        })
      );
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kaimana Voice Receptionist running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
