import type { Ionicons } from '@expo/vector-icons';

import type { TopicId } from './palette';

type IconName = keyof typeof Ionicons.glyphMap;

/** Ionicons stand-ins for the web's lucide topic icons (`src/lib/gloss/topic-icons.ts`). */
const TOPIC_ICONS: Record<string, IconName> = {
  technology: 'hardware-chip-outline',
  science: 'flask-outline',
  business: 'briefcase-outline',
  finance: 'cash-outline',
  politics: 'megaphone-outline',
  health: 'pulse-outline',
  culture: 'color-palette-outline',
  history: 'hourglass-outline',
  design: 'brush-outline',
  education: 'school-outline',
  travel: 'airplane-outline',
  food: 'restaurant-outline',
  sports: 'trophy-outline',
  opinion: 'chatbox-ellipses-outline',
  other: 'shapes-outline',
  unsorted: 'file-tray-outline',
};

/** Category icon, or a plain tag for free-form tags. */
export function topicIcon(topic: TopicId): IconName {
  return Object.hasOwn(TOPIC_ICONS, topic) ? TOPIC_ICONS[topic]! : 'pricetag-outline';
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function minutesLabel(min: number): string {
  if (min < 60) return `${Math.max(1, min)} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
