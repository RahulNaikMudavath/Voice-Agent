export interface TwilioSessionMessage {
  sender: 'kai' | 'guest';
  text: string;
}

const MAX_CALL_SESSIONS = 100;
const callSessions = new Map<string, TwilioSessionMessage[]>();

export function getTwilioSession(callSid: string): TwilioSessionMessage[] {
  return callSessions.get(callSid) ?? [];
}

export function appendTwilioMessage(
  callSid: string,
  sender: 'kai' | 'guest',
  text: string
): void {
  const clean = text.trim();
  if (!callSid || !clean) return;
  const list = callSessions.get(callSid) ?? [];
  list.push({ sender, text: clean });
  if (list.length > 16) list.splice(0, list.length - 16);
  callSessions.set(callSid, list);

  if (callSessions.size > MAX_CALL_SESSIONS) {
    const oldestKey = callSessions.keys().next().value;
    if (oldestKey) callSessions.delete(oldestKey);
  }
}

export function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildGatherTwiml(options: {
  sayText: string;
  gatherActionUrl: string;
  language?: string;
  voice?: string;
  hangup?: boolean;
}): string {
  const lang = escapeXml(options.language || 'en-US');
  const voice = escapeXml(options.voice || 'Polly.Joanna-Neural');
  const action = escapeXml(options.gatherActionUrl);
  const text = escapeXml(options.sayText);

  if (options.hangup) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say voice="${voice}" language="${lang}">${text}</Say>
  <Hangup/>
</Response>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather input="speech" action="${action}" method="POST" speechTimeout="auto" language="${lang}" actionOnEmptyResult="true">
    <Say voice="${voice}" language="${lang}">${text}</Say>
  </Gather>
  <Say voice="${voice}" language="${lang}">I did not catch that. Please feel free to call Kaimana Beach Resort reception anytime. Aloha!</Say>
  <Hangup/>
</Response>`;
}
