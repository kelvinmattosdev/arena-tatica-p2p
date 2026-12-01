export const VERSION = 1;
export const MAX_SIGNAL_BYTES = 65_536;
export const MAX_GAME_BYTES = 32_768;
export type Profile = { name: string; color: string };
export type RoomState = 'waiting' | 'running' | 'full';
export type Room = {
  id: string;
  name: string;
  capacity: number;
  hostId: string;
  hostName: string;
  players: number;
  reserved: number;
  state: RoomState;
};
export type Reservation = { peerId: string; token: string; profile: Profile };
export type Departure = { peerId: string; token: string; reason: string };
export type Signal = {
  peerId: string;
  token: string;
  signal: { description: RTCSessionDescriptionInit } | { candidate: RTCIceCandidateInit };
};
export type Admission = { room: Room; playerId: string; token: string };

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function cleanText(value: unknown, min: number, max: number): string | undefined {
  if (typeof value !== 'string') return;
  const text = value.trim();
  if (text.length >= min && text.length <= max && !/[\u0000-\u001f\u007f]/u.test(text)) return text;
}

export function profileFrom(value: unknown): Profile | undefined {
  if (!record(value)) return;
  const name = cleanText(value.name, 3, 20);
  const color = value.color;
  if (name && typeof color === 'string' && /^#[\da-f]{6}$/i.test(color)) return { name, color };
}

export function signalFrom(value: unknown): Signal['signal'] | undefined {
  if (!record(value)) return;
  if ('description' in value) {
    const { description } = value;
    if ('candidate' in value || !record(description)) return;
    const { type, sdp } = description;
    if ((type === 'offer' || type === 'answer') && typeof sdp === 'string' && sdp.length < 56_000) {
      return { description: { type, sdp } };
    }
    return;
  }
  if (!record(value.candidate)) return;
  const { candidate, sdpMid, sdpMLineIndex, usernameFragment } = value.candidate;
  if (typeof candidate === 'string' && candidate.length < 2048
    && (sdpMid == null || typeof sdpMid === 'string' && sdpMid.length < 128)
    && (sdpMLineIndex == null || typeof sdpMLineIndex === 'number'
      && Number.isInteger(sdpMLineIndex) && sdpMLineIndex >= 0 && sdpMLineIndex < 64)
    && (usernameFragment == null || typeof usernameFragment === 'string' && usernameFragment.length < 256)) {
    return { candidate: { candidate, sdpMid, sdpMLineIndex, usernameFragment } };
  }
}
