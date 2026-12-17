import React from 'react';

/**
 * Real bloom, not a box-shadow.
 *
 * The reference's graphics visibly spill light onto the wall behind them. A
 * `box-shadow` cannot do that — it is flat, it ignores the element's own colour
 * gradient, and it stops at the border. What actually works is the trick
 * compositors use: draw the element twice, blur the copy hard, and screen it
 * back over the plate.
 *
 * Two blur radii, because one radius reads as a smudge and two reads as light:
 * a tight one for the glow core and a wide one for the room spill.
 */
export const Bloom: React.FC<{
  children: React.ReactNode;
  /** Tight core radius, px. */
  core?: number;
  /** Wide spill radius, px. */
  spill?: number;
  intensity?: number;
  /** Fades the bloom in independently — the reference ramps glow over ~3s
   *  after an element pops, it does not arrive at full brightness. */
  amount?: number;
}> = ({children, core = 14, spill = 44, intensity = 0.65, amount = 1}) => (
  <div style={{position: 'relative'}}>
    <div
      aria-hidden
      style={{
        position: 'absolute',
        inset: 0,
        filter: `blur(${spill}px)`,
        mixBlendMode: 'screen',
        opacity: intensity * 0.75 * amount,
        pointerEvents: 'none',
      }}
    >
      {children}
    </div>
    <div
      aria-hidden
      style={{
        position: 'absolute',
        inset: 0,
        filter: `blur(${core}px)`,
        mixBlendMode: 'screen',
        opacity: intensity * amount,
        pointerEvents: 'none',
      }}
    >
      {children}
    </div>
    <div style={{position: 'relative'}}>{children}</div>
  </div>
);
