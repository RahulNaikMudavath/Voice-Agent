# Kaimana Beach Resort — AI Voice Receptionist (“Kai”)

An interactive, full-stack **AI Voice Receptionist demo studio** for luxury hotels and resorts. Guests can speak directly to **Kai** in the browser (hands-free with live captions or direct audio recording fallback), manage reservations by voice or inline cards, and switch to **Front Desk View** to watch bookings, suite status, folio totals, and PMS actions sync in real time.

---

## Table of Contents

- [Key Features](#key-features)
- [Architecture](#architecture)
- [Voice Turn-Taking Flow](#voice-turn-taking-flow)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Available Scripts](#available-scripts)
- [API Reference](#api-reference)
- [Demo Scenarios & Knowledge Base](#demo-scenarios--knowledge-base)
- [2-Minute Demo Script](#2-minute-demo-script)
- [Troubleshooting](#troubleshooting)
- [Git Workflow & Roadmap](#git-workflow--roadmap)

---

## Key Features

### Real-Time Voice & Turn-Taking
- **Auto-Listen on `Start Call`:** Tapping **Start Call** plays a welcome chime, greets the guest, and automatically arms the microphone (when **Hands-Free** is enabled) for seamless back-and-forth conversation.
- **Live Interim Speech Captions:** Uses `SpeechRecognition` with `interimResults = true` to display a live **Guest · Live** bubble and blinking caret as you speak, auto-submitting on final recognition.
- **Automatic `MediaRecorder` Audio Fallback:** When the browser lacks Web Speech API support (e.g., Firefox) or returns `network` / `audio-capture` errors (e.g., Brave or offline speech services), Kai automatically switches to direct audio recording (`audio/webm` / `audio/mp4`) with Web Audio silence detection (~1.6s pause) and sends the clip to `POST /api/kai/respond-audio`.
- **Live Microphone Level Meter:** Resumes `AudioContext` cleanly and shows a real-time `%` input meter inside the active caption bubble so you can immediately verify your mic is hearing audio.
- **Instant Barge-In / Interrupt:** Click **Stop**, tap the mic, pick a quick prompt, or send a message to immediately cut off Kai’s speech (`speechSynthesis`) using generation-guarded callbacks.
- **Reactive Speaking Cadence:** Highlights the active Kai message bubble (`· Speaking`) and drives the 7-bar waveform on `utterance.onboundary` word events with organic decay.
- **Stop Sends, Never Discards:** Tapping the mic button while listening or recording submits captured speech instead of wiping it.
- **Pause-Based Turn Detection (`1.2s` / `1.8s` / `2.5s`):** Uses continuous recognition (`continuous = true`) and a configurable silence debounce pill (`Pause 1.8s`) so Kai waits until you finish speaking across natural breaths before processing your request.
- **Full TTS Completion & Keepalive:** Retains the active `SpeechSynthesisUtterance` in a ref, extends the safety timeout on `onboundary` word events (max 45s), runs a Chrome/Edge `resume()` keepalive, and waits `650ms` after speech ends before re-arming the mic.
- **12-Second Silence Nudge:** Gently checks in once per quiet stretch if an active call sits silent after Kai responds.
- **One-Click Error Retry:** Failed API turns display a **Retry** button that resends the exact guest message.

### Reactive Front Desk, Intelligence & Persistent PMS
- **Dual Perspectives:** Toggle between **Guest View** (focused voice call stage) and **Front Desk View** (split layout with live PMS folio sidebar).
- **Synced Active Reservations:** Inline booking cards in the transcript mirror directly into the **Active Reservations** list in the Front Desk panel. Cancel/restore actions work from either side.
- **Bi-Directional Voice ↔ UI Mutations:** `/api/kai/respond` and `/api/kai/respond-audio` receive the live `bookings[]` folio list and can return structured `bookingMutation` payloads (`update`, `cancel`, `restore`) so asking Kai to reschedule or cancel updates the existing card instead of duplicating it.
- **Persistent Mock PMS Inventory (`server/pmsStore.ts`):** JSON-backed database (`data/pms-db.json`, git-ignored) tracks live **Open / Booked** slots for Spa, Cabanas, Dining, and Airport SUVs across restarts, injects source-of-truth availability into Kai’s prompt, and surfaces a collapsible **Live Resort Inventory** grid in Front Desk View.
- **Dynamic Follow-Up Chips & Sentiment:** Each live turn returns 2–3 contextual next-turn suggestions in the guest’s language under **Suggested next:** plus a live mood pill (**Warm**, **Neutral**, **Urgent**, **Frustrated**).
- **Escalation Alerts & Tool Trace:** Complaints, refunds, safety/medical issues, large group events (10+), or requests for a human trigger a Front Desk handoff banner (**Handled** button) alongside a collapsible **Agent Tool Trace** log (`check_spa_slots()`, etc.).
- **Post-Call Summary & Export:** Ending a call slides in a **Post-Call Summary** card with duration, turns, language, mood, confirmed bookings, folio total, open follow-up, optional AI shift recap (`POST /api/kai/summarize`), **Copy Summary**, and **Download `.txt`** transcript export.
- **Estimated Folio Balance & Dynamic Suite Status:** Tracks confirmed reservation charges (`$0` complimentary to paid experiences), updates suite status labels dynamically (e.g., *Early Check-In Ready*, *Cabana Reserved*), and pulses changed items with `.pms-flash`.
- **Cross-Scenario Memory:** Switching between guest scenarios preserves each guest’s live messages, reservations, suite status, sentiment, follow-up chips, tool trace, escalation alerts, and action logs until **Reset Call** is pressed.
- **Real Turn Latency Readout:** Shows `'Ready · Live'`, `'Demo · Instant'` for quick prompts, and actual last-turn + running-average latency (`avg`) for live API calls.

### Hospitality Audio & Visual Polish
- **Synthesized Web Audio Sound Design:** Welcome chime, action confirmation tone, hang-up tone, and toggleable **Ocean Breeze** shoreline ambience (`src/utils/soundDesign.ts`).
- **Four Pre-Built Guest Scenarios:** Instant switching between Arrival, Cabana & Snorkel, Sunset Dining, and Late Departure flows.
- **Real-Time Multilingual Voice (9 Languages):** Switch instantly between **English**, **Hindi (`hi-IN`)**, **Telugu (`te-IN`)**, **Kannada (`kn-IN`)**, **Spanish (`es-ES`)**, **French (`fr-FR`)**, **German (`de-DE`)**, **Japanese (`ja-JP`)**, and **Arabic (`ar-SA`, RTL)** from the header picker. Updates speech recognition (`recognition.lang`), TTS voice selection, localized greetings, silence nudges, and Gemini replies while keeping Front Desk PMS entries cleanly readable in English.
- **Reduced Motion Support:** Animations gracefully degrade under `prefers-reduced-motion: reduce`.

---

## Architecture

```mermaid
flowchart LR
    U["Guest / Demo Presenter"] -->|Mic or Text| VS["VoiceStage (React 19)"]
    VS -->|"SpeechRecognition (Live Captions)"| APP["App State & Turn Engine"]
    VS -->|"MediaRecorder Fallback (Audio Blob)"| APP
    APP <-->|Sync Bookings, Status, Folio| FD["FrontDeskPanel (PMS View)"]
    APP -->|"POST /api/kai/respond"| SRV["Express Server (server.ts)"]
    APP -->|"POST /api/kai/respond-audio"| SRV
    SRV -->|"ai.interactions.create (JSON Schema)"| GEM["Gemini API (gemini-helium)"]
    GEM -->|"transcript, reply, action, suiteStatus, booking / bookingMutation"| SRV
    SRV --> APP
    APP -->|"speechSynthesis + onboundary cadence"| U
    APP -->|"Web Audio Chimes & Ocean Breeze"| U
```

---

## Voice Turn-Taking Flow

```mermaid
sequenceDiagram
    participant G as Guest
    participant UI as VoiceStage / App
    participant API as Express (/api/kai/*)
    participant AI as Gemini

    G->>UI: Click "Start Call"
    UI-->>G: Welcome chime + spoken greeting
    UI->>UI: Auto-arm mic (Hands-Free On)
    G->>UI: Speaks request
    alt SpeechRecognition healthy
        UI-->>G: Live interim captions + % mic meter
        UI->>API: POST /api/kai/respond (message + bookings[])
    else Missing API or network error
        UI-->>G: Direct recording + VAD silence auto-stop + % meter
        UI->>API: POST /api/kai/respond-audio (base64 audio + bookings[])
    end
    API->>AI: Prompt + resort knowledge base + live folio JSON
    AI-->>API: Structured JSON (transcript?, reply, action, suiteStatus?, booking / bookingMutation?)
    API-->>UI: Parsed response + latencyMs
    UI-->>G: Update transcript, booking card, folio total & suite status (.pms-flash)
    UI-->>G: Speak reply (onboundary waveform pulse)
    UI->>UI: Auto-listen again (~360ms after speech ends)
```

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons |
| **Backend** | Node.js, Express 4, `tsx`, `dotenv` |
| **AI SDK** | `@google/genai` (`ai.interactions.create` with structured JSON output & multimodal audio input) |
| **Voice / Audio** | Web Speech API (`SpeechRecognition`, `speechSynthesis`), `MediaRecorder` fallback, Web Audio API (`AnalyserNode` + synthesized chimes/ambience) |

---

## Project Structure

```text
Voice-Agent/
├── design/
│   ├── Kaimana_Voice_Receptionist_Demo.html   # Original visual design reference
│   └── prompt.txt
├── src/
│   ├── assets/images/                         # Kai avatar & villa preview images
│   ├── components/
│   │   ├── BookingConfirmationCard.tsx        # Inline card with price, updated tag, edit/cancel/restore
│   │   ├── CallSummaryCard.tsx                # Post-call recap, copy summary, and .txt transcript export
│   │   ├── FrontDeskPanel.tsx                 # Live PMS panel: sentiment, escalation, bookings, inventory, tool trace
│   │   ├── Header.tsx                         # Brand header, Guest/Front Desk toggle, language picker, voice toggle
│   │   ├── ScenarioDock.tsx                   # 4-card scenario switcher
│   │   └── VoiceStage.tsx                     # Call controls, pause pill, waveform, live captions, follow-up chips
│   ├── data/
│   │   ├── languages.ts                       # 9-language pack (EN, HI, TE, KN, ES, FR, DE, JA, AR) + voice matcher
│   │   └── scenarios.ts                       # Scenario definitions, greetings, quick prompts, resort pricing
│   ├── types/
│   │   └── receptionist.ts                    # Shared TypeScript interfaces
│   ├── utils/
│   │   └── soundDesign.ts                     # Chimes, hang-up tone, and ocean ambience synthesis
│   ├── App.tsx                                # Call lifecycle, dual voice engines, PMS sync, cross-scenario memory
│   ├── index.css                              # Tailwind v4 theme tokens & motion keyframes
│   └── main.tsx                               # React entry point
├── server/
│   └── pmsStore.ts                            # Persistent JSON-backed mock PMS inventory & conflict detection
├── .env.example                               # Environment variable template
├── index.html
├── metadata.json
├── package.json
├── server.ts                                  # Express server + Gemini endpoints + Vite middleware / static hosting
├── tsconfig.json
└── vite.config.ts                             # Vite config (copies unbundled src/assets into dist/)
```

---

## Getting Started

### Prerequisites
- **Node.js 20+** (recommended)
- **npm**
- A **Gemini API key** (required for live `/api/kai/respond` and `/api/kai/respond-audio` responses; quick prompts work offline without a key)
- A modern browser with microphone access (Chrome/Edge recommended for live `SpeechRecognition` captions; Firefox/Brave work via automatic `MediaRecorder` fallback)

### 1. Clone the repository

```bash
git clone https://github.com/RahulNaikMudavath/Voice-Agent.git
cd Voice-Agent
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy `.env.example` to `.env` and add your Gemini API key:

```bash
cp .env.example .env
```

```env
GEMINI_API_KEY="your_gemini_api_key_here"
APP_URL="http://localhost:3000"
```

### 4. Start the development server

```bash
npm run dev
```

Open `http://localhost:3000` in your browser. Express serves both the API routes and the Vite dev middleware on the same port.

### 5. Production build & run

```bash
npm run lint
npm run build
NODE_ENV=production npm start
```

---

## Environment Variables

| Variable | Required | Default | Purpose |
| :--- | :---: | :---: | :--- |
| `GEMINI_API_KEY` | Yes (for live AI) | — | Authenticates server-side calls to `@google/genai` |
| `PORT` | No | `3000` | Port for Express server (`server.ts`) |
| `NODE_ENV` | No | `development` | Serves built `dist/` assets when set to `production` |
| `APP_URL` | No | — | Deployment base URL reference (from `.env.example`) |

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Runs `tsx watch` on `server.ts` + `.env` with instant Vite HMR for `src/` |
| `npm run start` | Runs `node --import tsx server.ts` |
| `npm run build` | Builds production bundle into `dist/` (and copies `src/assets/`) |
| `npm run preview` | Previews the built frontend via Vite |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`) |
| `npm run clean` | Removes `dist/` and `server.js` |

---

## API Reference

### `POST /api/kai/respond`

Processes a guest text message (or finalized `SpeechRecognition` transcript) against the active scenario and live folio state.

**Request Body**

```json
{
  "message": "Can we move our cabana to 11:30 AM tomorrow?",
  "scenario": {
    "title": "Cabana & Snorkel",
    "guestName": "Marcus Chen · Villa 08",
    "dates": "Dec 21 – Dec 25",
    "status": "Cabana Reserved",
    "existingActions": ["Reserved South Cove Cabana #3 · 10:00 AM"],
    "bookings": [
      {
        "id": "booking-kai-123",
        "title": "South Cove Cabana #3",
        "location": "Beach Club",
        "time": "10:00 AM tomorrow",
        "note": "Chilled towels & 2 snorkel sets included",
        "price": 185,
        "status": "confirmed"
      }
    ]
  },
  "history": [
    { "sender": "kai", "time": "00:02", "text": "Good morning, Mr. Chen!..." }
  ]
}
```

**Response (`200 OK`)**

```json
{
  "reply": "Of course, Mr. Chen. I’ve moved South Cove Cabana 3 to 11:30 AM tomorrow with your chilled towels and snorkel gear ready.",
  "action": "Moved Cabana #3 to 11:30 AM",
  "suiteStatus": "Cabana · 11:30 AM",
  "bookingMutation": {
    "operation": "update",
    "targetId": "booking-kai-123",
    "time": "11:30 AM tomorrow"
  },
  "latencyMs": 612
}
```

When a **new** booking is created, the response includes `booking` instead of `bookingMutation`:

```json
{
  "booking": {
    "title": "60-Min Lomilomi Massage",
    "location": "Oceanfront Spa",
    "time": "2:30 PM today",
    "note": "Signature oceanfront suite",
    "price": 195
  }
}
```

---

### `POST /api/kai/respond-audio`

Accepts a base64-encoded spoken audio clip (`audio/webm`, `audio/wav`, `audio/mp4`, `audio/m4a`, `audio/ogg`, `audio/mp3`, `audio/aac`, `audio/flac`; JSON limit `10mb`), transcribes it via Gemini multimodal audio input, and returns the exact same structured PMS payload plus `transcript`.

**Request Body**

```json
{
  "audioBase64": "<base64 audio data>",
  "mimeType": "audio/webm",
  "scenario": { "...": "same as /api/kai/respond" },
  "history": []
}
```

**Additional Response Field**

```json
{
  "transcript": "Can you book a Lomilomi massage at 2:30 PM today?"
}
```

### `POST /api/kai/summarize`

Generates a concise 2-sentence English shift-log recap from the completed call transcript, bookings, and escalation status (used to enrich `CallSummaryCard` asynchronously).

### `POST /api/kai/respond-stream`

Streams Kai’s reply progressively over **Server-Sent Events (`text/event-stream`)** using `ai.interactions.create({ stream: true })`, emitting `delta` events with partial `"reply"` text and a final `done` event containing the full PMS-persisted payload + `firstByteMs` (TTFT).

### Twilio Voice Telephony (`server/twilio.ts`)

Point a Twilio Phone Number’s **Voice Webhook** to `POST <your-public-url>/api/twilio/voice` to let guests dial Kai from a real phone:

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/twilio/voice` | Answers inbound call with greeting + `<Gather input="speech">` TwiML |
| `POST` | `/api/twilio/gather` | Transcribes caller speech, invokes Kai + `pmsStore`, replies via `<Say>` |
| `GET` | `/api/twilio/status` | Reports Twilio configuration & webhook URLs |

Optional env vars: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, `TWILIO_VOICE`, `TWILIO_LANGUAGE`.

### Deployment & CI

- **GitHub Actions CI (`.github/workflows/ci.yml`):** Automatically runs `npm install`, `npm run lint`, and `npm run build` on every push & PR to `main`.
- **Docker (`Dockerfile`):** Multi-stage Node 20 Alpine build:
  ```bash
  docker build -t kaimana-voice-agent .
  docker run -p 3000:3000 -e GEMINI_API_KEY="your_key" kaimana-voice-agent
  ```
- **Render (`render.yaml`):** Connect this repo on Render and set `GEMINI_API_KEY` for automatic deploys on every push to `main`.

### Mock PMS Inventory Endpoints (`server/pmsStore.ts`)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/pms/inventory` | Returns live `slots[]` availability and persisted `reservations[]` |
| `POST` | `/api/pms/bookings` | Records a booking, detects slot conflicts, and returns open alternatives |
| `PATCH` | `/api/pms/bookings/:id` | Updates, cancels, or restores a reservation and frees/claims its slot |
| `POST` | `/api/pms/reset` | Resets `data/pms-db.json` back to seeded inventory |

---

## Demo Scenarios & Knowledge Base

| Scenario | Guest & Villa | Highlights |
| :--- | :--- | :--- |
| **Early Check-In** | Elena Vance · Villa 14 | Villa readiness (`$0`), bell-desk luggage hold `#408` (`$0`), SMS digital key |
| **Cabana & Snorkel** | Marcus Chen · Villa 08 | South Cove Cabana #3 (`$185`), pineapple & sparkling water tray (`$45`) |
| **Sunset Dining** | Sofia Alvarez · Villa 21 | Private terrace dinner (`$240`, shellfish allergy flagged), wine pairing (`$95`) |
| **Late Departure** | David Park · Villa 05 | Complimentary 2:00 PM extension + Departure Lounge (`$0`), airport SUV (`$140`) |

**Built-in Resort Facts (in `server.ts`):**
- **Breakfast:** Oceanfront Lanai Terrace, 7:00 AM – 10:30 AM (complimentary); 24/7 in-villa dining (~`$48` tray).
- **Wi-Fi:** `Kaimana_Guest` (sign in with villa number and last name; no password).
- **Oceanfront Spa:** 9:00 AM – 7:00 PM; 60-min Lomilomi massage (`$195`) with openings at 2:30 PM and 4:15 PM.
- **Infinity Pool & South Cove Beach Club:** Open until 9:00 PM (complimentary towels, reef-safe sunscreen, snorkel gear).
- **Sunset Time:** 6:18 PM.

---

## 2-Minute Demo Script

1. Switch to **Front Desk View** so viewers see the live PMS panel alongside the voice call.
2. Click **Start Call** — Kai greets Elena Vance and automatically arms the microphone.
3. Ask live: *"Can we book a Lomilomi massage at 2:30 PM today?"* → Watch the live caption, booking card (`$195`), **Active Reservations**, **Estimated Folio Balance**, and **Suite Status** flash in sync.
4. Follow up by voice: *"Actually, push the massage to 4:15 PM."* → Kai updates the **existing** card via `bookingMutation` instead of creating a duplicate.
5. Interrupt Kai mid-sentence with **Stop** (or click the mic) to show barge-in handling.
6. Switch to **Cabana & Snorkel** and then back to **Early Check-In** to demonstrate preserved cross-scenario reservations.

### Great Curveball Tests (For Live Interviews & Evaluations)
- **Hotel Policies:** *"Are small dogs allowed and is EV charging free?"* · *"Do you have vegetarian or Jain food options?"* · *"What is your cancellation policy?"*
- **Live Folio Math:** *"What’s an 18% tip on my current bookings?"*
- **Slot Conflict:** *"Book a Lomilomi massage at 1:00 PM."* (already taken in `pmsStore` — Kai refuses double-booking and offers `11:00 AM`, `2:30 PM`, or `4:15 PM`!)
- **General / Off-Topic Q&A:** *"Explain REST APIs in one sentence."* · *"What’s the capital of Japan?"* · *"Tell me a quick travel joke."* (Kai answers warmly and accurately without refusing!)
- **Escalation:** *"We want to book a 40-person wedding dinner and speak to a manager."* (Triggers Front Desk alert banner!)

---

## Troubleshooting

- **Mic doesn’t detect speech (`0%` level bar):** Check your OS default input device, confirm your headset isn’t hardware-muted, and allow microphone access via the browser’s lock/mic icon in the address bar.
- **Browser speech service error (`network` in Brave / offline / restricted networks):** The app automatically falls back to direct `MediaRecorder` recording (`POST /api/kai/respond-audio`). Ensure `GEMINI_API_KEY` is configured in `.env`.
- **`GEMINI_API_KEY is not configured`:** Copy `.env.example` to `.env`, set your key, and restart `npm run dev`. Quick prompts still work locally without a key.
- **`npm install` fails with `esbuild` peer mismatch:** Run `npm install --legacy-peer-deps`.
- **No voice output (silent Kai):** Check the **Voice On** toggle in the header and confirm your system volume/browser tab isn’t muted.

---

## Git Workflow & Roadmap

Every feature or fix is developed on a dedicated branch and merged back into `main` via `--no-ff`:

- `feat/live-voice-turn-taking` — interim captions, hands-free loop, barge-in, speaking cadence, silence nudge, retry
- `feat/reactive-pms-sync` — synced Active Reservations panel, folio balance, dynamic suite status, voice mutations, cross-scenario memory
- `fix/reactive-voice-capture` — auto-listen on call start, live `%` mic meter, `MediaRecorder` fallback + `/api/kai/respond-audio`
- `docs/detailed-readme` — comprehensive documentation
- `feat/multilingual-receptionist` — 9-language voice support (`en-US`, `hi-IN`, `te-IN`, `kn-IN`, `es-ES`, `fr-FR`, `de-DE`, `ja-JP`, `ar-SA` RTL)
- `chore/auto-reload-dev` — `tsx watch` auto-restart for `server.ts` & `.env` + instant Vite HMR for `src/`
- `fix/speech-completion-and-pause-send` — full TTS completion, utterance GC fix, keepalive, and configurable `1.2s / 1.8s / 2.5s` pause submit
- `feat/dynamic-prompts-and-sentiment` — AI follow-up chips, guest sentiment pill, escalation alerts, and collapsible tool trace
- `feat/post-call-summary` — post-call summary card, `POST /api/kai/summarize`, copy summary, and `.txt` transcript export
- `feat/mock-pms-database` — persistent JSON-backed PMS store (`server/pmsStore.ts`), slot conflict detection, REST APIs, and Live Resort Inventory UI
- `chore/polish-and-docs` — Vite `import.meta.dirname` fix, `esbuild` peer alignment, and README sync
- `feat/gemini-live-audio` — SSE token streaming (`/api/kai/respond-stream`) with live TTFT latency
- `feat/twilio-telephony` — Twilio Voice TwiML webhooks (`server/twilio.ts`) connected to Kai and `pmsStore`
- `ci/github-actions-and-deploy` — GitHub Actions CI, multi-stage `Dockerfile`, `.dockerignore`, and `render.yaml`

All core and stretch roadmap milestones are complete!
