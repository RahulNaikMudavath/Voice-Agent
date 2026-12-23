import type { Scenario } from '../types/receptionist';

export const KAI_AVATAR_URL =
  '/src/assets/images/kai_concierge_avatar_1797960334834.jpg';

export const VILLA_PREVIEW_URL =
  '/src/assets/images/kaimana_villa_preview_1797960335308.jpg';

export const SCENARIOS: Scenario[] = [
  {
    id: 'arrival',
    title: 'Early Check-In',
    badgeLabel: 'Villa Arrival',
    subtitle: 'Pre-arrival greeting, luggage hold, and suite readiness.',
    icon: 'luggage',
    guestName: 'Guest · Villa 14',
    villaLabel: 'Oceanfront Villa 14 at Kaimana Beach Resort',
    dates: 'Dec 22 – Dec 26',
    status: 'Inspected · Ready',
    actions: [
      'Verified Oceanfront Villa 14 readiness for 11:30 AM',
      'Assigned luggage hold tag #408 at bell desk',
    ],
    initialMessages: [
      {
        id: 'arrival-init-1',
        sender: 'kai',
        time: '00:02',
        text: 'Aloha and welcome to Kaimana Beach Resort! I’m Kai at the front desk. May I know your name and how I can assist with your arrival today?',
      },
    ],
    prompts: [
      {
        id: 'arrival-p1',
        label: 'Can we check in early at 11:30 AM?',
        reply:
          'I’ve just checked Oceanfront Villa 14 for you—it’s freshly inspected and ready now. May I have your name so we can have chilled hibiscus tea waiting for you?',
        action: 'Early check-in confirmed for 11:30 AM',
        scenarioStatus: 'Early Check-In Ready',
        booking: {
          title: 'Early Check-In',
          location: 'Oceanfront Villa 14',
          time: '11:30 AM today',
          note: 'Chilled hibiscus tea welcome setup',
          price: 0,
        },
      },
      {
        id: 'arrival-p2',
        label: 'Please hold our bags until sunset.',
        reply:
          'Of course. I’ve logged a complimentary bell-desk hold under tag #408 and sent your digital key to your phone for whenever you’re ready.',
        action: 'Digital mobile key dispatched via SMS',
        scenarioStatus: 'Bags Held · Key Sent',
        booking: {
          title: 'Bell Desk Luggage Hold',
          location: 'Tag #408 · Main Lobby',
          time: 'Until 6:18 PM sunset',
          note: 'Digital mobile key sent via SMS',
          price: 0,
        },
      },
    ],
  },
  {
    id: 'cabana',
    title: 'Cabana & Snorkel',
    badgeLabel: 'Cabana',
    subtitle: 'South Cove cabana, reef gear, and towel service.',
    icon: 'umbrella',
    guestName: 'Guest · Villa 08',
    villaLabel: 'Oceanfront Villa 08 at Kaimana Beach Resort',
    dates: 'Dec 21 – Dec 25',
    status: 'In-House Guest',
    actions: [
      'Checked South Cove cabana availability for tomorrow',
      'Confirmed 2 sets of reef-safe snorkel gear',
    ],
    initialMessages: [
      {
        id: 'cabana-init-1',
        sender: 'kai',
        time: '00:02',
        text: 'Aloha! Kai here at the Kaimana concierge desk. Who am I speaking with today, and would you like to reserve a beachfront cabana or activity?',
      },
    ],
    prompts: [
      {
        id: 'cabana-p1',
        label: 'Book a South Cove cabana for tomorrow at 10 AM.',
        reply:
          'I’ve reserved Cabana 3 at South Cove for 10:00 AM tomorrow, complete with chilled towels and two sets of snorkel gear.',
        action: 'Reserved South Cove Cabana #3 · 10:00 AM',
        scenarioStatus: 'Cabana Reserved',
        booking: {
          title: 'South Cove Cabana #3',
          location: 'Beach Club',
          time: '10:00 AM tomorrow',
          note: 'Chilled towels & 2 snorkel sets included',
          price: 185,
        },
      },
      {
        id: 'cabana-p2',
        label: 'Can you add fresh pineapple & sparkling water?',
        reply:
          'Done—I’ve added a tropical fruit platter and chilled sparkling water to your cabana setup, billed to Villa 08.',
        action: 'Added refreshment tray to Villa 08 folio',
        booking: {
          title: 'Refreshment Tray',
          location: 'South Cove Cabana #3',
          time: '10:00 AM tomorrow',
          note: 'Fresh pineapple & chilled sparkling water',
          price: 45,
        },
      },
    ],
  },
  {
    id: 'dining',
    title: 'Sunset Dining',
    badgeLabel: 'Sunset Dining',
    subtitle: 'Private terrace dinner, dietary note, and wine pairing.',
    icon: 'utensils',
    guestName: 'Guest · Villa 21',
    villaLabel: 'Oceanfront Villa 21 at Kaimana Beach Resort',
    dates: 'Dec 20 – Dec 24',
    status: 'VIP Anniversary',
    actions: [
      'Opened private dining kitchen ticket for 6:30 PM',
      'Flagged shellfish allergy on guest profile',
    ],
    initialMessages: [
      {
        id: 'dining-init-1',
        sender: 'kai',
        time: '00:02',
        text: 'Good afternoon! Kai speaking from Kaimana Guest Services. May I know your name, and are you planning dinner on your terrace this evening?',
      },
    ],
    prompts: [
      {
        id: 'dining-p1',
        label: 'Set up sunset dinner for two at 6:30 PM.',
        reply:
          'Lovely choice—sunset is at 6:18 PM tonight. I’ve scheduled private terrace service for 6:30 PM at Villa 21 with your shellfish allergy noted for the chef.',
        action: 'Scheduled In-Villa Dining · 6:30 PM',
        scenarioStatus: 'Dining Scheduled',
        booking: {
          title: 'Private Terrace Dinner',
          location: 'Oceanfront Villa 21',
          time: '6:30 PM tonight',
          note: 'Table for 2 · Shellfish allergy flagged',
          price: 240,
        },
      },
      {
        id: 'dining-p2',
        label: 'Recommend a crisp white wine pairing.',
        reply:
          'Our sommelier recommends the chilled Marlborough Sauvignon Blanc—I’ll have a bottle decanted and brought up 15 minutes before dinner.',
        action: 'Sommelier pairing added to dining order',
        booking: {
          title: 'Sommelier Wine Pairing',
          location: 'Oceanfront Villa 21',
          time: '6:15 PM tonight',
          note: 'Chilled Marlborough Sauvignon Blanc',
          price: 95,
        },
      },
    ],
  },
  {
    id: 'checkout',
    title: 'Late Departure',
    badgeLabel: 'Late Departure',
    subtitle: '4:00 PM checkout extension and airport transfer.',
    icon: 'plane-takeoff',
    guestName: 'Guest · Villa 05',
    villaLabel: 'Oceanfront Villa 05 at Kaimana Beach Resort',
    dates: 'Dec 18 – Dec 22',
    status: 'Departing Today',
    actions: [
      'Reviewed evening flight schedule (7:45 PM)',
      'Verified Departure Lounge shower suite opening',
    ],
    initialMessages: [
      {
        id: 'checkout-init-1',
        sender: 'kai',
        time: '00:02',
        text: 'Aloha! Kai here at reception. May I know your name so I can help make your final afternoon at Kaimana effortless?',
      },
    ],
    prompts: [
      {
        id: 'checkout-p1',
        label: 'Can we extend checkout until 4:00 PM?',
        reply:
          'I’ve extended your checkout for Villa 05 to 2:00 PM complimentary, and reserved our private Departure Lounge shower suite for you from 2:00 PM to 4:30 PM.',
        action: 'Extended checkout to 2:00 PM + Lounge reserved',
        scenarioStatus: 'Extended · 2:00 PM',
        booking: {
          title: 'Late Checkout & Lounge',
          location: 'Villa 05 & Departure Lounge',
          time: '2:00 PM – 4:30 PM',
          note: 'Complimentary extension + shower suite',
          price: 0,
        },
      },
      {
        id: 'checkout-p2',
        label: 'Book our private SUV to the airport at 5:00 PM.',
        reply:
          'Your private SUV transfer is confirmed for 5:00 PM at the main porte-cochère, and I’ve emailed your itemized resort folio.',
        action: 'Airport SUV transfer booked · 5:00 PM',
        scenarioStatus: 'Transfer · 5:00 PM',
        booking: {
          title: 'Private Airport SUV',
          location: 'Main Porte-Cochère',
          time: '5:00 PM today',
          note: 'Itemized folio emailed to guest',
          price: 140,
        },
      },
    ],
  },
];
