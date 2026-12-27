import { describe, expect, it } from 'vitest';
import { logoInk, textInk } from '../src/app/(app)/lager/etiketten/ink.ts';

const clear = [0, 0, 0, 0];
const white = [255, 255, 255, 255];
const black = [0, 0, 0, 255];
const cyan = [34, 211, 238, 255];
const navy = [10, 20, 40, 255];

describe('Etiketten in Schwarz und Weiß', () => {
  it('druckt dunkle Schrift und lässt das Papier frei', () => {
    expect(textInk([white, black, [120, 120, 120, 255], [220, 220, 220, 255]].flat())).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it('druckt ein helles Logo auf durchsichtigem Grund als Form', () => {
    expect(logoInk([clear, white, cyan, clear].flat())).toEqual([false, true, true, false]);
  });

  it('druckt ein dunkles Logo, wie es ist', () => {
    expect(logoInk([clear, navy, white, navy].flat())).toEqual([false, true, false, true]);
    expect(logoInk([white, navy, white, white].flat())).toEqual([false, true, false, false]);
  });

  it('lässt das Zeichen auf dunkler Fläche weiß', () => {
    expect(logoInk([navy, cyan, navy, navy].flat())).toEqual([true, false, true, true]);
  });
});
