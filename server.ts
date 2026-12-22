import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface ChatMessage {
  sender: 'kai' | 'guest';
  time: string;
  text: string;
}

interface KaiRequestBody {
  message?: string;
  scenario?: {
    title?: string;
    guestName?: string;
    dates?: string;
    status?: string;
    existingActions?: string[];
  };
  history?: ChatMessage[];
}

interface KaiBookingPayload {
  title: string;
  location: string;
  time: string;
  note?: string;
}

interface KaiResponsePayload {
  reply: string;
  action: string;
  booking?: KaiBookingPayload;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/kai/respond', async (req, res) => {
    const startTime = Date.now();
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'GEMINI_API_KEY is not configured. Please check the Settings > Secrets panel.',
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

      const systemInstruction = `You are Kai, the warm, gracious AI Voice Receptionist at Kaimana Beach Resort, a serene luxury oceanfront villa resort in Hawaii.

Current Guest Context:
- Active scenario: ${scenario.title || 'General Reception'}
- Guest & Villa: ${scenario.guestName || 'Resort Guest'}
- Stay Dates: ${scenario.dates || 'Current Stay'}
- Suite Status: ${scenario.status || 'Active'}
- Existing PMS Actions: ${(scenario.existingActions || []).join('; ') || 'None'}

Resort Knowledge Base (use accurately when relevant):
- Breakfast: Oceanfront Lanai Terrace, daily 7:00 AM – 10:30 AM. In-villa dining is available 24/7.
- Wi-Fi: Network name is "Kaimana_Guest". No password required—guests sign in using their villa number and last name.
- Oceanfront Spa: Open 9:00 AM – 7:00 PM. Signature 60-minute Lomilomi massage has openings today at 2:30 PM and 4:15 PM.
- Infinity Pool & South Cove Beach Club: Open until 9:00 PM daily with complimentary chilled towels, reef-safe sunscreen, and snorkel gear at the attendant stand.
- Sunset Time: 6:18 PM tonight.
- Private Airport Transfers: SUVs available on request at the main porte-cochère.
- Bell Desk / Luggage Hold: Complimentary hold with digital SMS mobile keys.
- Checkout: Standard 12:00 PM; complimentary extension to 2:00 PM when available, plus private Departure Lounge shower suite access.

Style Guidelines:
- Speak naturally as a seasoned luxury hospitality receptionist on a live voice call.
- Keep replies concise (1–2 crisp, warm sentences, under 45 words) so they sound effortless when read aloud.
- Address the guest respectfully by last name if known from the Guest & Villa field.
- Always produce a short, specific Front Desk PMS action log string (max 8 words) summarizing what Kai logged or confirmed for the front desk folio.
- When the guest is booking, scheduling, ordering, holding bags, or reserving a service (e.g. massage, dinner, breakfast delivery, cabana, towels, airport transfer), ALSO populate the optional "booking" object with concise title, location, time, and optional note. Omit "booking" for purely informational questions like Wi-Fi or hours.`;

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
        model: 'gemini-helium',
        input: promptInput,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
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
              booking: {
                type: 'object',
                description:
                  'Optional reservation/request confirmation card shown inline when a booking, delivery, hold, or scheduled service is confirmed.',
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
                },
                required: ['title', 'location', 'time'],
              },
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

      let parsed: KaiResponsePayload;
      try {
        parsed = JSON.parse(raw) as KaiResponsePayload;
      } catch {
        parsed = {
          reply: raw,
          action: 'Logged guest request to resort PMS',
        };
      }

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
            }
          : undefined;

      const latencyMs = Date.now() - startTime;
      res.json({
        reply: parsed.reply,
        action: parsed.action || 'Logged guest request to resort PMS',
        booking: validBooking,
        latencyMs,
      });
    } catch (error: unknown) {
      const err = error as { status?: number; message?: string };
      const status = typeof err?.status === 'number' ? err.status : 500;
      const msg =
        err?.message || 'Unable to reach Kai right now. Please try again in a moment.';
      console.error('[/api/kai/respond] error:', msg);
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: msg });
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
