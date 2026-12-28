import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { withResolution } from '../src/app/(app)/lager/etiketten/png.ts';

const picture = () =>
  sharp({ create: { width: 591, height: 354, channels: 3, background: 'white' } })
    .png()
    .toBuffer();

describe('PNG eines Etiketts', () => {
  it.each([203, 300])('nennt seine %i dpi und bleibt sonst gleich', async (dpi) => {
    const plain = await picture();
    const marked = Buffer.from(withResolution(plain, dpi));
    const { density, width, height } = await sharp(marked).metadata();
    expect([density, width, height]).toEqual([dpi, 591, 354]);
    expect(await sharp(marked).raw().toBuffer()).toEqual(await sharp(plain).raw().toBuffer());
  });

  it('ersetzt eine Angabe, die schon darin steht', async () => {
    const twice = withResolution(withResolution(await picture(), 72), 300);
    expect((await sharp(Buffer.from(twice)).metadata()).density).toBe(300);
    expect(Buffer.from(twice).toString('latin1').split('pHYs')).toHaveLength(2);
  });
});
