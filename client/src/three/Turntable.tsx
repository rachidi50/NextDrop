import { Environment, Lightformer, RoundedBox, Sparkles } from '@react-three/drei';
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { setRate, spectrum } from '@/lib/beat';
import { deck, useDeck } from '@/lib/deck';

const RPM = 3.49; // 33⅓ rpm in rad/s
const CENTER = new THREE.Vector3(-0.42, 0, 0.02);

function canvas(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void) {
  const el = document.createElement('canvas');
  el.width = el.height = size;
  draw(el.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(el);
  t.anisotropy = 8;
  return t;
}
/** Grooves: fine rings with darker gaps between tracks. */
const grooves = () => canvas(1024, (c, s) => {
  c.fillStyle = '#808080'; c.fillRect(0, 0, s, s);
  for (let r = s * 0.17; r < s / 2; r += 1.5) {
    const gap = [0.24, 0.31, 0.385, 0.44].some((g) => Math.abs(r / s - g) < 0.003);
    c.strokeStyle = gap ? '#9a9a9a' : `rgb(${[0, 0, 0].map(() => 90 + Math.round(Math.sin(r * 2.1) * 40 + Math.random() * 34)).join()})`;
    c.lineWidth = 1; c.beginPath(); c.arc(s / 2, s / 2, r, 0, Math.PI * 2); c.stroke();
  }
});
/** Tangent direction per texel: gives vinyl its bow-tie highlights, which stay still while the record turns. */
const brushed = () => {
  const t = canvas(256, (c, s) => {
    const img = c.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const a = Math.atan2(s / 2 - y, x - s / 2) + Math.PI / 2, i = (y * s + x) * 4;
      img.data.set([Math.cos(a) * 127 + 128, Math.sin(a) * 127 + 128, 255, 255], i);
    }
    c.putImageData(img, 0, 0);
  });
  t.colorSpace = THREE.NoColorSpace;
  return t;
};
const labelArt = () => {
  const t = canvas(512, (c, s) => {
    c.fillStyle = '#8B5CF6'; c.fillRect(0, 0, s, s);
    c.lineCap = 'round'; c.lineWidth = 21;
    const k = 6.6, ox = s / 2 - 16 * k, oy = 70;
    for (const [x, a, b] of [[4.5, 13, 17], [10.25, 9.5, 22.5], [16, 3.5, 28.5], [21.75, 9.5, 22.5], [27.5, 13, 17]]) { c.strokeStyle = x === 16 ? '#08080C' : '#fff'; c.beginPath(); c.moveTo(ox + x * k, oy + a * k); c.lineTo(ox + x * k, oy + b * k); c.stroke(); }
    c.fillStyle = '#fff'; c.textAlign = 'center';
    c.font = '700 46px "Space Grotesk Variable", sans-serif'; c.fillText('NextDrop', s / 2, 352);
    c.font = '500 21px "Space Grotesk Variable", sans-serif'; c.fillText('Casablanca   33⅓   Side A', s / 2, 396);
  });
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

function Record() {
  const ref = useRef<THREE.Group>(null), drag = useRef<{ a: number; t: number } | null>(null);
  const maps = useMemo(() => ({ bump: grooves(), aniso: brushed(), label: labelArt() }), []);
  useEffect(() => () => Object.values(maps).forEach((m) => m.dispose()), [maps]);
  useFrame((_, dt) => {
    const { playing, sound } = useDeck.getState();
    if (!drag.current) deck.speed = THREE.MathUtils.damp(deck.speed, playing ? 1 : 0, playing ? 3.2 : 2.2, dt);
    else if (performance.now() - drag.current.t > 60) deck.speed = THREE.MathUtils.damp(deck.speed, 0, 18, dt);
    if (ref.current) ref.current.rotation.y -= deck.speed * RPM * Math.min(dt, 0.05);
    if (sound) setRate(deck.speed);
  });
  const angle = (e: ThreeEvent<PointerEvent>) => { const p = ref.current!.parent!.worldToLocal(e.point.clone()); return Math.atan2(p.z, p.x); };
  return (
    <group position={[CENTER.x, 0.245, CENTER.z]}
      onPointerDown={(e) => { if (e.pointerType === 'touch') return; e.stopPropagation(); (e.target as Element).setPointerCapture(e.pointerId); drag.current = { a: angle(e), t: performance.now() }; document.body.style.cursor = 'grabbing'; }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const a = angle(e), now = performance.now(), dt = Math.max(0.008, (now - drag.current.t) / 1000);
        const d = Math.atan2(Math.sin(a - drag.current.a), Math.cos(a - drag.current.a));
        deck.speed = THREE.MathUtils.clamp(d / dt / RPM, -7, 7);
        drag.current = { a, t: now };
      }}
      onPointerUp={() => { drag.current = null; document.body.style.cursor = ''; }}
      onPointerOver={() => { if (!drag.current) document.body.style.cursor = 'grab'; }} onPointerOut={() => { if (!drag.current) document.body.style.cursor = ''; }}>
      <mesh castShadow><cylinderGeometry args={[1.4, 1.4, 0.022, 128]} /><meshStandardMaterial color="#060608" roughness={0.4} /></mesh>
      <group ref={ref}>
        <mesh rotation-x={-Math.PI / 2} position-y={0.0125} receiveShadow>
          <circleGeometry args={[1.395, 128]} />
          <meshPhysicalMaterial color="#09090c" roughness={0.36} metalness={0.25} bumpMap={maps.bump} bumpScale={0.9} anisotropy={0.95} anisotropyMap={maps.aniso} clearcoat={0.35} clearcoatRoughness={0.3} envMapIntensity={1.5} />
        </mesh>
        <mesh rotation-x={-Math.PI / 2} position-y={0.016}><circleGeometry args={[0.46, 64]} /><meshStandardMaterial map={maps.label} roughness={0.72} /></mesh>
      </group>
      <mesh position-y={0.05}><cylinderGeometry args={[0.028, 0.034, 0.1, 20]} /><meshStandardMaterial color="#d8d8e0" metalness={1} roughness={0.18} /></mesh>
    </group>
  );
}

