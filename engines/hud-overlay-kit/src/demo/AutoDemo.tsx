import React from 'react';
import {AutoScene} from '../pipeline/AutoScene';
import {buildBeats} from '../pipeline/tag';
import {planBeats} from '../pipeline/plan';
import type {Asset, TWord} from '../pipeline/types';
import {ACCENTS} from '../kit';
import {Plate} from './Plate';

const SCRIPT = `So here is the thing. Nimbus just listed over 200 US stock futures. In its first month it did 17 million transactions and over 1 billion dollars in volume. You get ETFs, indices, and single names, all in one place. Open the futures tab, pick your market, and set your leverage. Nobody else gives you this. Follow for more.`;

const words: TWord[] = (() => {
  const out: TWord[] = [];
  let t = 0;
  for (const w of SCRIPT.split(/\s+/)) {
    const d = 0.32 + w.length * 0.012;
    out.push({text: w, start: t, end: t + d});
    t += d + 0.03;
  }
  return out;
})();

const assets: Asset[] = [
  {id: 'chart-volume', kind: 'chartData', matches: ['transactions', 'volume', 'billion']},
  {id: 'rec-futures', kind: 'screenRecording', matches: ['futures tab', 'leverage', 'open the']},
  {id: 'logo-nimbus', kind: 'logo', matches: ['nimbus']},
];

export const beats = buildBeats(words, ['Nimbus']);
export const plan = planBeats(beats, assets);
export const AUTO_DURATION = Math.ceil((words[words.length - 1].end + 1) * 30);

export const AutoDemo: React.FC = () => (
  <AutoScene
    plan={plan}
    beats={beats}
    assets={assets}
    accent={ACCENTS.accent}
    brands={['Nimbus']}
    plate={<Plate />}
  />
);
