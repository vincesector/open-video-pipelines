import React from 'react';
import {AbsoluteFill} from 'remotion';

export const GlassTest: React.FC = () => (
  <AbsoluteFill style={{background: '#000'}}>
    <AbsoluteFill
      style={{
        background:
          'repeating-linear-gradient(45deg, #ff2d55 0 60px, #00e5ff 60px 120px, #ffe600 120px 180px)',
      }}
    />
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center'}}>
      <div
        style={{
          width: 800,
          height: 500,
          borderRadius: 40,
          background: 'rgba(255,255,255,0.10)',
          backdropFilter: 'blur(24px) brightness(0.5) saturate(0.7)',
          border: '2px solid rgba(255,255,255,0.6)',
        }}
      />
    </AbsoluteFill>
  </AbsoluteFill>
);
