import React from 'react';
import {AbsoluteFill} from 'remotion';
import {LiquidGlass} from '../kit/LiquidGlass';

/**
 * Refraction is INVISIBLE on a flat gradient — there is nothing for it to bend.
 * That is why the usual "liquid glass" demos look like grey noise: the test
 * background has no structure. This plate has fine lines and type so the
 * distortion is measurable by eye.
 */
const Plate: React.FC = () => (
  <AbsoluteFill
    style={{
      background:
        'radial-gradient(120% 90% at 15% 8%, #7d1638 0%, rgba(0,0,0,0) 55%), radial-gradient(120% 90% at 88% 12%, #16357d 0%, rgba(0,0,0,0) 55%), linear-gradient(160deg, #0b1020, #050a14 60%, #02121a)',
    }}
  >
    <AbsoluteFill
      style={{
        backgroundImage:
          'linear-gradient(rgba(255,255,255,0.16) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.16) 1px, transparent 1px)',
        backgroundSize: '78px 78px',
      }}
    />
    {[0, 1, 2, 3, 4].map((i) => (
      <div
        key={i}
        style={{
          position: 'absolute',
          left: 60,
          top: 150 + i * 330,
          color: 'rgba(255,255,255,0.42)',
          fontFamily: 'Outfit, sans-serif',
          fontSize: 38,
          letterSpacing: '0.14em',
        }}
      >
        FINE DETAIL 0123456789 ————————
      </div>
    ))}
  </AbsoluteFill>
);

const Cap: React.FC<{y: number; text: string}> = ({y, text}) => (
  <div
    style={{
      position: 'absolute',
      left: 90,
      top: y,
      color: '#fff',
      fontFamily: 'monospace',
      fontSize: 26,
      textShadow: '0 2px 6px #000',
    }}
  >
    {text}
  </div>
);

export const GlassMatrix: React.FC = () => (
  <AbsoluteFill style={{background: '#000'}}>
    <Plate />

    {/* Control: plain frosted blur, what every other approach reduces to. */}
    <div
      style={{
        position: 'absolute',
        left: 90,
        top: 180,
        width: 900,
        height: 250,
        borderRadius: 125,
        backdropFilter: 'blur(14px) saturate(1.3) brightness(1.1)',
        border: '2px solid rgba(255,255,255,0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#fff',
        fontFamily: 'Outfit, sans-serif',
        fontSize: 62,
      }}
    >
      access 24/7
    </div>
    <Cap y={448} text="CONTROL — backdrop blur only (no refraction)" />

    <LiquidGlass x={90} y={560} width={900} height={250} backdrop={<Plate />} strength={-30} blur={3}>
      <span style={{color: '#fff', fontFamily: 'Outfit, sans-serif', fontSize: 62}}>
        access 24/7
      </span>
    </LiquidGlass>
    <Cap y={828} text="LENS — negative scale -30 (magnify)" />

    <LiquidGlass x={90} y={940} width={900} height={250} backdrop={<Plate />} strength={-58} blur={2}>
      <span style={{color: '#fff', fontFamily: 'Outfit, sans-serif', fontSize: 62}}>
        access 24/7
      </span>
    </LiquidGlass>
    <Cap y={1208} text="LENS — strength -58" />

    <LiquidGlass
      x={90}
      y={1320}
      width={900}
      height={250}
      backdrop={<Plate />}
      strength={-58}
      blur={1}
      dispersion={4}
      tint="rgba(255,255,255,0.04)"
    >
      <span style={{color: '#fff', fontFamily: 'Outfit, sans-serif', fontSize: 62}}>
        access 24/7
      </span>
    </LiquidGlass>
    <Cap y={1588} text="LENS — -58 + edge dispersion 4" />
  </AbsoluteFill>
);
