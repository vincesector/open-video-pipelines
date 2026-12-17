import React from 'react';
import {AbsoluteFill} from 'remotion';

/** Stand-in for real footage so the kit renders on its own. Swap for <OffthreadVideo/>. */
export const Plate: React.FC = () => (
  <AbsoluteFill
    style={{
      background:
        'radial-gradient(70% 40% at 78% 62%, #4a3a1f 0%, rgba(0,0,0,0) 60%), linear-gradient(170deg, #0d1420 0%, #0a0d14 55%, #070910 100%)',
    }}
  >
    <div
      style={{
        position: 'absolute',
        left: '58%',
        top: '52%',
        width: 260,
        height: 220,
        borderRadius: '50% 50% 46% 46%',
        background: 'radial-gradient(circle at 40% 35%, #ffd487, #b8781f 70%)',
        filter: 'blur(1px)',
        boxShadow: '0 0 160px 60px rgba(255,190,90,0.28)',
      }}
    />
    <div
      style={{
        position: 'absolute',
        left: '8%',
        top: '44%',
        width: 420,
        height: 12,
        borderRadius: 8,
        background: '#f2c25a',
        boxShadow: '0 0 60px 12px rgba(242,194,90,0.5)',
      }}
    />
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: '46%',
        width: 620,
        height: 1100,
        transform: 'translateX(-50%)',
        borderRadius: '300px 300px 0 0',
        background: 'linear-gradient(180deg, #6b4f43 0%, #3d2b26 40%, #1b1512 100%)',
        filter: 'blur(0.5px)',
      }}
    />
  </AbsoluteFill>
);
