import type { Mark, Pages } from '../server/documents/paper.ts';
import { pageHeight, pageWidth } from '../server/documents/paper.ts';

/** Zeichnet die Seiten eines Belegs genau so, wie sie im PDF stehen. */
export function Paper({ pages: { pages, font, logo }, label }: { pages: Pages; label: string }) {
  return (
    <div className="doc-paper">
      {pages.map((marks, i) => (
        <svg
          key={i}
          viewBox={`0 0 ${pageWidth} ${pageHeight}`}
          fontFamily={`beleg-${font}`}
          role="group"
          aria-label={`${label}, Seite ${i + 1} von ${pages.length}`}
        >
          {marks.map((mark, k) => (
            <Drawn key={k} mark={mark} logo={logo} />
          ))}
        </svg>
      ))}
    </div>
  );
}

function Drawn({ mark, logo }: { mark: Mark; logo: string | null }) {
  if (mark.type === 'rect') {
    const { x, y, width, height, color } = mark;
    return <rect x={x} y={y} width={width} height={height} fill={color} />;
  }
  if (mark.type === 'logo') {
    const { x, y, width, height } = mark;
    return logo && <image href={logo} x={x} y={y} width={width} height={height} />;
  }
  const { x, y, text, size, color, isBold, align } = mark;
  return (
    <text
      x={x}
      y={y}
      fontSize={size}
      fill={color}
      fontWeight={isBold ? 700 : 400}
      textAnchor={align === 'right' ? 'end' : undefined}
    >
      {text}
    </text>
  );
}
