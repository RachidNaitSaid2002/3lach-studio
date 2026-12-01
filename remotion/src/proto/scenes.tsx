// Prototype scenes. Every scene: props = its own duration + event times (seconds, LOCAL to the scene, from words.json).
// World layers: far (0.25) -> mid (0.6) -> near (1) -> fore (1.35) for parallax. Only transforms driven by useCurrentFrame.
// Layout rule: every visual ends above CAPTION_LIMIT (1270 px) on screen; elements checked by the probe carry data-proto="v".
import React from "react";
import { AbsoluteFill, Easing, interpolate } from "remotion";
import { C, FONT_AR } from "../brand/tokens";
import { AppUI, Character, Desktop, DeviceGlyph, FarLayer, ForeSpecks, Label, Laptop, LockGlyph, PassChip, Phone, Tablet, Vault, WarnBadge } from "../kit/art";
import { Layer, World, rise, springIn, useT } from "../kit/camera";

const cl = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const };
const At: React.FC<{ x: number; y: number; children: React.ReactNode; style?: React.CSSProperties; v?: boolean }> = ({ x, y, children, style, v = true }) => (
  <div data-proto={v ? "v" : undefined} style={{ position: "absolute", left: x, top: y, translate: "-50% -50%", ...style }}>{children}</div>
);

// =====================================================================================================================
// 1. The password manager is at risk. Frame 0 already strong: the vault is on screen, the camera already moving.
//    The label leaves BEFORE the keyhole dive (so nothing big crosses the iris into scene 2).
export type VaultProps = { dur: number; risk: number };
export const VaultScene: React.FC<VaultProps> = ({ dur, risk }) => {
  const t = useT();
  const danger = interpolate(t, [risk, risk + 0.15], [0, 1], cl);
  const badge = springIn(t, risk, 0.55);
  const VX = 540, VY = 820, VS = 500;
  const keyhole = { x: VX, y: VY - 0.04 * VS };
  const labelOut = interpolate(t, [dur - 0.7, dur - 0.4], [0, 1], { ...cl, easing: Easing.bezier(0.6, 0, 0.8, 0.4) });
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <World
        keys={[
          { t: 0, x: VX, y: VY + 60, z: 0.94 },
          { t: 1.25, x: VX, y: VY + 45, z: 1.12, ease: Easing.bezier(0.2, 0.7, 0.2, 1) },
          { t: dur - 0.32, x: keyhole.x, y: keyhole.y + 40, z: 1.2 },
          { t: dur, x: keyhole.x, y: keyhole.y, z: 9, ease: Easing.bezier(0.7, 0, 0.9, 0.4) },
        ]}
        hits={[risk]}
        amp={20}
      >
        <Layer depth={0.25}><FarLayer tint={`rgba(255,${danger > 0.5 ? 51 : 79},${danger > 0.5 ? 102 : 26},${0.16 + 0.14 * danger})`} /></Layer>
        <Layer depth={0.6}>
          {[[150, 430, -8], [890, 380, 6], [120, 930, 5], [940, 960, -6], [540, 250, 3]].map(([x, y, r], i) => (
            <At key={i} x={x} y={y + Math.sin(t * 1.4 + i) * 12} style={{ rotate: `${r}deg`, opacity: 0.9 }}>
              <PassChip w={200 + (i % 2) * 40} />
            </At>
          ))}
        </Layer>
        <Layer depth={1}>
          <At x={VX} y={VY} style={{ scale: String(1 + 0.03 * Math.sin(t * 3)) }}>
            <Vault size={VS} danger={danger} glow={1 + danger} />
          </At>
          <At x={VX + 0.36 * VS} y={VY - 0.36 * VS} style={{ scale: String(badge * (1 - labelOut)), opacity: badge * (1 - labelOut) }}>
            <WarnBadge size={160} />
          </At>
          <At x={VX} y={VY - 0.5 * VS - 95 - labelOut * 140} style={{ opacity: 1 - labelOut, filter: labelOut > 0 ? `blur(${labelOut * 10}px)` : undefined }}>
            <Label dir="ltr" size={72}>password manager</Label>
          </At>
        </Layer>
        <Layer depth={1.35}><ForeSpecks t={t} /></Layer>
      </World>
      <AbsoluteFill style={{ background: "radial-gradient(60% 45% at 50% 40%, rgba(255,51,102,0.35), transparent 70%)", opacity: interpolate(t, [risk, risk + 0.08, risk + 0.6], [0, 1, 0.25], cl) }} />
    </AbsoluteFill>
  );
};

