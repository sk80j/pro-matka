import { EventEmitter } from 'node:events';
import type { PublicAppearanceConfig } from '../src/shared/appearanceCatalog.ts';

export interface LiveResultUpdateEvent {
  resultId: number;
  marketId: number;
  marketName: string;
  isStarline: boolean;
  resultDate: string;
  openPana: string | null;
  closePana: string | null;
  resultDisplay: string;
  publishedAt: string;
}

const emitter = new EventEmitter();
emitter.setMaxListeners(500);

export function emitLiveResultUpdate(payload: Omit<LiveResultUpdateEvent, 'publishedAt'> & { publishedAt?: string }) {
  const event: LiveResultUpdateEvent = {
    ...payload,
    publishedAt: payload.publishedAt || new Date().toISOString(),
  };
  emitter.emit('result_update', event);
}

export function subscribeLiveResultUpdates(listener: (event: LiveResultUpdateEvent) => void): () => void {
  emitter.on('result_update', listener);
  return () => {
    emitter.off('result_update', listener);
  };
}

export function emitAppearanceUpdate(appearance: PublicAppearanceConfig) {
  emitter.emit('appearance_update', appearance);
}

export function subscribeAppearanceUpdates(
  listener: (appearance: PublicAppearanceConfig) => void
): () => void {
  emitter.on('appearance_update', listener);
  return () => {
    emitter.off('appearance_update', listener);
  };
}
