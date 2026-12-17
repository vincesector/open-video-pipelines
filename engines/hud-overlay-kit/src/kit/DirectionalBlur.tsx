import React, {useId} from 'react';

/**
 * Directional (motion) blur via an SVG filter. Cheap — one extra filter pass —
 * versus @remotion/motion-blur's <Trail>, which re-renders the subtree N times.
 *
 * Use this for anything that travels: chips flying out, text sliding in,
 * panels expanding. Without it, fast moves look like a slideshow. This is the
 * single biggest reason the reference footage reads as professionally animated.
 */
export const DirectionalBlur: React.FC<{
  vx: number; // px moved this frame, horizontal
  vy: number; // px moved this frame, vertical
  strength?: number; // multiplier on the blur radius
  max?: number;
  children: React.ReactNode;
}> = ({vx, vy, strength = 0.55, max = 22, children}) => {
  const id = `dblur-${useId().replace(/:/g, '')}`;
  const bx = Math.min(max, Math.abs(vx) * strength);
  const by = Math.min(max, Math.abs(vy) * strength);

  if (bx < 0.4 && by < 0.4) return <>{children}</>;

  return (
    <>
      <svg width={0} height={0} style={{position: 'absolute'}}>
        <defs>
          <filter id={id} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={`${bx} ${by}`} />
          </filter>
        </defs>
      </svg>
      <div style={{filter: `url(#${id})`}}>{children}</div>
    </>
  );
};
