export type RoleView = 'guest' | 'desk';

export type LanguageCode =
  | 'en-US'
  | 'hi-IN'
  | 'te-IN'
  | 'kn-IN'
  | 'es-ES'
  | 'fr-FR'
  | 'de-DE'
  | 'ja-JP'
  | 'ar-SA';

export type ScenarioId = 'arrival' | 'cabana' | 'dining' | 'checkout';

export type MessageSender = 'kai' | 'guest';

export type BookingStatus = 'confirmed' | 'cancelled';

export type InventoryCategory = 'spa' | 'cabana' | 'dining' | 'transfer';

export interface InventorySlot {
  id: string;
  category: InventoryCategory;
  label: string;
  timeOrUnit: string;
  price: number;
  status: 'open' | 'booked';
  bookedBy?: string;
}

export type GuestSentiment = 'warm' | 'neutral' | 'urgent' | 'frustrated';

export interface ToolTraceItem {
  id: string;
  tool: string;
  summary: string;
  time: string;
}

export interface EscalationAlert {
  reason: string;
  urgency: 'normal' | 'high';
  time: string;
}

export interface CallSummaryData {
  durationLabel: string;
  guestName: string;
  scenarioTitle: string;
  languageLabel: string;
  sentiment: GuestSentiment;
  turnCount: number;
  folioTotal: number;
  confirmedBookings: Array<{
    title: string;
    location: string;
    time: string;
    price?: number;
  }>;
  cancelledCount: number;
  highlights: string[];
  openFollowUp: string | null;
  generatedAt: string;
  aiSummary?: string;
}

export interface BookingCardData {
  id: string;
  title: string;
  location: string;
  time: string;
  note?: string;
  price?: number;
  status: BookingStatus;
  isUpdated?: boolean;
}

export interface BookingMutation {
  operation: 'update' | 'cancel' | 'restore';
  targetId?: string;
  title?: string;
  time?: string;
  note?: string;
  price?: number;
}

export interface ChatMessage {
  id: string;
  sender: MessageSender;
  time: string;
  text: string;
  isError?: boolean;
  retryText?: string;
  booking?: BookingCardData;
}

export interface QuickPrompt {
  id: string;
  label: string;
  reply: string;
  action: string;
  scenarioStatus?: string;
  booking?: Omit<BookingCardData, 'id' | 'status'>;
}

export interface Scenario {
  id: ScenarioId;
  title: string;
  badgeLabel: string;
  subtitle: string;
  icon: 'luggage' | 'umbrella' | 'utensils' | 'plane-takeoff';
  guestName: string;
  villaLabel: string;
  dates: string;
  status: string;
  actions: string[];
  initialMessages: ChatMessage[];
  prompts: QuickPrompt[];
}
