export type RoleView = 'guest' | 'desk';

export type ScenarioId = 'arrival' | 'cabana' | 'dining' | 'checkout';

export type MessageSender = 'kai' | 'guest';

export interface ChatMessage {
  id: string;
  sender: MessageSender;
  time: string;
  text: string;
  isError?: boolean;
}

export interface QuickPrompt {
  id: string;
  label: string;
  reply: string;
  action: string;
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
