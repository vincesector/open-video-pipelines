import {buildBeats} from '../src/pipeline/tag';
import {planBeats, DEVICE_HOLD} from '../src/pipeline/plan';
import type {Asset, TWord} from '../src/pipeline/types';

const script = `So here is the thing. Nimbus just listed over 200 US stock futures. In its first month it did 17 million transactions and over 1 billion dollars in volume. You get ETFs, indices, and single names, all in one place. Open the futures tab, pick your market, and set your leverage. Nobody else gives you this. Follow for more.`;

// Fake word timings at a steady 3.1 words/sec.
const words: TWord[] = [];
let t = 0;
for (const w of script.split(/\s+/)) {
  const d = 0.32 + w.length * 0.012;
  words.push({text: w, start: t, end: t + d});
  t += d + 0.03;
}

const assets: Asset[] = [
  {id: 'chart-volume', kind: 'chartData', matches: ['transactions', 'volume', 'billion']},
  {id: 'rec-futures', kind: 'screenRecording', matches: ['futures tab', 'leverage', 'open the']},
  {id: 'logo-nimbus', kind: 'logo', matches: ['nimbus']},
];

const beats = buildBeats(words, ['Nimbus']);
const plan = planBeats(beats, assets);

for (const p of plan) {
  const b = beats[p.beat];
  console.log(
    `${p.start.toFixed(1).padStart(5)}s-${p.end.toFixed(1).padStart(5)}s  ` +
      `${p.device.padEnd(16)} ${String(p.score).padEnd(6)} [${b.tags.join(',')}]`,
  );
  console.log(`         ${b.text}`);
  console.log(`         ${p.why}`);
}
const total = plan.reduce((s, p) => s + (p.end - p.start), 0);
const busy = plan
  .filter((p) => p.device !== 'clean')
  .reduce((s, p) => s + Math.min(DEVICE_HOLD[p.device], p.end - p.start), 0);
console.log(`\nclean frame: ${(100 - (busy / total) * 100).toFixed(0)}% of runtime (reference sits near 15%)`);
