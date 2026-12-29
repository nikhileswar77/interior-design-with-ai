import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Info, Ruler, Trash2, Video, VideoOff } from 'lucide-react';
import { createCustomRoomScene } from '../lib/sceneLogic';
import type { SceneDocument } from '../types/scene';

interface ScanRoomViewProps {
  onGenerateFromMeasurements: (scene: SceneDocument) => void;
  onOpenPhoto?: () => void;
}

interface ScanCapabilities {
  cameraApi: boolean;
  webXr: boolean;
  arSessionSupported: boolean | null;
  checking: boolean;
}

export function ScanRoomView({ onGenerateFromMeasurements, onOpenPhoto }: ScanRoomViewProps) {
  const [caps, setCaps] = useState<ScanCapabilities>({
    cameraApi: false,
    webXr: false,
    arSessionSupported: null,
    checking: true,
  });

  const [roomName, setRoomName] = useState('Measured Existing Room');
  const [width, setWidth] = useState(4.8);
  const [length, setLength] = useState(4.2);
  const [height, setHeight] = useState(2.85);
  const [windows, setWindows] = useState(1);
  const [doors, setDoors] = useState(1);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [referencePhotos, setReferencePhotos] = useState<{ id: string; url: string; label: string }[]>([]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setCameraError('Camera access is not available in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 30);
    } catch {
      setCameraError('Camera permission denied or no camera device detected.');
    }
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(960, video.videoWidth);
    canvas.height = Math.round((canvas.width / video.videoWidth) * video.videoHeight);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', 0.8);
    setReferencePhotos((prev) => [
      ...prev.slice(-5),
      { id: `ref_${Date.now()}`, url, label: `Wall angle ${prev.length + 1}` },
    ]);
  };

  useEffect(() => {
    let active = true;
    const cameraApi = Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');
    const xr = (navigator as Navigator & { xr?: { isSessionSupported: (mode: string) => Promise<boolean> } }).xr;
    const webXr = Boolean(xr && typeof xr.isSessionSupported === 'function');

    if (webXr && xr) {
      xr.isSessionSupported('immersive-ar')
        .then((supported) => {
          if (active) setCaps({ cameraApi, webXr: true, arSessionSupported: supported, checking: false });
        })
        .catch(() => {
          if (active) setCaps({ cameraApi, webXr: true, arSessionSupported: false, checking: false });
        });
    } else {
      setCaps({ cameraApi, webXr: false, arSessionSupported: false, checking: false });
    }
    return () => {
      active = false;
    };
  }, []);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const scene = createCustomRoomScene({
      name: roomName,
      roomType: 'living',
      width,
      length,
      height,
      windowCount: windows,
      doorCount: doors,
      wallFinish: 'warm_stone',
      floorMaterial: 'european_oak',
    });
    onGenerateFromMeasurements(scene);
  };

  return (
    <main className="mx-auto max-w-[1200px] px-5 py-12 sm:px-8 lg:py-16">
      <div className="border-b border-[#E0DAD0] pb-8 dark:border-[#322F29]">
        <p className="text-xs font-medium text-[#8A7152] dark:text-[#B59C7A]">Room Capture</p>
        <h1 className="mt-2 font-display text-4xl font-medium tracking-tight text-[#1C1B19] dark:text-[#F2EFE9] sm:text-5xl">
          Bring an existing room into the studio
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
          Standard web browsers cannot reconstruct millimeter-accurate 3D room geometry from a plain camera feed alone. We check your device capabilities transparently and provide a fast manual measurement fallback.
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Device capability readout */}
        <section className="space-y-6 lg:col-span-5">
          <div className="border border-[#E0DAD0] bg-white p-6 dark:border-[#322F29] dark:bg-[#1B1A17]">
            <h2 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
              Device capability check
            </h2>
            <dl className="mt-5 space-y-4 text-sm">
              <div className="flex items-start justify-between gap-4 border-b border-[#EFECE6] pb-3 dark:border-[#2A2823]">
                <dt className="text-[#5F5B53] dark:text-[#A6A096]">Browser camera API</dt>
                <dd className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  {caps.checking ? 'Checking…' : caps.cameraApi ? 'Available' : 'Not available'}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4 border-b border-[#EFECE6] pb-3 dark:border-[#2A2823]">
                <dt className="text-[#5F5B53] dark:text-[#A6A096]">WebXR spatial API</dt>
                <dd className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  {caps.checking ? 'Checking…' : caps.webXr ? 'Present' : 'Unsupported'}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="text-[#5F5B53] dark:text-[#A6A096]">Immersive AR / Depth scan</dt>
                <dd className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  {caps.checking
                    ? 'Checking…'
                    : caps.arSessionSupported
                      ? 'Supported'
                      : 'Unavailable on this device'}
                </dd>
              </div>
            </dl>
            <div className="mt-5 flex items-start gap-2.5 bg-[#EFECE6] p-3.5 text-xs leading-relaxed text-[#5F5B53] dark:bg-[#24221E] dark:text-[#A6A096]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#8A7152]" />
              <span>
                Native LiDAR / RoomPlan capture requires supported mobile hardware. On desktop or standard browsers, use the guided measurement builder to create an exact editable shell.
              </span>
            </div>
          </div>

          <div className="border border-[#E0DAD0] bg-white p-6 dark:border-[#322F29] dark:bg-[#1B1A17]">
            <h3 className="flex items-center gap-2 font-display text-xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
              <Camera className="h-4 w-4 text-[#8A7152]" />
              Guided capture checklist
            </h3>
            <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
              {[
                'Measure wall-to-wall width and length at baseboard level.',
                'Measure floor-to-ceiling height in one clear corner.',
                'Note window wall offsets and door opening widths.',
                'Enter dimensions on the right to generate your editable 3D room.',
              ].map((step) => (
                <li key={step} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#565A42] dark:text-[#B59C7A]" />
                  <span>{step}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="border border-[#E0DAD0] bg-white p-6 dark:border-[#322F29] dark:bg-[#1B1A17]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-display text-xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                <Camera className="h-4 w-4 text-[#8A7152]" />
                Reference photo capture
              </h3>
              {caps.cameraApi && (
                <button
                  type="button"
                  onClick={() => (cameraActive ? stopCamera() : void startCamera())}
                  className="inline-flex items-center gap-1.5 rounded-sm border border-[#D8D1C6] px-2.5 py-1 text-[11px] font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
                >
                  {cameraActive ? <VideoOff className="h-3.5 w-3.5" /> : <Video className="h-3.5 w-3.5" />}
                  {cameraActive ? 'Stop camera' : 'Open camera'}
                </button>
              )}
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
              Captures visual reference photos of your room while measuring. Reference photos do not perform automated 3D mesh or LiDAR reconstruction.
            </p>
            {cameraError && (
              <p className="mt-2.5 rounded-sm border border-[#E0C8C5] bg-[#FBECEB] px-2.5 py-1.5 text-[11px] text-[#7D2B24] dark:border-[#513230] dark:bg-[#2C1E1C] dark:text-[#E59890]">
                {cameraError}
              </p>
            )}
            {cameraActive && (
              <div className="mt-3 space-y-2">
                <div className="overflow-hidden rounded-sm border border-[#E0DAD0] bg-black dark:border-[#322F29]">
                  <video ref={videoRef} playsInline muted className="aspect-video w-full object-cover" />
                </div>
                <button
                  type="button"
                  onClick={capturePhoto}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm bg-[#1C1B19] py-2 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Capture wall snapshot
                </button>
              </div>
            )}
            {referencePhotos.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2">
                {referencePhotos.map((p) => (
                  <div key={p.id} className="group relative overflow-hidden rounded-sm border border-[#E0DAD0] dark:border-[#322F29]">
                    <img src={p.url} alt={p.label} className="aspect-square w-full object-cover" />
                    <button
                      type="button"
                      aria-label={`Remove ${p.label}`}
                      onClick={() => setReferencePhotos((prev) => prev.filter((item) => item.id !== p.id))}
                      className="absolute right-1 top-1 rounded-sm bg-black/65 p-1 text-white opacity-90 hover:bg-black cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {onOpenPhoto && (
              <button
                type="button"
                onClick={onOpenPhoto}
                className="mt-3 inline-flex w-full items-center justify-center rounded-sm border border-[#D8D1C6] py-2 text-[11px] font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
              >
                Open AI Design from Photo
              </button>
            )}
          </div>
        </section>

        {/* Manual Measurement Fallback Builder */}
        <section className="lg:col-span-7">
          <form
            onSubmit={handleCreate}
            className="border border-[#E0DAD0] bg-white p-6 sm:p-8 dark:border-[#322F29] dark:bg-[#1B1A17]"
          >
            <div className="flex items-center gap-2.5">
              <Ruler className="h-5 w-5 text-[#8A7152]" />
              <h2 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                Manual room measurement entry
              </h2>
            </div>
            <p className="mt-1.5 text-xs text-[#5F5B53] dark:text-[#A6A096]">
              Creates the same shared editable 3D scene representation used by templates and AI editing.
            </p>

            <div className="mt-6 space-y-5">
              <label className="block text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
                Room label
                <input
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-3 py-2 text-sm text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                />
              </label>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <label className="block text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
                  Width (m)
                  <input
                    type="number"
                    step="0.05"
                    min="3"
                    max="14"
                    value={width}
                    onChange={(e) => setWidth(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-3 py-2 font-mono text-sm tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                  />
                </label>
                <label className="block text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
                  Length (m)
                  <input
                    type="number"
                    step="0.05"
                    min="3"
                    max="14"
                    value={length}
                    onChange={(e) => setLength(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-3 py-2 font-mono text-sm tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                  />
                </label>
                <label className="block text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
                  Ceiling height (m)
                  <input
                    type="number"
                    step="0.05"
                    min="2.4"
                    max="4.8"
                    value={height}
                    onChange={(e) => setHeight(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-3 py-2 font-mono text-sm tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <label className="block text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
                  Window count
                  <select
                    value={windows}
                    onChange={(e) => setWindows(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-3 py-2 text-sm text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                  >
                    <option value={0}>0</option>
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                    <option value={3}>3</option>
                  </select>
                </label>
                <label className="block text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
                  Door count
                  <select
                    value={doors}
                    onChange={(e) => setDoors(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-3 py-2 text-sm text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                  >
                    <option value={0}>0</option>
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center justify-between border-t border-[#EFECE6] pt-5 dark:border-[#2A2823]">
                <span className="font-mono text-xs text-[#5F5B53] tabular-nums dark:text-[#A6A096]">
                  Floor area: {(width * length).toFixed(1)} m²
                </span>
                <button
                  type="submit"
                  className="rounded-sm bg-[#1C1B19] px-5 py-2.5 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
                >
                  Open measured room in 3D
                </button>
              </div>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
