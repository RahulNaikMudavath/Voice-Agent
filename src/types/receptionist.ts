export type RoleView = 'guest' | 'desk';

export type ScenarioId = 'arrival' | 'cabana' | 'dining' | 'checkout';

export type MessageSender = 'kai' | 'guest';

export type BookingStatus = 'confirmed' | 'cancelled';

export interface BookingCardData {
  id: string;
  title: string;
  location: string;
  time: string;
  note?: string;
  status: BookingStatus;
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
