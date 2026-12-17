// B-roll inserts. raw-edit v1 never PROPOSES one (no asset browser:
// "swapping insert files needs an asset browser, does not ship"), but Fase 2
// does ship nudging an insert's at/hold, which means an insert CAN exist in
// edit.json once the user or a later version adds one, and it must actually
// render (honorability rule: a field the schema allows but nothing renders
// is worse than not having the field). Centered picture-in-picture, no
// attempt at layout intelligence -- there is no layout data for raw-edit to
// place it smarter than that.
import React from 'react';
import {AbsoluteFill, Img, OffthreadVideo, Sequence, staticFile} from 'remotion';
import type {Insert} from './editSchema';

const isImage = (file: string) => /\.(png|jpe?g|webp|gif)$/i.test(file);

export const InsertsLayer: React.FC<{inserts: Insert[]}> = ({inserts}) => (
  <>
    {inserts.map((ins) => (
      <Sequence key={`${ins.at}-${ins.file}`} from={ins.at} durationInFrames={Math.max(1, ins.hold)} layout="none">
        <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center'}}>
          <div style={{width: '70%', borderRadius: 12, overflow: 'hidden', boxShadow: '0 12px 40px rgba(0,0,0,0.5)'}}>
            {isImage(ins.file) ? (
              <Img src={staticFile(ins.file)} style={{width: '100%', display: 'block'}} />
            ) : (
              <OffthreadVideo src={staticFile(ins.file)} style={{width: '100%', display: 'block'}} />
            )}
          </div>
        </AbsoluteFill>
      </Sequence>
    ))}
  </>
);