function Tonearm() {
  const ref = useRef<THREE.Group>(null), progress = useRef(0);
  const curve = useMemo(() => new THREE.CatmullRomCurve3([[0, 0, -0.42], [0, 0, 0], [0.015, 0, 0.7], [0.03, 0, 1.45], [-0.04, -0.015, 1.78], [-0.12, -0.04, 2.04]].map((p) => new THREE.Vector3(...(p as [number, number, number])))), []);
  useFrame((_, dt) => {
    if (!ref.current) return;
    const { playing } = useDeck.getState();
    if (playing) progress.current = (progress.current + dt / 150) % 1;
    const on = -0.4 - progress.current * 0.24, at = playing ? on : 0.06;
    const r = ref.current.rotation;
    r.y = THREE.MathUtils.damp(r.y, at, 2.6, dt);
    r.x = THREE.MathUtils.damp(r.x, Math.abs(r.y - at) > 0.03 ? -0.045 : 0.014, 5, dt); // lifts while travelling
  });
  const steel = <meshStandardMaterial color="#c9c9d4" metalness={1} roughness={0.2} />;
  return (
    <group position={[1.5, 0.17, -1.08]}>
      <mesh castShadow><cylinderGeometry args={[0.34, 0.36, 0.08, 48]} /><meshStandardMaterial color="#1b1b22" metalness={0.8} roughness={0.35} /></mesh>
      <mesh position-y={0.12} castShadow><cylinderGeometry args={[0.15, 0.19, 0.2, 40]} />{steel}</mesh>
      <group ref={ref} position-y={0.24} rotation-y={0.06}>
        <mesh castShadow><tubeGeometry args={[curve, 60, 0.026, 12]} />{steel}</mesh>
        <mesh position-z={-0.4} rotation-x={Math.PI / 2} castShadow><cylinderGeometry args={[0.115, 0.115, 0.24, 32]} /><meshStandardMaterial color="#2a2a33" metalness={0.9} roughness={0.3} /></mesh>
        <mesh position={[-0.15, -0.065, 2.11]} rotation-y={-0.32} castShadow><boxGeometry args={[0.11, 0.045, 0.25]} /><meshStandardMaterial color="#101015" metalness={0.5} roughness={0.4} /></mesh>
        <mesh position={[-0.16, -0.1, 2.16]}><boxGeometry args={[0.06, 0.05, 0.09]} /><meshStandardMaterial color="#FF2D95" emissive="#FF2D95" emissiveIntensity={0.5} /></mesh>
      </group>
    </group>
  );
}

