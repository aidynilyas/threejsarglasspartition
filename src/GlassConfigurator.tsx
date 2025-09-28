import React, { useMemo, useRef, useState, useEffect } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { OrbitControls, Environment, ContactShadows } from "@react-three/drei";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";

/**
 * Glass Partition Configurator — v1.0 (bottom swipable menu + pop-up sheets)
 *
 * UI spec (mobile & desktop):
 *  - Bottom, horizontally swipable action bar INSIDE the viewport (Add Door, Add Frame, Glass Config, Export)
 *  - "Pop menu" = centered sheet over the 3D view (second screenshot vibe). Blocks scene interaction while open
 *  - On first load, force-open a Dimensions sheet asking for width & height
 *  - Inputs don't hijack OrbitControls (pointer events handled)
 */

type ModalKind =
  | "none"
  | "dimensions"
  | "door"
  | "frame"
  | "glass";

function inchesToMeters(inches: number) {
  return inches / 39.37;
}

function useRendererSetup() {
  const { gl } = useThree();
  useEffect(() => {
    gl.outputColorSpace = THREE.SRGBColorSpace;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.physicallyCorrectLights = true;
  }, [gl]);
}

function GlassPane({
  widthIn,
  heightIn,
  thicknessIn = 0.5,
  tint = "#cfeee0",
}: {
  widthIn: number;
  heightIn: number;
  thicknessIn?: number; // inches
  tint?: string; // attenuation color (subtle green)
}) {
  const paneRef = useRef<THREE.Mesh>(null!);

  const widthM = useMemo(() => inchesToMeters(widthIn || 1), [widthIn]);
  const heightM = useMemo(() => inchesToMeters(heightIn || 1), [heightIn]);
  const thickM = useMemo(() => inchesToMeters(thicknessIn || 0.5), [thicknessIn]);

  const glassMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        transmission: 1.0, // real transparency
        thickness: Math.max(thickM, 0.008),
        ior: 1.5,
        roughness: 0.05,
        metalness: 0.0,
        reflectivity: 0.9,
        clearcoat: 0.2,
        clearcoatRoughness: 0.1,
        attenuationColor: new THREE.Color(tint),
        attenuationDistance: 2.0,
      }),
    [thickM, tint]
  );

  return (
    <group position={[0, heightM / 2, 0]}>
      <mesh ref={paneRef} castShadow>
        <boxGeometry args={[widthM, heightM, Math.max(thickM, 0.008)]} />
        <primitive object={glassMat} attach="material" />
      </mesh>
    </group>
  );
}

function Scene({
  widthIn,
  heightIn,
  tint,
}: {
  widthIn: number;
  heightIn: number;
  tint: string;
}) {
  useRendererSetup();
  return (
    <>
      <Environment preset="apartment" background />
      <ambientLight intensity={0.4} />
      <directionalLight position={[3, 5, 2]} intensity={1.0} castShadow />
      <ContactShadows position={[0, 0, 0]} opacity={0.3} blur={2.5} far={10} resolution={1024} />
      <GlassPane widthIn={widthIn} heightIn={heightIn} tint={tint} />
      <OrbitControls makeDefault enableDamping dampingFactor={0.05} />
    </>
  );
}