// =====================================================================================================================
// 2+3. The app on a phone (3D orbit, the list scrolls, the name as plain text), then the same app on other systems.
//      From the pull-back on, the vault and its sync lines are on screen and the other devices are visible as dim
//      outlines; each one LIGHTS UP when it is named. Big 2x2 grid in screen space, no overlap, all above 1270.
export type DevicesProps = { dur: number; name: number; devPhone: number; dev1: number; dev2: number; dev3: number; appName: string };
export const DevicesScene: React.FC<DevicesProps> = ({ dur, name, devPhone, dev1, dev2, dev3, appName }) => {
  const t = useT();
  // wide shot = world coordinates = screen coordinates (camera centre 540,960 at z 1)
  const V = { x: 540, y: 350 }, L = { x: 285, y: 610 }, D = { x: 795, y: 600 }, P = { x: 285, y: 1040 }, T = { x: 795, y: 1050 };
  const nameIn = rise(t, name, 0.35);
  const wide = rise(t, devPhone, 0.9);
  const red = interpolate(t, [dur - 0.75, dur - 0.5], [0, 1], cl);
  const lit = (at: number) => rise(t, at, 0.35);
  const devs = [
    { p: P, on: 1 }, { p: L, on: lit(dev1) }, { p: D, on: lit(dev2) }, { p: T, on: lit(dev3) },
  ];
  // 3D orbit of the phone while it is alone on screen, settles flat when the camera pulls back
  const orbitY = (1 - wide) * (-16 + 30 * interpolate(t, [0, devPhone], [0, 1], { ...cl, easing: Easing.inOut(Easing.sin) }));
  const orbitX = (1 - wide) * (6 - 4 * interpolate(t, [0, devPhone], [0, 1], cl));
  const scroll = interpolate(t, [name + 0.2, devPhone + 1.5], [0, 260], { ...cl, easing: Easing.inOut(Easing.cubic) }) + interpolate(t, [devPhone + 1.5, dur], [0, 140], cl);
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <World
        keys={[
          { t: 0, x: P.x, y: P.y + 95, z: 2.1 },
          { t: name + 0.45, x: P.x + 10, y: P.y + 90, z: 1.95 },
          { t: devPhone, x: P.x + 30, y: P.y + 70, z: 1.85 },
          { t: devPhone + 0.9, x: 540, y: 960, z: 1.0, ease: Easing.bezier(0.5, 0, 0.1, 1) },
          { t: dev3 + 0.3, x: 548, y: 958, z: 1.02 },
          { t: dur - 0.45, x: 540, y: 960, z: 1.0 },
          { t: dur, x: V.x, y: V.y + 200 / 2.2, z: 2.2, ease: Easing.bezier(0.6, 0, 0.9, 0.5) },
        ]}
      >
        <Layer depth={0.25}><FarLayer w={3200} /></Layer>
        <Layer depth={0.6}>
          {[[60, 230], [1020, 250], [40, 820], [1040, 840]].map(([x, y], i) => (
            <At key={i} x={x} y={y + Math.sin(t + i) * 10} style={{ opacity: 0.45 }}><PassChip w={170} /></At>
          ))}
        </Layer>
        <Layer depth={1}>
          {/* sync lines: on screen from the pull-back, dim until the device is named, red at the end */}
          <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", opacity: wide }}>
            {devs.map((d, k) => {
              const col = red > 0.5 ? C.accent2 : d.on > 0.5 ? C.accent : "rgba(255,255,255,0.18)";
              return (
                <path key={k} d={`M${V.x} ${V.y} C ${V.x} ${(V.y + d.p.y) / 2}, ${d.p.x} ${(V.y + d.p.y) / 2}, ${d.p.x} ${d.p.y}`} fill="none" stroke={col}
                  strokeWidth={9} strokeLinecap="round" strokeDasharray="22 18" strokeDashoffset={-t * 110}
                  style={{ filter: d.on > 0.5 || red > 0.5 ? `drop-shadow(0 0 12px ${red > 0.5 ? "rgba(255,51,102,0.8)" : "rgba(255,79,26,0.7)"})` : undefined }} />
              );
            })}
          </svg>
          {/* the shared vault */}
          <At x={V.x} y={V.y} style={{ opacity: wide, scale: String(0.8 + 0.2 * wide) }}>
            <Vault size={210} danger={red} glow={1 + red} />
          </At>
          {/* other systems: dim outlines first, lit when named */}
          {[
            { at: dev1, p: L, el: <Laptop w={440}><AppUI name={appName} scale={0.5} rows={6} scroll={scroll * 0.5} dim={1 - lit(dev1)} /></Laptop> },
            { at: dev2, p: D, el: <Desktop w={430}><AppUI name={appName} scale={0.48} rows={6} scroll={scroll * 0.4} dim={1 - lit(dev2)} /></Desktop> },
            { at: dev3, p: T, el: <Tablet w={270}><AppUI name={appName} scale={0.42} rows={9} scroll={scroll * 0.6} dim={1 - lit(dev3)} /></Tablet> },
          ].map((d, k) => (
            <At key={k} x={d.p.x} y={d.p.y} style={{ opacity: wide * (0.45 + 0.55 * lit(d.at)), scale: String((0.92 + 0.08 * wide) * (1 + 0.06 * Math.sin(Math.PI * rise(t, d.at, 0.5)))) }}>
              {d.el}
            </At>
          ))}
          {/* the phone of scene 2 (3D orbit, list scrolling) */}
          <At x={P.x} y={P.y} style={{ transform: `perspective(1400px) rotateY(${orbitY}deg) rotateX(${orbitX}deg)` }}>
            <Phone w={200} glow={0.3 * (1 - wide)}>
              <AppUI name={nameIn > 0.02 ? appName : undefined} scale={0.49} rows={14} scroll={scroll} />
            </Phone>
          </At>
        </Layer>
        <Layer depth={1.35}><ForeSpecks t={t} /></Layer>
      </World>
    </AbsoluteFill>
  );
};

