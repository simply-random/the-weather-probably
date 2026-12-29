import { MODELS } from './types';

export type LiveKind = 'radar' | 'satellite';

/** What the user last picked on the map, restored on the next visit. */
export interface Choices {
  /** null until the user picks one, so the default can follow the place. */
  model: string | null;
  layer: string;
  liveRadar: boolean;
  /** What Live shows. */
  liveKind: LiveKind;
  /** The saved places are open beside the map, on screens with room for that. */
  savedList: boolean;
}

const CHOICES_KEY = 'twp.choices.v1';
const DEFAULT_CHOICES: Choices = { model: null, layer: 'temp2m', liveRadar: false, liveKind: 'radar', savedList: false };

export function loadChoices(): Choices {
  try {
    const saved = JSON.parse(window.localStorage.getItem(CHOICES_KEY) ?? '{}') as Partial<Choices>;
    return {
      model: MODELS.some((m) => m.id === saved.model) ? saved.model! : DEFAULT_CHOICES.model,
      // One the model doesn't have is replaced once its run has loaded
      layer: typeof saved.layer === 'string' ? saved.layer : DEFAULT_CHOICES.layer,
      liveRadar: saved.liveRadar === true,
      liveKind: saved.liveKind === 'satellite' ? 'satellite' : 'radar',
      savedList: saved.savedList === true,
    };
  } catch {
    return DEFAULT_CHOICES;
  }
}

export function saveChoices(choices: Choices): void {
  try {
    window.localStorage.setItem(CHOICES_KEY, JSON.stringify(choices));
  } catch {
    // ignore storage quota or privacy-mode errors
  }
}