function Deck() {
  const root = useRef<THREE.Group>(null), glow = useRef<THREE.PointLight>(null), led = useRef<THREE.MeshStandardMaterial>(null), strobe = useRef<THREE.InstancedMesh>(null);
  const aim = useRef({ x: 0, y: 0 });
  useEffect(() => {
    // Listens on the window so the deck keeps reacting while the pointer is over the headline.
    const move = (e: PointerEvent) => { aim.current = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1 }; };
    addEventListener('pointermove', move, { passive: true });
    return () => { removeEventListener('pointermove', move); document.body.style.cursor = ''; };
  }, []);
  useEffect(() => {
    const m = new THREE.Matrix4(), n = 90;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; m.makeRotationY(-a).setPosition(Math.cos(a) * 1.5, 0, Math.sin(a) * 1.5); strobe.current!.setMatrixAt(i, m); }
    strobe.current!.instanceMatrix.needsUpdate = true;
  }, []);
  useFrame((s, dt) => {
    const r = root.current!.rotation, k = 1 - Math.exp(-3.5 * dt);
    r.y += (-0.42 + aim.current.x * 0.2 + Math.sin(s.clock.elapsedTime * 0.35) * 0.03 - r.y) * k;
    r.x += (aim.current.y * 0.09 - r.x) * k;
    strobe.current!.rotation.y -= deck.speed * RPM * dt;
    const f = spectrum(), bass = f ? (f[1] + f[2] + f[3]) / 765 : (0.4 + Math.sin(s.clock.elapsedTime * 2) * 0.12) * Math.min(1, Math.abs(deck.speed));
    glow.current!.intensity = THREE.MathUtils.damp(glow.current!.intensity, 3 + bass * 16, 10, dt);
    led.current!.emissiveIntensity = useDeck.getState().playing ? 2.4 : 0.15;
  });
  const metal = <meshStandardMaterial color="#26262f" metalness={0.85} roughness={0.32} />;
  return (
    <group ref={root} rotation-y={-0.42}>
      <RoundedBox args={[4.5, 0.36, 3.4]} radius={0.09} smoothness={5} position-y={-0.04} castShadow receiveShadow><meshPhysicalMaterial color="#17171d" metalness={0.65} roughness={0.42} clearcoat={0.5} clearcoatRoughness={0.35} /></RoundedBox>
      <RoundedBox args={[4.42, 0.02, 3.32]} radius={0.01} position-y={0.145} receiveShadow><meshStandardMaterial color="#1d1d25" metalness={0.75} roughness={0.5} /></RoundedBox>
      <group position={[CENTER.x, 0.19, CENTER.z]}>
        <mesh castShadow receiveShadow><cylinderGeometry args={[1.5, 1.53, 0.08, 128]} /><meshStandardMaterial color="#8f8f9c" metalness={1} roughness={0.24} /></mesh>
        <instancedMesh ref={strobe} args={[undefined, undefined, 90]}><boxGeometry args={[0.05, 0.03, 0.035]} /><meshStandardMaterial color="#e8e8f0" metalness={1} roughness={0.15} /></instancedMesh>
        <mesh position-y={0.042}><cylinderGeometry args={[1.45, 1.45, 0.012, 96]} /><meshStandardMaterial color="#0b0b0f" roughness={0.95} /></mesh>
      </group>
      <Record />
      <Tonearm />
      {/* Start/stop */}
      <group position={[-1.9, 0.17, 1.36]} onClick={(e) => { e.stopPropagation(); useDeck.getState().toggle(); }} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = ''; }}>
        <RoundedBox args={[0.44, 0.06, 0.3]} radius={0.02} castShadow>{metal}</RoundedBox>
        <mesh position={[0, 0.035, 0]}><boxGeometry args={[0.26, 0.012, 0.03]} /><meshStandardMaterial ref={led} color="#00E5FF" emissive="#00E5FF" emissiveIntensity={2} toneMapped={false} /></mesh>
      </group>
      {/* Pitch fader */}
      <group position={[1.82, 0.16, 0.85]}>
        <mesh><boxGeometry args={[0.3, 0.012, 1.2]} /><meshStandardMaterial color="#0c0c10" roughness={0.6} /></mesh>
        {Array.from({ length: 11 }, (_, i) => <mesh key={i} position={[0.1, 0.008, -0.5 + i * 0.1]}><boxGeometry args={[i === 5 ? 0.08 : 0.045, 0.004, 0.008]} /><meshBasicMaterial color={i === 5 ? '#00E5FF' : '#7c7c8c'} /></mesh>)}
        <RoundedBox args={[0.22, 0.09, 0.12]} radius={0.02} position={[-0.02, 0.05, 0]} castShadow><meshStandardMaterial color="#cfcfd9" metalness={0.9} roughness={0.25} /></RoundedBox>
      </group>
      {[[-1.95, -1.4], [1.95, -1.4], [-1.95, 1.4], [1.95, 1.4]].map(([x, z], i) => <mesh key={i} position={[x * 0.95, -0.3, z * 0.95]}><cylinderGeometry args={[0.2, 0.16, 0.18, 32]} />{metal}</mesh>)}
      <pointLight ref={glow} position={[CENTER.x, -0.7, 2.3]} color="#8B5CF6" distance={7} decay={1.6} />
    </group>
  );
}