// Reusable pop-sheet (modal) that sits centered over the Canvas
function PopSheet({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <div
      className="absolute inset-0 z-20 flex items-center justify-center"
      onPointerDown={onClose}
    >
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="relative w-[92vw] max-w-md rounded-2xl bg-white text-black shadow-2xl border border-black/10 p-4 sm:p-6"
        onPointerDown={stop}
      >
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button
            onClick={onClose}
            className="rounded-full px-3 py-1 text-sm bg-black text-white hover:opacity-90"
          >
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Pill-style action button used in the bottom swipable bar
function ActionPill({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="shrink-0 snap-center px-4 py-2 rounded-full bg-white text-black text-sm font-medium border border-white/20 hover:opacity-90"
    >
      {label}
    </button>
  );
}

export default function GlassConfigurator() {
  const [widthIn, setWidthIn] = useState(60); // defaults (overridden by first-run UX)
  const [heightIn, setHeightIn] = useState(96);
  const [tint, setTint] = useState<string>("#cfeee0");
  const [exporting, setExporting] = useState(false);

  const [modal, setModal] = useState<ModalKind>("none");

  // First-load: force the Dimensions pop sheet
  useEffect(() => {
    setModal("dimensions");
  }, []);

  // GLB export hooks
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  function ExportHook() {
    const { scene, camera } = useThree();
    useEffect(() => {
      sceneRef.current = scene;
      cameraRef.current = camera as THREE.PerspectiveCamera;
    }, [scene, camera]);
    return null;
  }

  const onExportGLB = async () => {
    if (!sceneRef.current) return;
    setExporting(true);
    try {
      const exporter = new GLTFExporter();
      exporter.parse(
        sceneRef.current,
        (glb: ArrayBuffer) => {
          const blob = new Blob([glb], { type: "model/gltf-binary" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `glass_${widthIn}x${heightIn}in.glb`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          setExporting(false);
        },
        { binary: true, onlyVisible: true }
      );
    } catch (e) {
      console.error("Export failed", e);
      setExporting(false);
    }
  };

  // Helpers to avoid OrbitControls while interacting with inputs
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div className="w-full min-h-screen flex flex-col bg-[#0b0b0c] text-white">
      <header className="p-4 md:p-6 border-b border-white/10 text-center">
        <h1 className="text-2xl md:text-3xl font-semibold">Visualize your dream glass partition</h1>
      </header>

      {/* Viewport with internal overlays */}
      <main className="relative flex-1" style={{ height: "calc(100vh - 96px)" }}>
        <Canvas shadows camera={{ position: [2.5, 2, 4], fov: 45 }} style={{ width: "100%", height: "100%" }}>
          <ExportHook />
          <Scene widthIn={widthIn} heightIn={heightIn} tint={tint} />
        </Canvas>

        {/* Bottom swipable action bar */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3">
          <div className="pointer-events-auto mx-auto w-full max-w-4xl rounded-2xl bg-black/60 backdrop-blur border border-white/10 shadow-lg">
            <div className="flex gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory p-3">
              <ActionPill label="Add a door" onClick={() => setModal("door")} />
              <ActionPill label="Add a frame" onClick={() => setModal("frame")} />
              <ActionPill label="Glass config" onClick={() => setModal("glass")} />
              <ActionPill label={exporting ? "Exporting…" : "Export GLB"} onClick={onExportGLB} />
            </div>
          </div>
        </div>

        {/* Pop menus */}
        {modal === "dimensions" && (
          <PopSheet title="Enter opening size (inches)" onClose={() => setModal("none")}> 
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm mb-1">Width</label>
                <input
                  type="number"
                  min={6}
                  max={240}
                  step={0.5}
                  value={widthIn}
                  onChange={(e) => setWidthIn(parseFloat(e.target.value || "0"))}
                  onPointerDown={stop}
                  onWheel={stop}
                  className="w-full rounded-md bg-black/5 px-3 py-2 outline-none border border-black/10"
                />
              </div>
              <div>
                <label className="block text-sm mb-1">Height</label>
                <input
                  type="number"
                  min={12}
                  max={144}
                  step={0.5}
                  value={heightIn}
                  onChange={(e) => setHeightIn(parseFloat(e.target.value || "0"))}
                  onPointerDown={stop}
                  onWheel={stop}
                  className="w-full rounded-md bg-black/5 px-3 py-2 outline-none border border-black/10"
                />
              </div>
            </div>
            <p className="text-xs text-black/70 mt-3">Values are inches; model scales internally to meters for AR.</p>
            <div className="mt-4 flex justify-end">
              <button
                onClick={() => setModal("none")}
                className="px-4 py-2 rounded-lg bg-black text-white"
              >
                Continue
              </button>
            </div>
          </PopSheet>
        )}

        {modal === "door" && (
          <PopSheet title="Add a door" onClose={() => setModal("none")}>
            <div className="grid gap-2">
              {[
                "Single swing",
                "Double swing",
                "Single sliding",
                "Double sliding",
              ].map((opt) => (
                <button
                  key={opt}
                  onClick={() => {
                    // TODO: add door subtype into scene
                    console.log("Door selected:", opt);
                    setModal("none");
                  }}
                  className="w-full text-left px-4 py-3 rounded-lg bg-black/5 hover:bg-black/10 border border-black/10"
                >
                  {opt}
                </button>
              ))}
            </div>
          </PopSheet>
        )}

        {modal === "frame" && (
          <PopSheet title="Add a frame" onClose={() => setModal("none")}>
            <div className="grid gap-2">
              {[
                "7/8\" frame",
                "Double frame",
                "Tubing (2\" x 2\")",
              ].map((opt) => (
                <button
                  key={opt}
                  onClick={() => {
                    // TODO: add frame subtype into scene
                    console.log("Frame selected:", opt);
                    setModal("none");
                  }}
                  className="w-full text-left px-4 py-3 rounded-lg bg-black/5 hover:bg-black/10 border border-black/10"
                >
                  {opt}
                </button>
              ))}
            </div>
          </PopSheet>
        )}

        {modal === "glass" && (
          <PopSheet title="Glass configuration" onClose={() => setModal("none")}>
            <div className="grid gap-2">
              <button
                onClick={() => {
                  setTint("#cfeee0"); // standard clear (slight green)
                  setModal("none");
                }}
                className="w-full text-left px-4 py-3 rounded-lg bg-black/5 hover:bg-black/10 border border-black/10"
              >
                Standard clear (slight green)
              </button>
              <button
                onClick={() => {
                  setTint("#e9ffff"); // low-iron (extra clear)
                  setModal("none");
                }}
                className="w-full text-left px-4 py-3 rounded-lg bg-black/5 hover:bg-black/10 border border-black/10"
              >
                Low iron (extra clear)
              </button>
              <button
                onClick={() => {
                  // Reeded/fluted would be a different material/normal map; placeholder for now
                  console.log("Glass: reeded");
                  setModal("none");
                }}
                className="w-full text-left px-4 py-3 rounded-lg bg-black/5 hover:bg-black/10 border border-black/10"
              >
                Reeded (vertical fluted)
              </button>
              <button
                onClick={() => {
                  // Frosted could be simulated by higher roughness / lower transmission
                  console.log("Glass: frosted");
                  setModal("none");
                }}
                className="w-full text-left px-4 py-3 rounded-lg bg-black/5 hover:bg-black/10 border border-black/10"
              >
                Frosted (privacy)
              </button>
            </div>
          </PopSheet>
        )}
      </main>

      <footer className="p-4 text-xs text-white/60 border-t border-white/10 text-center">
        Built with React, @react-three/fiber, drei, and three.js. — v1.0
      </footer>
    </div>
  );
}
