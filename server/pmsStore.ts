import fs from 'fs';
import path from 'path';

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

export interface PersistedPmsRecord {
  id: string;
  guestName: string;
  title: string;
  location: string;
  time: string;
  price?: number;
  status: 'confirmed' | 'cancelled';
  slotId?: string;
  updatedAt: string;
}

export interface PmsDatabase {
  updatedAt: string;
  slots: InventorySlot[];
  reservations: PersistedPmsRecord[];
}

function buildSeedDatabase(): PmsDatabase {
  return {
    updatedAt: new Date().toISOString(),
    slots: [
      // Oceanfront Spa
      {
        id: 'spa-1100',
        category: 'spa',
        label: 'Lomilomi Massage',
        timeOrUnit: '11:00 AM',
        price: 195,
        status: 'open',
      },
      {
        id: 'spa-1300',
        category: 'spa',
        label: 'Lomilomi Massage',
        timeOrUnit: '1:00 PM',
        price: 195,
        status: 'booked',
        bookedBy: 'Villa 12 Guest',
      },
      {
        id: 'spa-1430',
        category: 'spa',
        label: 'Lomilomi Massage',
        timeOrUnit: '2:30 PM',
        price: 195,
        status: 'open',
      },
      {
        id: 'spa-1615',
        category: 'spa',
        label: 'Lomilomi Massage',
        timeOrUnit: '4:15 PM',
        price: 195,
        status: 'open',
      },
      // South Cove Cabanas
      {
        id: 'cabana-1',
        category: 'cabana',
        label: 'South Cove Cabana',
        timeOrUnit: 'Cabana #1',
        price: 185,
        status: 'booked',
        bookedBy: 'Villa 03 Guest',
      },
      {
        id: 'cabana-2',
        category: 'cabana',
        label: 'South Cove Cabana',
        timeOrUnit: 'Cabana #2',
        price: 185,
        status: 'booked',
        bookedBy: 'Villa 19 Guest',
      },
      {
        id: 'cabana-3',
        category: 'cabana',
        label: 'South Cove Cabana',
        timeOrUnit: 'Cabana #3',
        price: 185,
        status: 'open',
      },
      {
        id: 'cabana-4',
        category: 'cabana',
        label: 'South Cove Cabana',
        timeOrUnit: 'Cabana #4',
        price: 185,
        status: 'open',
      },
      // Private Terrace Dining
      {
        id: 'dining-1800',
        category: 'dining',
        label: 'Terrace Dinner',
        timeOrUnit: '6:00 PM',
        price: 240,
        status: 'booked',
        bookedBy: 'Villa 09 Guest',
      },
      {
        id: 'dining-1830',
        category: 'dining',
        label: 'Terrace Dinner',
        timeOrUnit: '6:30 PM',
        price: 240,
        status: 'open',
      },
      {
        id: 'dining-1930',
        category: 'dining',
        label: 'Terrace Dinner',
        timeOrUnit: '7:30 PM',
        price: 240,
        status: 'open',
      },
      // Airport SUV Transfers
      {
        id: 'transfer-1400',
        category: 'transfer',
        label: 'Airport SUV',
        timeOrUnit: '2:00 PM',
        price: 140,
        status: 'open',
      },
      {
        id: 'transfer-1700',
        category: 'transfer',
        label: 'Airport SUV',
        timeOrUnit: '5:00 PM',
        price: 140,
        status: 'open',
      },
      {
        id: 'transfer-1830',
        category: 'transfer',
        label: 'Airport SUV',
        timeOrUnit: '6:30 PM',
        price: 140,
        status: 'booked',
        bookedBy: 'Villa 02 Guest',
      },
    ],
    reservations: [],
  };
}

export class PmsStore {
  private readonly dbFile: string;
  private db: PmsDatabase;

