export const collectionIconPaths = {
  Folder: 'M3 6Q3 4 5 4H10L12 7H19Q21 7 21 9V18Q21 20 19 20H5Q3 20 3 18Z',
  Box: 'M12 2 22 7 12 12 2 7ZM2 7V17L12 22 22 17V7M12 12V22M7 4.5 17 9.5',
  Card: 'M4 5H20Q22 5 22 7V17Q22 19 20 19H4Q2 19 2 17V7Q2 5 4 5ZM2 10H22M6 15H10',
  Key: 'M14 13a6 6 0 1 0-3-3L2 19V22H6V19H9V16H11ZM17 7h.1',
  Users: 'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 21V19Q2 15 7 15H13Q18 15 18 19V21M18 5Q24 8 18 11M20 15Q23 16 22 21',
  Chart: 'M3 3V21H22M8 16V10M13 16V5M18 16V12',
  Cart: 'M2 3H5L8 16H19L22 7H6M10 20a1 1 0 1 1-2 0 1 1 0 1 1 2 0M20 20a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  Shield: 'M12 2Q16 5 21 5V11Q21 18 12 22Q3 18 3 11V5Q8 5 12 2ZM8 12 11 15 16 9',
  Database: 'M21 6A9 3.5 0 1 1 3 6A9 3.5 0 1 1 21 6M3 6V18A9 3.5 0 0 0 21 18V6M3 12A9 3.5 0 0 0 21 12',
  Cloud: 'M7 19A5 5 0 1 1 7 9A7 7 0 0 1 20 11A4 4 0 0 1 19 19Z',
  Globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12H22M12 2Q3 12 12 22Q21 12 12 2Z',
  Server: 'M3 4H21V10H3ZM3 14H21V20H3ZM7 7H8M7 17H8',
  Bolt: 'M14 2 4 14H11L10 22 20 10H13Z',
  Flask: 'M8 3H16M10 3V10L4 19Q3 21 5 21H19Q21 21 20 19L14 10V3M8 14H16',
  Code: 'M7 7 2 12 7 17M17 7 22 12 17 17M14 4 10 20',
  Terminal: 'M3 5 10 12 3 19M13 19H21',
  Mail: 'M2 5H22V19H2ZM2 6 12 13 22 6',
  Chat: 'M3 5Q3 3 5 3H19Q21 3 21 5V16Q21 18 19 18H9L3 22ZM7 8H17M7 13H13',
  Bell: 'M3 18H21Q18 16 18 10A6 6 0 0 0 6 10Q6 16 3 18ZM10 21Q12 23 14 21M12 2V4',
  Layers: 'M12 2 22 7 12 12 2 7ZM2 12 12 17 22 12M2 17 12 22 22 17',
  Tag: 'M3 3H12L22 13 13 22 3 12ZM9 8A1 1 0 1 1 7 8 1 1 0 1 1 9 8',
  Heart: 'M12 21 4 13C-3 5 7 0 12 7 17 0 27 5 20 13Z',
  Star: 'M12 2 15 9 22 9 17 14 18 21 12 18 6 21 7 14 2 9 9 9Z',
  Lock: 'M5 10H19V21H5ZM8 10V7A4 4 0 1 1 16 7V10',
} as const;

export const collectionIconColors = {
  default: 'var(--text-2)',
  red: 'var(--collection-red)',
  orange: 'var(--collection-orange)',
  amber: 'var(--collection-amber)',
  green: 'var(--collection-green)',
  teal: 'var(--collection-teal)',
  blue: 'var(--collection-blue)',
  purple: 'var(--collection-purple)',
  pink: 'var(--collection-pink)',
} as const;

export type CollectionAppearance = { icon: keyof typeof collectionIconPaths; color: keyof typeof collectionIconColors };
export const defaultAppearance: CollectionAppearance = { icon: 'Folder', color: 'default' };

export function isCustomAppearance(value: unknown): value is CollectionAppearance {
  if (!value || typeof value !== 'object' || !('icon' in value) || !('color' in value)) return false;
  return typeof value.icon === 'string' && Object.hasOwn(collectionIconPaths, value.icon)
    && typeof value.color === 'string' && Object.hasOwn(collectionIconColors, value.color)
    && (value.icon !== defaultAppearance.icon || value.color !== defaultAppearance.color);
}