// =====================================================================================================================
// 4. Attack: packets come from outside (top and sides) and STOP at a ring around the vault (nothing gets in).
export type AttackProps = { dur: number; say: number; hit: number };
export const AttackScene: React.FC<AttackProps> = ({ dur, say, hit }) => {
  const t = useT();
  const VX = 540, VY = 760, R = 330;
  const shrink = interpolate(t, [dur - 0.4, dur], [1, 0.4], { ...cl, easing: Easing.bezier(0.6, 0, 0.2, 1) });
  const ringO = interpolate(t, [dur - 0.4, dur - 0.1], [1, 0], cl);
  const flash = interpolate(t, [hit, hit + 0.06, hit + 0.4], [0, 0.55, 0], cl);
  const N = 12;
  const packets = Array.from({ length: N }, (_, i) => {
    // packets come from the top and the sides only (never from under the captions)
    const ang = ((165 + (i / (N - 1)) * 210) * Math.PI) / 180;
    const start = say - 0.25 + (i % 6) * 0.24 + (i >= 6 ? 0.35 : 0);
    const p = interpolate(t, [start, start + 0.55], [0, 1], { ...cl, easing: Easing.in(Easing.quad) });
    const r = 1050 - (1050 - (R + 18)) * p;
    const spark = interpolate(t, [start + 0.55, start + 0.95], [1, 0], cl);
    return { a: ang, p, r, spark, x: VX + Math.cos(ang) * r, y: VY + Math.sin(ang) * r, hitNow: p >= 1 };
  });
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <World keys={[{ t: 0, x: 540, y: 960, z: 1 }, { t: hit, x: 540, y: 950, z: 1.06 }, { t: dur, x: 540, y: 955, z: 1.0 }]} hits={[hit]} amp={22}>
        <Layer depth={0.25}><FarLayer tint="rgba(255,51,102,0.22)" /></Layer>
        <Layer depth={0.6}>
          <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
            {packets.map((k, i) => (
              <g key={i} opacity={k.p > 0 && !k.hitNow ? 1 : 0}>
                <line x1={VX + Math.cos(k.a) * (k.r + 140)} y1={VY + Math.sin(k.a) * (k.r + 140)} x2={k.x} y2={k.y} stroke="rgba(255,51,102,0.55)" strokeWidth={8} strokeLinecap="round" />
                <circle cx={k.x} cy={k.y} r={16} fill={C.accent2} style={{ filter: "drop-shadow(0 0 14px rgba(255,51,102,0.9))" }} />
              </g>
            ))}
          </svg>
        </Layer>
        <Layer depth={1}>
          <svg data-proto="v" width={2 * (R + 30)} height={2 * (R + 30)} style={{ position: "absolute", left: VX - R - 30, top: VY - R - 30, overflow: "visible", opacity: ringO }}>
            <circle cx={R + 30} cy={R + 30} r={R} fill="rgba(255,79,26,0.05)" stroke={C.accent} strokeWidth={10} strokeDasharray="4 22" strokeLinecap="round" />
            <circle cx={R + 30} cy={R + 30} r={R + 26} fill="none" stroke="rgba(255,79,26,0.25)" strokeWidth={4} />
          </svg>
          <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", opacity: ringO }}>
            {packets.map((k, i) =>
              k.hitNow && k.spark > 0 ? (
                <g key={i} opacity={k.spark}>
                  {[0, 1, 2, 3, 4].map((j) => {
                    const b = k.a + Math.PI + (j - 2) * 0.35;
                    const d = 18 + (1 - k.spark) * 70;
                    return <line key={j} x1={k.x} y1={k.y} x2={k.x + Math.cos(b) * -d} y2={k.y + Math.sin(b) * -d} stroke="#FFB199" strokeWidth={6} strokeLinecap="round" />;
                  })}
                </g>
              ) : null,
            )}
          </svg>
          <At x={VX} y={VY} style={{ scale: String(shrink) }}>
            <Vault size={460} danger={t >= hit ? 1 : 0} glow={1.4 + flash} />
          </At>
          <At x={VX} y={345} style={{ opacity: rise(t, say, 0.3) * ringO, translate: `-50% ${-50 + (1 - rise(t, say, 0.3)) * 30}%` }}>
            <Label size={96}>هجوم <span style={{ color: C.accent2 }}>سايبري</span></Label>
          </At>
        </Layer>
        <Layer depth={1.35}><ForeSpecks t={t} /></Layer>
      </World>
      <AbsoluteFill style={{ background: "rgba(255,51,102,0.5)", mixBlendMode: "screen", opacity: flash * 0.6 }} />
      <AbsoluteFill style={{ boxShadow: `inset 0 0 ${220 + 120 * flash}px rgba(255,51,102,${0.3 + 0.35 * flash})` }} />
    </AbsoluteFill>
  );
};

