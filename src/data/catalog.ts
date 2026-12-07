import type { EqPreset } from '@/types/music';

export const EQ_PRESETS: EqPreset[] = [
  {
    id: 'flat',
    name: 'Studio Flat',
    subtitle: 'Pure uncolored reference',
    bands: [0, 0, 0, 0, 0],
  },
  {
    id: 'bass',
    name: 'Deep Bass',
    subtitle: 'Sub-low weight & punch',
    bands: [7, 5, 1, -1, 2],
  },
  {
    id: 'vocal',
    name: 'Crystal Vocal',
    subtitle: 'Forward mids & air',
    bands: [-2, 1, 5, 4, 2],
  },
  {
    id: 'club',
    name: 'Club Night',
    subtitle: 'V-shaped energy lift',
    bands: [6, 3, -2, 4, 6],
  },
  {
    id: 'night',
    name: 'Late Night',
    subtitle: 'Warm highs, gentle lows',
    bands: [3, 2, 0, -2, -3],
  },
  {
    id: 'electronic',
    name: 'Electronic',
    subtitle: 'Tight sub & crisp sparkle',
    bands: [5, 2, -1, 3, 5],
  },
];

export const DEVICE_COLOR_PALETTES: [string, string][] = [
  ['#1ED760', '#0D5C2B'],
  ['#7B2CBF', '#3A0CA3'],
  ['#0096C7', '#023E8A'],
  ['#D90467', '#6B0F49'],
  ['#C84B31', '#5C2018'],
  ['#4D7EA8', '#1D3557'],
  ['#2D6A4F', '#081C15'],
  ['#BC6C25', '#5C341F'],
];
