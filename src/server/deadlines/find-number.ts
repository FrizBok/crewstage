export type FoundNumber = { index: number } | { problem: 'empty' | 'unknown' | 'ambiguous' };

/** Findet ein Gerät über seine ganze Nummer oder nur die Zahl am Ende: 12 meint ABC-K-00012. */
export function findNumber(text: string, numbers: string[]): FoundNumber {
  const wanted = text.trim().toLowerCase();
  if (!wanted) return { problem: 'empty' };
  const exact = numbers.findIndex((one) => one.toLowerCase() === wanted);
  if (exact >= 0) return { index: exact };
  const digits = /^(?:nr\.?\s*)?(\d{1,9})$/.exec(wanted)?.[1];
  if (!digits) return { problem: 'unknown' };
  const matching = numbers.flatMap((one, index) => {
    const last = /\d+$/.exec(one)?.[0];
    return last && Number(last) === Number(digits) ? [index] : [];
  });
  if (matching.length > 1) return { problem: 'ambiguous' };
  return matching.length === 1 ? { index: matching[0]! } : { problem: 'unknown' };
}
