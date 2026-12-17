import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {BigWordBehind} from '../lib/BigWordBehind';
import {reframeTransform} from '../lib/reframe';
import {CaptionLayer, type Cue} from '../lib/CaptionLayer';
import {bodyFamily, colors, rgba, shape} from '../lib/brand';
import {LogoCard} from '../lib/LogoCard';
import {LogoScatter} from '../lib/LogoScatter';
import {sampleTrack, type Track} from '../lib/track';
import {Finish} from '../lib/Finish';
import {SceneTransition} from '../lib/SceneTransition';
import {FULLSCREEN_SCENES} from './fullscreen/registry';
import {FX} from './fx/registry';
import {
  activeReframe,
  activeScene,
  eventsOfType,
  headroomBand,
  headroomState,
  isRotoActive,
  resolveTransform,
  type Plan,
} from '../lib/plan';
export type EditProps = {
  plan: Plan;
  track: Track;
  captions: Cue[];
};

const CardStack: React.FC<{
  cards: {label: string; value: string}[];
  side: 'left' | 'right';
  reveal: number;
}> = ({cards, side, reveal}) => (
  <div
    style={{
      position: 'absolute',
      top: '50%',
      transform: 'translateY(-50%)',
      [side]: '5%',
      display: 'flex',
      flexDirection: 'column',
      gap: shape.card.gap,
      width: '34%',
    }}
  >
    {cards.map((card, i) => {
      const t = interpolate(reveal, [i * 0.13, i * 0.13 + 0.4], [0, 1], {
        easing: Easing.bezier(0, 0, 0.2, 1),
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
      return (
        <div
          key={card.label}
          style={{
            opacity: t,
            transform: `translateY(${(1 - t) * shape.card.enter_offset}px)`,
            backgroundColor: rgba(colors.panel, shape.card.fill_alpha),
            // Uniform border all round: a one-side accent bar is banned.
            border: `${shape.card.stroke}px solid ${colors.accent}`,
            padding: shape.card.padding,
            borderRadius: shape.card.radius,
            fontFamily: bodyFamily,
          }}
        >
          <div
            style={{
              fontSize: shape.card.label_size,
              letterSpacing: 3,
              color: colors.muted,
              fontWeight: 700,
              marginBottom: 8,
            }}
          >
            {card.label}
          </div>
          <div
            style={{
              fontSize: shape.card.value_size,
              color: colors.text,
              fontWeight: 800,
              letterSpacing: -1,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {card.value}
          </div>
        </div>
      );
    })}
  </div>
);

export const Edit: React.FC<EditProps> = ({plan, track, captions}) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();

  const state = resolveTransform(frame, plan, track);
  const transform = reframeTransform(state, width, height);
  const roto = isRotoActive(plan, frame);
  const headroom = headroomState(plan, frame);
  const reframe = activeReframe(plan, frame);
  const head = sampleTrack(track, frame);
  const scene = activeScene(plan, frame);
  const sceneRanges = eventsOfType(plan, 'scene').map((s) => ({from: s.from, to: s.to}));

  const bigWords = eventsOfType(plan, 'bigWord');
  const fxActive = eventsOfType(plan, 'fx').filter((x) => frame >= x.from && frame <= x.to);
  const renderFx = (layer: 'behind' | 'front') =>
    fxActive
      .filter((x) => x.layer === layer)
      .map((x) => {
        const Comp = FX[x.comp];
        if (!Comp) throw new Error(`Unknown fx comp "${x.comp}". Registered: ${Object.keys(FX).join(', ')}`);
        return <Comp key={`fx-${x.comp}-${x.from}`} from={x.from} to={x.to} props={x.props ?? {}} f={frame} head={head} />;
      });

  const reveal = interpolate(state.progress, [0.82, 1], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill style={{backgroundColor: colors.base, overflow: 'hidden'}}>
      {/* Layers below share one transform, so nothing can drift apart.
          Each one must be its own AbsoluteFill: a statically positioned video
          paints below any absolutely positioned sibling regardless of DOM
          order, which silently puts graphics in front of the matte. */}
      <AbsoluteFill style={{transform, transformOrigin: '50% 50%'}}>
        <AbsoluteFill>
          <OffthreadVideo src={staticFile(plan.source)} />
        </AbsoluteFill>

        {/* Headroom fill: the band a `headroom` event opens above the frame shows the picture's own
            backdrop. A strip of the same video frame (`band` tall, starting below the `trim` rows) is
            mirrored about the line under the trim and stretched to the height of the opening, so the join
            is continuous and it moves with the picture; a second copy, blurred, fades in away from the
            join so the stretch never shows as detail. It is drawn over the picture's top `trim` rows (a
            bezel or a dark lens edge there would otherwise sit doubled at the join) and a few pixels
            past them, so no hairline opens at a fractional position. Both copies are muted: the picture
            carries the sound. */}
        {headroom.event ? (() => {
          const lap = 3;
          const ext = headroom.full * height + 8;
          const trim = (headroom.event.trim ?? 0) * height;
          const k = (ext + trim) / (headroomBand(headroom.event, track) * height);
          const copy: React.CSSProperties = {
            position: 'absolute',
            left: 0,
            top: 0,
            width,
            height,
            transformOrigin: '0 0',
            transform: `translateY(${ext + trim + k * trim}px) scaleY(${-k})`,
          };
          const far = 'linear-gradient(to top, transparent 0%, black 42%)';
          return (
            <div style={{position: 'absolute', left: 0, top: -ext, width, height: ext + trim + lap, overflow: 'hidden'}}>
              <OffthreadVideo muted src={staticFile(plan.source)} style={copy} />
              <div style={{position: 'absolute', inset: 0, WebkitMaskImage: far, maskImage: far}}>
                <OffthreadVideo muted src={staticFile(plan.source)} style={{...copy, filter: `blur(${headroom.event.blur ?? 6}px)`}} />
              </div>
            </div>
          );
        })() : null}

        {/* Sandwich. Only meaningful while a roto segment is live, because
            nothing occludes it otherwise. */}
        {roto ? (
          <AbsoluteFill>
            {eventsOfType(plan, 'scatter').map((sc) => (
              <LogoScatter
                key={`scatter-${sc.at}`}
                items={sc.items}
                at={sc.at}
                hold={sc.hold}
                blurRange={plan.defocus?.scatter}
              />
            ))}
            {renderFx('behind')}
            {bigWords.map((w) => (
              <BigWordBehind
                key={`${w.text}-${w.at}`}
                text={w.text}
                at={w.at}
                hold={w.hold}
                lines={w.lines}
                face={w.face}
                size={w.size}
                y={w.y}
                color={w.color}
                shadow={w.shadow}
                width={w.width}
                outline={w.outline}
                vignette={w.vignette}
                inFrames={w.inFrames}
                outFrames={w.outFrames}
                blur={plan.defocus?.hero}
                scale={state.scale}
              />
            ))}
          </AbsoluteFill>
        ) : null}

        {/* In-scene, not screen space. These inherit the punch transform, so
            when the camera pushes in they grow and drift outward exactly as a
            real object beside him would. Anchored in screen space they read as
            stickers on the lens. */}
        {eventsOfType(plan, 'logo').map((l) => (
          <LogoCard
            key={`${l.from}-${l.logos[0]?.src}`}
            logos={l.logos}
            from={l.from}
            to={l.to}
            side={l.side}
            x={l.x}
            y={l.y}
          />
        ))}

        {roto ? (
          <AbsoluteFill>
            <Img
              src={staticFile(
                `${plan.cutDir ?? 'cut'}/frame_${String(
                  Math.min(frame, plan.durationInFrames - 1),
                ).padStart(5, '0')}.png`,
              )}
            />
          </AbsoluteFill>
        ) : null}

        <AbsoluteFill>{renderFx('front')}</AbsoluteFill>
      </AbsoluteFill>


      {reframe?.cards && reveal > 0 ? (
        <CardStack
          cards={reframe.cards}
          side={reframe.subjectSide === 'left' ? 'right' : 'left'}
          reveal={reveal}
        />
      ) : null}

      {scene ? (() => {
        const Comp = FULLSCREEN_SCENES[scene.comp];
        if (!Comp) throw new Error(`Unknown fullscreen comp "${scene.comp}". Registered: ${Object.keys(FULLSCREEN_SCENES).join(', ')}`);
        return (
          <SceneTransition event={scene}>
            <Comp from={scene.from} to={scene.to} props={scene.props ?? {}} />
          </SceneTransition>
        );
      })() : null}

      {eventsOfType(plan, 'sfx').map((e) => (
        <Sequence key={`sfx-${e.at}-${e.src}`} from={Math.max(0, e.at)} layout="none">
          <Audio src={staticFile(e.src)} volume={e.volume ?? 0.3} />
        </Sequence>
      ))}

      <CaptionLayer
        cues={captions}
        pairing={plan.captions?.pairing}
        trackedUntil={plan.captions?.trackedUntil ?? 0}
        position={plan.captions?.position}
        avoidTop={eventsOfType(plan, 'bigWord').map((w) => ({
          from: w.at - 14,
          to: w.at + w.hold + 14,
        }))}
        fixedDuring={sceneRanges}
        silence={plan.captions?.silence}
        accent={plan.captions?.accent}
        track={track}
        videoScale={state.scale}
        scaleOrigin={{cx: head.cx, cy: head.cy}}
      />

      {plan.finish ? <Finish grain={plan.finish.grain} vignette={plan.finish.vignette} /> : null}
    </AbsoluteFill>
  );
};
