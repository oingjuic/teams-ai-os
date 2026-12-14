export type TeamsThemeMode = 'light' | 'dark' | 'contrast';

export interface ActivityCardItem {
  id: string;
  timestamp: string;
  actor: string;
  cardTitle: string;
  cardSubtitle: string;
  badgeText: string;
  badgeColor: 'brand' | 'success' | 'warning' | 'danger' | 'informative';
  facts: Array<{ label: string; value: string }>;
}