  constructor(baseDir: string) {
    const dataDir = path.join(baseDir, 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    this.dbFile = path.join(dataDir, 'pms-db.json');
    this.db = this.loadOrSeed();
  }

  private loadOrSeed(): PmsDatabase {
    try {
      if (fs.existsSync(this.dbFile)) {
        const raw = fs.readFileSync(this.dbFile, 'utf-8');
        const parsed = JSON.parse(raw) as PmsDatabase;
        if (Array.isArray(parsed.slots) && Array.isArray(parsed.reservations)) {
          return parsed;
        }
      }
    } catch {
      // Corrupt or unreadable file — fall back to fresh seed
    }
    const seed = buildSeedDatabase();
    this.persist(seed);
    return seed;
  }

  private persist(next: PmsDatabase): void {
    next.updatedAt = new Date().toISOString();
    this.db = next;
    try {
      fs.writeFileSync(this.dbFile, JSON.stringify(next, null, 2), 'utf-8');
    } catch (err) {
      console.error('[PmsStore] failed to persist database:', err);
    }
  }

  public getSnapshot(): PmsDatabase {
    return this.db;
  }

  public reset(): PmsDatabase {
    const seed = buildSeedDatabase();
    this.persist(seed);
    return seed;
  }

  public formatInventoryForPrompt(): string {
    const groups: Record<InventoryCategory, string> = {
      spa: 'Oceanfront Spa (Lomilomi Massage, $195)',
      cabana: 'South Cove Cabanas ($185/day)',
      dining: 'Private Terrace Dining ($240)',
      transfer: 'Private Airport SUV Transfers ($140)',
    };

    const sections: string[] = [];
    (Object.keys(groups) as InventoryCategory[]).forEach((cat) => {
      const items = this.db.slots.filter((s) => s.category === cat);
      const openList = items
        .filter((s) => s.status === 'open')
        .map((s) => s.timeOrUnit)
        .join(', ');
      const bookedList = items
        .filter((s) => s.status === 'booked')
        .map((s) => `${s.timeOrUnit} (${s.bookedBy || 'booked'})`)
        .join(', ');
      sections.push(
        `- ${groups[cat]}: OPEN [${openList || 'None'}] | BOOKED [${bookedList || 'None'}]`
      );
    });

    return sections.join('\n');
  }

  private matchSlot(title: string, time: string): InventorySlot | undefined {
    const hay = `${title} ${time}`.toLowerCase();

    let category: InventoryCategory | null = null;
    if (/massage|spa|lomilomi/.test(hay)) category = 'spa';
    else if (/cabana/.test(hay)) category = 'cabana';
    else if (/dinner|dining|terrace/.test(hay)) category = 'dining';
    else if (/suv|airport|transfer/.test(hay)) category = 'transfer';

    if (!category) return undefined;

    const categorySlots = this.db.slots.filter((s) => s.category === category);
    const exactMatch = categorySlots.find((s) =>
      hay.includes(s.timeOrUnit.toLowerCase()) ||
      hay.includes(s.timeOrUnit.toLowerCase().replace(/\s+/g, '')) ||
      (category === 'cabana' && hay.includes(s.timeOrUnit.replace('#', '').toLowerCase()))
    );
    return exactMatch;
  }

  public recordBooking(input: {
    id?: string;
    guestName: string;
    title: string;
    location: string;
    time: string;
    price?: number;
  }): { record: PersistedPmsRecord; conflict?: string } {
    const id = input.id || `pms-${Date.now()}`;
    const slot = this.matchSlot(input.title, `${input.location} ${input.time}`);
    let conflict: string | undefined;

    if (slot) {
      if (slot.status === 'booked' && slot.bookedBy !== input.guestName) {
        const alternatives = this.db.slots
          .filter((s) => s.category === slot.category && s.status === 'open')
          .map((s) => s.timeOrUnit);
        conflict = `${slot.label} (${slot.timeOrUnit}) is already reserved by ${
          slot.bookedBy || 'another guest'
        }.${alternatives.length ? ` Open alternatives: ${alternatives.join(', ')}.` : ''}`;
      } else {
        slot.status = 'booked';
        slot.bookedBy = input.guestName;
      }
    }

    const record: PersistedPmsRecord = {
      id,
      guestName: input.guestName,
      title: input.title,
      location: input.location,
      time: input.time,
      price: input.price,
      status: 'confirmed',
      slotId: slot?.id,
      updatedAt: new Date().toISOString(),
    };

    const existingIdx = this.db.reservations.findIndex((r) => r.id === id);
    if (existingIdx >= 0) {
      this.db.reservations[existingIdx] = record;
    } else {
      this.db.reservations.unshift(record);
    }

    this.persist(this.db);
    return { record, conflict };
  }

  public mutateBooking(
    idOrTitle: string,
    updates: {
      operation: 'update' | 'cancel' | 'restore';
      time?: string;
      price?: number;
      guestName?: string;
    }
  ): PersistedPmsRecord | null {
    const needle = idOrTitle.toLowerCase();
    const record = this.db.reservations.find(
      (r) => r.id === idOrTitle || r.title.toLowerCase().includes(needle)
    );
    if (!record) return null;

    if (record.slotId) {
      const prevSlot = this.db.slots.find((s) => s.id === record.slotId);
      if (prevSlot) {
        if (updates.operation === 'cancel') {
          prevSlot.status = 'open';
          delete prevSlot.bookedBy;
        } else if (updates.operation === 'restore') {
          prevSlot.status = 'booked';
          prevSlot.bookedBy = updates.guestName || record.guestName;
        } else if (updates.time && updates.time !== record.time) {
          const nextSlot = this.matchSlot(record.title, updates.time);
          if (nextSlot && nextSlot.id !== prevSlot.id && nextSlot.status === 'open') {
            prevSlot.status = 'open';
            delete prevSlot.bookedBy;
            nextSlot.status = 'booked';
            nextSlot.bookedBy = updates.guestName || record.guestName;
            record.slotId = nextSlot.id;
          }
        }
      }
    }

    if (updates.operation === 'cancel') {
      record.status = 'cancelled';
    } else if (updates.operation === 'restore') {
      record.status = 'confirmed';
    } else {
      record.status = 'confirmed';
      if (updates.time) record.time = updates.time;
      if (typeof updates.price === 'number') record.price = updates.price;
    }
    record.updatedAt = new Date().toISOString();

    this.persist(this.db);
    return record;
  }
}
