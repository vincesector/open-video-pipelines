import React from 'react';
import {Composition} from 'remotion';
import {Edit} from './scenes/Edit';
import {totalCutDuration, type EditFile} from './lib/editSchema';
// Static import, same MECHANISM as 8mil-edit/remotion/src/Root.tsx:7 (a
// static import, not a fetch, is what makes Remotion Studio hot-reload the
// artifact for free). One directory deeper than that example: edit.json's
// canonical location is <project>/edit.json at the project root (the
// shared contract -- the edvid server and all three pipeline panels read it
// from the same place), not nested inside remotion/ the way plan.json is.
import editData from '../../edit.json';

const edit = editData as EditFile;

export const RemotionRoot: React.FC = () => (
  <Composition
    id="Edit"
    component={Edit}
    defaultProps={{edit}}
    durationInFrames={Math.max(1, totalCutDuration(edit.beats))}
    fps={edit.fps}
    width={edit.width}
    height={edit.height}
  />
);