// =====================================================================================================================
// 5. The users: starts on the lock of the centre user's phone (match with the shrunk vault), pulls back to 3 people
//    (simple faces, hands holding phones); their screens light their faces when "كيشوفو" is said; then the camera
//    pushes into the centre phone screen.
export type UsersProps = { dur: number; users: number; look: number };
export const UsersScene: React.FC<UsersProps> = ({ dur, users, look }) => {
  const t = useT();
  const W = 470, H = W * 1.4, BOTTOM = 1250;
  const Y0 = BOTTOM - H;
  const lock = { x: 540, y: Y0 + 352 * (W / 300) };
  const lit = rise(t, look, 0.25);
  const lookDown = rise(t, look - 0.1, 0.3);
  const side = rise(t, users - 0.25, 0.45);
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <World
        keys={[
          { t: 0, x: lock.x, y: lock.y + 200 / 4.2, z: 4.2 },
          { t: users + 0.2, x: 540, y: 960, z: 1.0, ease: Easing.bezier(0.16, 1, 0.3, 1) },
          { t: dur - 0.3, x: 548, y: 955, z: 1.04 },
          { t: dur, x: lock.x, y: lock.y - 20, z: 5.5, ease: Easing.bezier(0.7, 0, 0.9, 0.5) },
        ]}
      >
        <Layer depth={0.25}><FarLayer /></Layer>
        <Layer depth={0.6}>
          {[-1, 1].map((s) => (
            <div key={s} data-proto="v" style={{ position: "absolute", left: 540 + s * 300 - 180, top: BOTTOM - 360 * 1.4 - 10, opacity: side, translate: `${(1 - side) * s * 60}px 0` }}>
              <Character id={`s${s}`} w={360} skin={s < 0 ? "#E0AC8A" : "#8D5B3E"} hair={s < 0 ? "#5A3A22" : "#141012"} shirt={s < 0 ? "#5B4A8C" : "#2F6E73"} lit={lit} look={lookDown} />
            </div>
          ))}
        </Layer>
        <Layer depth={1}>
          <div data-proto="v" style={{ position: "absolute", left: 540 - W / 2, top: Y0 }}>
            <Character id="c" w={W} skin="#B97A5A" hair="#22181A" shirt="#7A3F45" lit={lit} look={lookDown} />
          </div>
        </Layer>
        <Layer depth={1.35}><ForeSpecks t={t} /></Layer>
      </World>
      <AbsoluteFill style={{ background: "radial-gradient(45% 30% at 50% 50%, rgba(255,79,26,0.18), transparent 70%)", opacity: lit }} />
    </AbsoluteFill>
  );
};

