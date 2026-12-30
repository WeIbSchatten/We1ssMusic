import type { Region } from '@/data/types';

/** Addresses are set when the app is built; without them it talks to a server on this computer. */
const local = 'http://localhost:8080';
export const SERVERS: Record<Region, string> = {
  eu: process.env.EXPO_PUBLIC_SERVER_EU || local,
  ru: process.env.EXPO_PUBLIC_SERVER_RU || process.env.EXPO_PUBLIC_SERVER_EU || local,
};
export const SITE = process.env.EXPO_PUBLIC_SITE || 'https://music.example.com';
export const socket = (base: string) => base.replace(/^http/, 'ws') + '/v1/live';
/** A Circle code begins with the letter of its region. */
export const regionOfCode = (code: string): Region => (code.trim().toUpperCase().startsWith('R') ? 'ru' : 'eu');