export default function Turntable({ active }: { active: boolean }) {
  return (
    <Canvas shadows dpr={[1, 1.75]} frameloop={active ? 'always' : 'never'} camera={{ position: [0.2, 4.5, 5.6], fov: 35 }} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }} onCreated={({ camera }) => camera.lookAt(0, -0.1, 0.1)} style={{ touchAction: 'pan-y' }}>
      <ambientLight intensity={0.12} />
      <spotLight position={[3.5, 6, 2.5]} angle={0.5} penumbra={0.9} intensity={70} color="#fff3e6" castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004} />
      <spotLight position={[-5, 3, -3]} angle={0.6} penumbra={1} intensity={60} color="#8B5CF6" />
      <Deck />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.4} receiveShadow><planeGeometry args={[14, 14]} /><shadowMaterial opacity={0.5} /></mesh>
      <Sparkles count={36} scale={[8, 3, 6]} size={1.6} speed={0.25} opacity={0.35} color="#b9a1ff" />
      {/* Studio lights drawn in code: no HDR file to download. */}
      <Environment resolution={256} frames={1}>
        <Lightformer intensity={3.2} position={[0, 5, -3]} scale={[7, 1.2, 1]} color="#ffffff" target={[0, 0, 0]} />
        <Lightformer intensity={5} position={[-6, 2, 1]} scale={[1, 6, 1]} color="#8B5CF6" target={[0, 0, 0]} />
        <Lightformer intensity={2.6} position={[6, 2.5, -1]} scale={[0.7, 5, 1]} color="#FF2D95" target={[0, 0, 0]} />
        <Lightformer intensity={1.4} position={[2, 2, 7]} scale={[6, 0.35, 1]} color="#00E5FF" target={[0, 0, 0]} />
      </Environment>
    </Canvas>
  );
}
