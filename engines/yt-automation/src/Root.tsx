import React from 'react';
import {Composition} from 'remotion';
import {BeatAIntro} from './scenes/BeatAIntro';
import {BeatBPresence} from './scenes/BeatBPresence';
import {FactoryRun} from './scenes/FactoryRun';
import {Stage01Storyboard} from './scenes/Stage01Storyboard';
import {Stage02Images} from './scenes/Stage02Images';
import {Stage03Voice} from './scenes/Stage03Voice';
import {Stage04Timing} from './scenes/Stage04Timing';
import {Stage05Assembly} from './scenes/Stage05Assembly';
import {Stage06Render} from './scenes/Stage06Render';
import {BeatCSkillRack} from './scenes/BeatCSkillRack';
import {BeatDOneCommand} from './scenes/BeatDOneCommand';
import {BeatEStat} from './scenes/BeatEStat';

// Registered in the running order of the video.
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="BeatAIntro" component={BeatAIntro} durationInFrames={180} fps={30} width={1920} height={1080} />
    <Composition id="BeatBPresence" component={BeatBPresence} durationInFrames={300} fps={30} width={1920} height={1080} />
    <Composition id="FactoryRun" component={FactoryRun} durationInFrames={360} fps={30} width={1920} height={1080} />
    <Composition id="Stage01Storyboard" component={Stage01Storyboard} durationInFrames={360} fps={30} width={1920} height={1080} />
    <Composition id="Stage02Images" component={Stage02Images} durationInFrames={480} fps={30} width={1920} height={1080} />
    <Composition id="Stage03Voice" component={Stage03Voice} durationInFrames={420} fps={30} width={1920} height={1080} />
    <Composition id="Stage04Timing" component={Stage04Timing} durationInFrames={480} fps={30} width={1920} height={1080} />
    <Composition id="Stage05Assembly" component={Stage05Assembly} durationInFrames={450} fps={30} width={1920} height={1080} />
    <Composition id="Stage06Render" component={Stage06Render} durationInFrames={390} fps={30} width={1920} height={1080} />
    <Composition id="BeatCSkillRack" component={BeatCSkillRack} durationInFrames={240} fps={30} width={1920} height={1080} />
    <Composition id="BeatDOneCommand" component={BeatDOneCommand} durationInFrames={240} fps={30} width={1920} height={1080} />
    <Composition id="BeatEStat" component={BeatEStat} durationInFrames={150} fps={30} width={1920} height={1080} />
  </>
);
