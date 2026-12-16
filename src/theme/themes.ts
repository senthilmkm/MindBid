export type ThemeId =
  | 'midnight'
  | 'paper'
  | 'neon'
  | 'emerald'
  | 'crimson'
  | 'monochrome';

export interface AppTheme {
  id: ThemeId;
  name: string;
  premium: boolean;
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  text: string;
  textMuted: string;
  p1: string;
  p1Text: string;
  p2: string;
  p2Text: string;
  tieBg: string;
  tieText: string;
  activeBid: string;
  surge: string;
  success: string;
  warning: string;
  danger: string;
}

export const THEMES: Record<ThemeId, AppTheme> = {
  midnight: {
    id: 'midnight',
    name: 'Midnight',
    premium: false,
    isDark: true,
    bg: '#0B0F19',
    surface: '#141B2D',
    surfaceElevated: '#1C2540',
    border: '#253252',
    text: '#F8FAFC',
    textMuted: '#94A3B8',
    p1: '#38BDF8',
    p1Text: '#04121D',
    p2: '#FB7185',
    p2Text: '#FFFFFF',
    tieBg: '#1E293B',
    tieText: '#64748B',
    activeBid: '#FBBF24',
    surge: '#34D399',
    success: '#22C55E',
    warning: '#F59E0B',
    danger: '#EF4444',
  },
  paper: {
    id: 'paper',
    name: 'Clean Paper',
    premium: false,
    isDark: false,
    bg: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceElevated: '#F1F5F9',
    border: '#CBD5E1',
    text: '#0F172A',
    textMuted: '#64748B',
    p1: '#0284C7',
    p1Text: '#FFFFFF',
    p2: '#E11D48',
    p2Text: '#FFFFFF',
    tieBg: '#E2E8F0',
    tieText: '#64748B',
    activeBid: '#D97706',
    surge: '#059669',
    success: '#16A34A',
    warning: '#D97706',
    danger: '#DC2626',
  },
  neon: {
    id: 'neon',
    name: 'Neon Pulse',
    premium: true,
    isDark: true,
    bg: '#090514',
    surface: '#140B29',
    surfaceElevated: '#1F113D',
    border: '#321D63',
    text: '#F5F3FF',
    textMuted: '#A78BFA',
    p1: '#22D3EE',
    p1Text: '#041218',
    p2: '#F472B6',
    p2Text: '#1A0410',
    tieBg: '#231642',
    tieText: '#7C65B8',
    activeBid: '#FDE047',
    surge: '#4ADE80',
    success: '#4ADE80',
    warning: '#FACC15',
    danger: '#FB7185',
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald Vault',
    premium: true,
    isDark: true,
    bg: '#061310',
    surface: '#0C211C',
    surfaceElevated: '#13312A',
    border: '#1F4B40',
    text: '#ECFDF5',
    textMuted: '#6EE7B7',
    p1: '#10B981',
    p1Text: '#031710',
    p2: '#F59E0B',
    p2Text: '#1C1102',
    tieBg: '#122B24',
    tieText: '#4B7B6E',
    activeBid: '#FDE047',
    surge: '#38BDF8',
    success: '#34D399',
    warning: '#FBBF24',
    danger: '#F87171',
  },
  crimson: {
    id: 'crimson',
    name: 'Crimson Arena',
    premium: true,
    isDark: true,
    bg: '#14090C',
    surface: '#241016',
    surfaceElevated: '#331720',
    border: '#522533',
    text: '#FFF1F2',
    textMuted: '#FDA4AF',
    p1: '#FBBF24',
    p1Text: '#1F1402',
    p2: '#F43F5E',
    p2Text: '#FFFFFF',
    tieBg: '#2E161E',
    tieText: '#8C5262',
    activeBid: '#38BDF8',
    surge: '#34D399',
    success: '#4ADE80',
    warning: '#FBBF24',
    danger: '#FB7185',
  },
  monochrome: {
    id: 'monochrome',
    name: 'Obsidian Mono',
    premium: true,
    isDark: true,
    bg: '#09090B',
    surface: '#18181B',
    surfaceElevated: '#27272A',
    border: '#3F3F46',
    text: '#FAFAFA',
    textMuted: '#A1A1AA',
    p1: '#FAFAFA',
    p1Text: '#09090B',
    p2: '#71717A',
    p2Text: '#FAFAFA',
    tieBg: '#27272A',
    tieText: '#71717A',
    activeBid: '#F59E0B',
    surge: '#10B981',
    success: '#22C55E',
    warning: '#F59E0B',
    danger: '#EF4444',
  },
};

export const THEME_LIST: AppTheme[] = Object.values(THEMES);
