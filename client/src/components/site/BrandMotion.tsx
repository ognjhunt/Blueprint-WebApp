import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { LOCKUP_GAP, MARK_BOX, WORDMARK_HEIGHT, WORDMARK_WIDTH } from "./brandDrawing";
import { MOTION, type Motion } from "./brandMotion";

/**
 * The header's animation, "Twin puts the dot on the i" (the owner's file, 2026-12-14): an overlay on the logo, in the
 * mark's box and overflowing it, that draws the bee and the dot while `BrandLogo` hides the still ones; the letters stay
 * the still ones. Loaded on its own (`BrandLogo` imports it only when it is about to play). Drawn with the owner's
 * technique: animateTransform through the sampled values, linear, played once and held on its last frame, which is the
 * still logo, as the first is. The timeline is set to 0 when it mounts; the end event, or a timer behind it, removes it.
 * The dot is drawn in a second overlay laid over the name's own box, so that at rest it falls on the same pixels as the
 * still dot (a box at a fraction of a pixel is drawn from the pixel's edge: in the mark's box the dot came out up to half
 * a pixel off); its moves are in the mark's units, moved into the name's.
 * `null` when `brandMotion.ts` holds no animation for this name and symbol.
 */
export const BrandMotion = MOTION ? function BrandMotion({ onDone }: { onDone: () => void }) {
  return <MotionOverlay motion={MOTION!} onDone={onDone} />;
} : null;

const first = (track: string) => track.slice(0, track.indexOf(";"));

function MotionOverlay({ motion, onDone }: { motion: Motion; onDone: () => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const clock = useRef<SVGAnimateTransformElement>(null);
  const eyesId = `brand-motion-eyes-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const timing = { dur: `${motion.seconds}s`, begin: "0s", fill: "freeze" } as const;
  const turn = (type: "translate" | "scale" | "rotate", values: string) =>
    <animateTransform attributeName="transform" type={type} calcMode="linear" values={values} {...timing} />;
  const switched = (values: string) =>
    <animate attributeName="visibility" calcMode="discrete" keyTimes={motion.head.blinkTimes} values={values} {...timing} />;

  const dotSvg = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => { svg.current?.setCurrentTime?.(0); dotSvg.current?.setCurrentTime?.(0); }, []);
  useEffect(() => {
    const end = clock.current;
    let finished = false;
    const finish = () => { if (!finished) { finished = true; onDone(); } };
    end?.addEventListener("endEvent", finish);
    const backstop = setTimeout(finish, motion.seconds * 1000 + 1500);
    return () => { end?.removeEventListener("endEvent", finish); clearTimeout(backstop); };
  }, [motion, onDone]);

  const { arm, head } = motion;
  const [mx, my, mw, mh] = head.mask;
  return <><svg ref={svg} className="ms-brand-motion" viewBox={`0 0 ${MARK_BOX} ${MARK_BOX}`} overflow="visible" fill="var(--site-accent)"
    aria-hidden="true" focusable="false">
    <defs>
      <mask id={eyesId} maskUnits="userSpaceOnUse" x={mx} y={my} width={mw} height={mh}>
        <rect x={mx} y={my} width={mw} height={mh} fill="#fff" />
        <g transform={`translate(0 ${head.blinkAbout})`} fill="#000">
          <g transform={`scale(${first(head.blink)})`}>
            {turn("scale", head.blink)}
            <path transform={`translate(0 ${-head.blinkAbout})`} fillRule="evenodd" d={head.eyes} />
          </g>
        </g>
      </mask>
    </defs>
    <g transform={`translate(${first(motion.flyer.translate)})`}>
      <animateTransform ref={clock} data-motion-clock="" attributeName="transform" type="translate" calcMode="linear"
        values={motion.flyer.translate} {...timing} />
      <g transform={`scale(${first(motion.flyer.scale)})`}>
        {turn("scale", motion.flyer.scale)}
        <g transform={`translate(${-motion.flyer.pivot[0]} ${-motion.flyer.pivot[1]})`}>
          <g transform={`rotate(${first(motion.upperWing.rotate)})`}>
            {turn("rotate", motion.upperWing.rotate)}
            <path transform={motion.upperWing.transform} fillRule="evenodd" d={motion.upperWing.d} />
          </g>
          <g transform={`rotate(${first(motion.lowerWing.rotate)})`}>
            {turn("rotate", motion.lowerWing.rotate)}
            <path fillRule="evenodd" d={motion.lowerWing.d} />
          </g>
          <path fillRule="evenodd" d={motion.body} />
          <path fillRule="evenodd" d={motion.antennae} />
          {motion.balls.map((ball, index) => <circle key={index} cx={ball.cx} cy={ball.cy} r={ball.r} />)}
          <g transform={head.transform}>
            <path fillRule="evenodd" d={head.d} visibility="visible">{switched(head.openWhen)}</path>
            <g mask={`url(#${eyesId})`} visibility="hidden">
              {switched(head.closedWhen)}
              <path fillRule="evenodd" d={head.outline} />
            </g>
          </g>
          <g transform={`translate(${arm.origin[0]} ${arm.origin[1]})`}>
            <g transform={`scale(${first(arm.scale)})`}>
              {turn("scale", arm.scale)}
              <path fillRule="evenodd" d={arm.stem} />
              <g transform="translate(0 24)">
                <circle cx={0} cy={0} r={arm.joint} />
                <g transform={`rotate(${first(arm.clawLeft)})`}>
                  {turn("rotate", arm.clawLeft)}
                  <path fillRule="evenodd" d={arm.claw} />
                </g>
                <g transform={`rotate(${first(arm.clawRight)})`}>
                  {turn("rotate", arm.clawRight)}
                  <path transform="scale(-1 1)" fillRule="evenodd" d={arm.claw} />
                </g>
              </g>
            </g>
          </g>
        </g>
      </g>
    </g>
  </svg>
  <svg ref={dotSvg} className="ms-brand-motion-dot" viewBox={`0 0 ${WORDMARK_WIDTH} ${WORDMARK_HEIGHT}`} overflow="visible"
    fill="var(--site-accent)" style={{ aspectRatio: `${WORDMARK_WIDTH} / ${WORDMARK_HEIGHT}` }} aria-hidden="true" focusable="false">
    <g transform={`translate(${-(MARK_BOX + LOCKUP_GAP)} ${-(MARK_BOX - WORDMARK_HEIGHT) / 2})`}>
      <g transform={`translate(${first(motion.dot.translate)})`}>
        {turn("translate", motion.dot.translate)}
        <g transform={`scale(${first(motion.dot.scale)})`}>
          {turn("scale", motion.dot.scale)}
          <path fillRule="evenodd" d={motion.dot.d} />
        </g>
      </g>
    </g>
  </svg></>;
}