// =====================================================================================================================
// 6. Inside the phone: the account, and unknown devices reaching it, one per spoken word. Label from the script.
export type AlertsProps = { dur: number; notif: number[] };
const KINDS: ("laptop" | "phone" | "desktop" | "tablet")[] = ["laptop", "phone", "desktop", "tablet"];
export const AlertsScene: React.FC<AlertsProps> = ({ dur, notif }) => {
  const t = useT();
  const A = { x: 540, y: 760 };
  const spots = [{ x: 270, y: 500 }, { x: 810, y: 500 }, { x: 270, y: 1030 }, { x: 810, y: 1030 }];
  return (
    <AbsoluteFill style={{ background: "#101017" }}>
      <World keys={[{ t: 0, x: 540, y: 760, z: 1.3 }, { t: 0.45, x: 540, y: 960, z: 1.0 }, { t: dur, x: 540, y: 950, z: 1.06 }]} hits={notif} amp={9}>
        <Layer depth={0.25}><FarLayer tint="rgba(255,51,102,0.10)" /></Layer>
        <Layer depth={0.6}>
          <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
            {spots.map((s, i) => {
              const on = rise(t, notif[i] ?? 99, 0.35);
              return (
                <line key={i} x1={s.x} y1={s.y} x2={s.x + (A.x - s.x) * on} y2={s.y + (A.y - s.y) * on} stroke={C.accent2} strokeWidth={8}
                  strokeDasharray="18 14" strokeDashoffset={-t * 90} strokeLinecap="round" opacity={on > 0 ? 0.9 : 0} />
              );
            })}
          </svg>
        </Layer>
        <Layer depth={1}>
          <At x={A.x} y={A.y}>
            <div style={{ width: 300, height: 300, borderRadius: "50%", background: "linear-gradient(160deg,#2A2833,#16151C)", border: `8px solid ${notif.some((n) => t >= n) ? C.accent2 : C.accent}`,
              display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 30px 80px rgba(0,0,0,0.6), 0 0 60px rgba(255,51,102,0.25)" }}>
              <LockGlyph size={150} />
            </div>
          </At>
          {spots.map((s, i) => {
            const p = springIn(t, notif[i] ?? 99, 0.55);
            return (
              <At key={i} x={s.x} y={s.y} style={{ scale: String(p), opacity: Math.min(1, p * 3) }}>
                <div style={{ position: "relative", width: 300, height: 170, borderRadius: 34, background: "linear-gradient(160deg,#2C2A35,#1A1920)", border: "3px solid rgba(255,51,102,0.7)",
                  boxShadow: "0 24px 60px rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <DeviceGlyph kind={KINDS[i]} size={110} />
                  <div style={{ position: "absolute", top: -26, right: -26, width: 76, height: 76, borderRadius: "50%", background: C.accent2, color: "#fff", fontFamily: FONT_AR, fontWeight: 1000, fontSize: 50,
                    display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 8px 20px rgba(255,51,102,0.6)" }}>؟</div>
                </div>
              </At>
            );
          })}
          <At x={540} y={345} style={{ opacity: rise(t, notif[0] - 0.05, 0.3) }}>
            <Label size={92}>أجهزة <span style={{ color: C.accent2 }}>مجهولة</span></Label>
          </At>
        </Layer>
        <Layer depth={1.35}><ForeSpecks t={t} /></Layer>
      </World>
    </AbsoluteFill>
  );
};
