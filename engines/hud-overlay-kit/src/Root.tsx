import React from 'react';
import {Composition} from 'remotion';
import {loadFont} from '@remotion/google-fonts/Outfit';
import {DemoWithCaptions} from './demo/Demo';
import {GlassTest} from './demo/GlassTest';
import {GlassMatrix} from './demo/GlassMatrix';
import {ExactPill} from './demo/ExactPill';
import {AutoDemo, AUTO_DURATION} from './demo/AutoDemo';

loadFont('normal', {weights: ['400', '500', '600', '700'], subsets: ['latin']});

export const RemotionRoot: React.FC = () => (
  <>
  <Composition
    id="AutoDemo"
    component={AutoDemo}
    durationInFrames={AUTO_DURATION}
    fps={30}
    width={1080}
    height={1920}
  />
  <Composition
    id="ExactPill"
    component={ExactPill}
    durationInFrames={45}
    fps={30}
    width={1080}
    height={1920}
  />
  <Composition
    id="GlassMatrix"
    component={GlassMatrix}
    durationInFrames={30}
    fps={30}
    width={1080}
    height={1920}
  />
  <Composition
    id="GlassTest"
    component={GlassTest}
    durationInFrames={30}
    fps={30}
    width={1080}
    height={1920}
  />
  <Composition
    id="Demo"
    component={DemoWithCaptions}
    durationInFrames={500}
    fps={30}
    width={1080}
    height={1920}
  />
  </>
);
