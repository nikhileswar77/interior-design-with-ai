import {
  ArrowRight,
  Box,
  Compass,
  Layers,
  Menu,
  Moon,
  RotateCcw,
  ScanLine,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ROOM_TEMPLATES } from '../lib/templates';
import {
  HeroResidenceScene,
  RESIDENCE_HOTSPOTS,
  type ArchElementInfo,
  type HeroResidenceHandle,
  type ProjectedHotspot,
  type ResidenceStopId,
} from '../three/HeroResidenceScene';
import type { RoomTemplate } from '../types/scene';

const FALLBACK_RESIDENCE_IMG = '/src/assets/images/showcase_evening_penthouse_1798447467546.jpg';
const MATERIALS_FLATLAY_IMG = '/src/assets/images/showcase_materials_flatlay_1798447466371.jpg';

interface LandingViewProps {
  onStartDesigning: () => void;
  onExploreDesigns: () => void;
  onOpenLibrary: () => void;
  onOpenTemplate: (template: RoomTemplate, openAiTab?: boolean) => void;
  onOpenScan: () => void;
  onOpenPlan: () => void;
  onOpenPreferences: () => void;
  onOpenProfile?: () => void;
}

const CHAPTER_STOPS: { id: ResidenceStopId; label: string; scrollFraction: number }[] = [
  { id: 'overview', label: 'Overview', scrollFraction: 0.0 },
  { id: 'courtyard', label: 'Pool', scrollFraction: 0.16 },
  { id: 'living', label: 'Living', scrollFraction: 0.36 },
  { id: 'kitchen', label: 'Kitchen', scrollFraction: 0.68 },
  { id: 'bedroom', label: 'Bedroom', scrollFraction: 0.94 },
];

export function LandingView({
  onStartDesigning,
  onExploreDesigns,
  onOpenLibrary,
  onOpenTemplate,
  onOpenScan,
  onOpenPlan,
  onOpenPreferences,
  onOpenProfile,
}: LandingViewProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const heroRef = useRef<HeroResidenceHandle | null>(null);

  const [sceneReady, setSceneReady] = useState(false);
  const [useFallback, setUseFallback] = useState(false);
  const [eveningMode, setEveningMode] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [activeStop, setActiveStop] = useState<ResidenceStopId>('overview');
  const [selectedHotspotId, setSelectedHotspotId] = useState<ResidenceStopId | null>(null);
  const [selectedElement, setSelectedElement] = useState<ArchElementInfo | null>(null);
  const [hotspots, setHotspots] = useState<ProjectedHotspot[]>([]);
  const [isTransitioningOut, setIsTransitioningOut] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);

  // Sync scroll position inside the sticky 3D track to camera spline progress (0..1)
  useEffect(() => {
    let rafId = 0;
    const updateScroll = () => {
      rafId = 0;
      const el = stageRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const maxScroll = Math.max(1, el.offsetHeight - window.innerHeight);
      const raw = -rect.top / maxScroll;
      const clamped = Math.max(0, Math.min(1, raw));
      setScrollProgress(clamped);

      if (clamped < 0.1) setActiveStop('overview');
      else if (clamped < 0.26) setActiveStop('courtyard');
      else if (clamped < 0.54) setActiveStop('living');
      else if (clamped < 0.82) setActiveStop('kitchen');
      else setActiveStop('bedroom');
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updateScroll);
    };

    updateScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  // Close dialogs with Escape
  useEffect(() => {
    if (!signInOpen && !selectedElement && !selectedHotspotId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (signInOpen) setSignInOpen(false);
        else if (selectedElement) setSelectedElement(null);
        else setSelectedHotspotId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [signInOpen, selectedElement, selectedHotspotId]);

  const handleHotspotsProjected = useCallback((points: ProjectedHotspot[]) => {
    setHotspots(points);
  }, []);

  const handleElementClick = useCallback((info: ArchElementInfo | null) => {
    setSelectedElement(info);
    if (info) setSelectedHotspotId(null);
  }, []);

  const handleSceneReady = useCallback(() => {
    setSceneReady(true);
  }, []);

  const handleSceneFallback = useCallback(() => {
    setUseFallback(true);
    setSceneReady(true);
  }, []);

  const scrollToStageFraction = useCallback((fraction: number) => {
    const el = stageRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.offsetHeight - window.innerHeight);
    const targetTop = el.offsetTop + maxScroll * fraction;
    window.scrollTo({ top: targetTop, behavior: 'smooth' });
  }, []);

  const handleFocusHotspot = useCallback(
    (id: ResidenceStopId) => {
      setActiveStop(id);
      setSelectedElement(null);
      setSelectedHotspotId(id === 'overview' ? null : id);
      heroRef.current?.focusStop(id);
      const chapter = CHAPTER_STOPS.find((c) => c.id === id);
      if (chapter) scrollToStageFraction(chapter.scrollFraction);
    },
    [scrollToStageFraction]
  );

  const handleResetView = useCallback(() => {
    setActiveStop('overview');
    setSelectedHotspotId(null);
    setSelectedElement(null);
    heroRef.current?.resetView();
    scrollToStageFraction(0);
  }, [scrollToStageFraction]);

  const handleStartDesigning = useCallback(() => {
    if (isTransitioningOut) return;
    setIsTransitioningOut(true);
    setSelectedHotspotId(null);
    setSelectedElement(null);
    heroRef.current?.zoomIntoStudio();
    window.setTimeout(() => {
      onStartDesigning();
    }, 480);
  }, [isTransitioningOut, onStartDesigning]);

  const handleExploreExperience = useCallback(() => {
    setActiveStop('living');
    setSelectedElement(null);
    heroRef.current?.focusStop('living');
    scrollToStageFraction(0.34);
  }, [scrollToStageFraction]);

  const activeHotspotDef = useMemo(
    () => RESIDENCE_HOTSPOTS.find((h) => h.id === selectedHotspotId) ?? null,
    [selectedHotspotId]
  );

  const matchedTemplate = useMemo(() => {
    if (!activeHotspotDef?.templateRoomType) return null;
    return ROOM_TEMPLATES.find((t) => t.roomType === activeHotspotDef.templateRoomType) ?? null;
  }, [activeHotspotDef]);

  const activeChapterDef = useMemo(
    () => RESIDENCE_HOTSPOTS.find((h) => h.id === activeStop) ?? RESIDENCE_HOTSPOTS[0],
    [activeStop]
  );

  // Fade hero copy completely when entering Pool or any interior room stop
  const heroOpacity =
    activeStop === 'overview' && !selectedHotspotId
      ? Math.max(0, Math.min(1, 1 - scrollProgress / 0.12))
      : 0;
  const chapterCaptionVisible =
    activeStop !== 'overview' && !selectedHotspotId && !selectedElement;

  const isDarkSurface = eveningMode;

  return (
    <div
      id="top"
      className="min-h-screen bg-[#F6F4F0] text-[#1C1B19] dark:bg-[#131311] dark:text-[#F2EFE9]"
    >
      {/* Minimal 3-Zone Architectural Navigation */}
      <header
        className={`fixed inset-x-0 top-0 z-40 h-16 border-b transition-colors duration-300 ${
          isDarkSurface
            ? 'border-[#33312B] bg-[#161513]/92 text-[#F2EFE9]'
            : 'border-[#DDD6C9] bg-[#F6F4F0]/92 text-[#1C1B19]'
        }`}
      >
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-8 px-5 sm:px-8">
          <button
            type="button"
            onClick={handleResetView}
            className="font-display text-xl sm:text-2xl font-semibold tracking-[0.08em] whitespace-nowrap shrink-0 cursor-pointer"
          >
            GRUHABUDDY
          </button>

          <nav
            aria-label="Primary navigation"
            className={`hidden md:flex items-center gap-8 text-sm font-medium ${
              isDarkSurface ? 'text-[#B9B2A5]' : 'text-[#5C574E]'
            }`}
          >
            <a
              href="#explore"
              onClick={(e) => {
                e.preventDefault();
                handleResetView();
              }}
              className="transition-colors hover:text-[#9A805F] whitespace-nowrap shrink-0"
            >
              Explore
            </a>
            <a
              href="#features"
              className="transition-colors hover:text-[#9A805F] whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#about"
              className="transition-colors hover:text-[#9A805F] whitespace-nowrap shrink-0"
            >
              About
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setSignInOpen(true)}
              className={`hidden md:inline-flex items-center justify-center rounded-sm border px-4 py-1.5 text-xs font-medium tracking-[0.02em] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isDarkSurface
                  ? 'border-[#544F46] text-[#F2EFE9] hover:border-[#B59C7A] hover:text-[#B59C7A]'
                  : 'border-[#1C1B19]/25 text-[#1C1B19] hover:border-[#1C1B19] hover:bg-[#1C1B19] hover:text-[#F6F4F0]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileNavOpen}
              className="inline-flex h-10 w-10 items-center justify-center rounded-sm md:hidden cursor-pointer"
            >
              {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <div
            className={`border-b px-5 py-4 md:hidden ${
              isDarkSurface
                ? 'border-[#33312B] bg-[#161513] text-[#F2EFE9]'
                : 'border-[#DDD6C9] bg-[#F6F4F0] text-[#1C1B19]'
            }`}
          >
            <nav className="flex flex-col gap-1 text-sm font-medium">
              <a
                href="#explore"
                onClick={() => {
                  setMobileNavOpen(false);
                  handleResetView();
                }}
                className="flex min-h-[44px] items-center px-2"
              >
                Explore
              </a>
              <a
                href="#features"
                onClick={() => setMobileNavOpen(false)}
                className="flex min-h-[44px] items-center px-2"
              >
                Features
              </a>
              <a
                href="#about"
                onClick={() => setMobileNavOpen(false)}
                className="flex min-h-[44px] items-center px-2"
              >
                About
              </a>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setSignInOpen(true);
                }}
                className="mt-2 min-h-[44px] rounded-sm bg-[#1C1B19] px-4 text-left text-sm font-medium text-[#F6F4F0]"
              >
                Sign In
              </button>
            </nav>
          </div>
        )}
      </header>

      {/* Immersive Interactive 3D Scroll Experience */}
      <section
        id="explore"
        ref={stageRef}
        aria-label="Interactive 3D architectural residence"
        className="relative h-[340vh] w-full"
      >
        <div
          className={`sticky top-0 h-screen w-full overflow-hidden transition-colors duration-500 ${
            isDarkSurface ? 'bg-[#191C22]' : 'bg-[#DDD6C9]'
          }`}
        >
          {/* Live Interactive 3D Residence Canvas or Honest WebGL Fallback */}
          {useFallback ? (
            <img
              src={FALLBACK_RESIDENCE_IMG}
              alt="GRUHABUDDY modern courtyard residence visualization"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 h-full w-full">
              <HeroResidenceScene
                ref={heroRef}
                activeStop={activeStop}
                scrollProgress={scrollProgress}
                eveningMode={eveningMode}
                onHotspotsProjected={handleHotspotsProjected}
                onElementClick={handleElementClick}
                onReady={handleSceneReady}
                onFallback={handleSceneFallback}
              />
            </div>
          )}

          {/* Measured directional scrims for typography contrast (zero blur over WebGL) */}
          <div
            className="pointer-events-none absolute inset-0 transition-opacity duration-500"
            style={{ opacity: Math.max(0.28, heroOpacity * 0.94) }}
          >
            <div
              className={`absolute inset-0 ${
                isDarkSurface
                  ? 'bg-gradient-to-b from-[#131417]/92 via-[#131417]/55 to-transparent sm:bg-gradient-to-r sm:from-[#131417]/90 sm:via-[#131417]/48 sm:to-transparent'
                  : 'bg-gradient-to-b from-[#EFECE5]/92 via-[#EFECE5]/50 to-transparent sm:bg-gradient-to-r sm:from-[#EFECE5]/88 sm:via-[#EFECE5]/36 sm:to-transparent'
              }`}
            />
            <div
              className={`absolute inset-x-0 bottom-0 h-44 ${
                isDarkSurface
                  ? 'bg-gradient-to-t from-[#131417]/82 to-transparent'
                  : 'bg-gradient-to-t from-[#DDD6C9]/88 to-transparent'
              }`}
            />
          </div>

          {/* Cinematic Brand Introduction / Loading Veil */}
          <div
            className={`pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#1C1B19] text-[#F2EFE9] transition-opacity duration-700 ${
              sceneReady ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <p className="font-display text-3xl font-semibold tracking-[0.2em]">GRUHABUDDY</p>
            <p className="mt-3 text-xs tracking-[0.18em] uppercase text-[#B59C7A]">
              Preparing 3D Residence
            </p>
          </div>

          {/* Zoom-into-studio transition curtain */}
          <div
            className={`pointer-events-none absolute inset-0 z-50 bg-[#1C1B19] transition-opacity duration-500 ${
              isTransitioningOut ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {/* Interactive 3D Projected Spatial Hotspots */}
          {!useFallback && sceneReady && (
            <div
              aria-label="Room hotspots"
              className={`pointer-events-none absolute inset-0 z-10 ${
                scrollProgress < 0.14 ? 'hidden sm:block' : 'block'
              }`}
            >
              {hotspots.map((pt) => {
                if (!pt.visible) return null;
                // Keep hotspot pins cleanly clear of the header bar, hero copy column, and bottom control strip
                const vw = typeof window !== 'undefined' ? window.innerWidth : 1360;
                const vh = typeof window !== 'undefined' ? window.innerHeight : 880;
                const minX = scrollProgress < 0.16 && vw >= 1024 ? 500 : 64;
                const inSafeBounds =
                  pt.x > minX && pt.x < vw - 64 && pt.y > 88 && pt.y < vh - 108;
                if (!inSafeBounds) return null;
                const isSelected = selectedHotspotId === pt.id;
                return (
                  <button
                    key={pt.id}
                    type="button"
                    onClick={() => handleFocusHotspot(pt.id)}
                    style={{
                      transform: `translate3d(${Math.round(pt.x)}px, ${Math.round(pt.y)}px, 0) translate(-50%, -50%)`,
                    }}
                    className={`pointer-events-auto absolute left-0 top-0 inline-flex items-center gap-2 rounded-sm border px-2.5 py-1 text-[11px] font-medium tracking-[0.04em] transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'border-[#9A805F] bg-[#1C1B19] text-[#F6F4F0]'
                        : isDarkSurface
                          ? 'border-[#544F46] bg-[#191916]/88 text-[#F2EFE9] hover:border-[#B59C7A]'
                          : 'border-[#1C1B19]/25 bg-[#F6F4F0]/92 text-[#1C1B19] hover:border-[#1C1B19]'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isSelected ? 'bg-[#B59C7A]' : isDarkSurface ? 'bg-[#B59C7A]' : 'bg-[#9A805F]'
                      }`}
                    />
                    {pt.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Opening Hero Editorial Overlay (fades smoothly as user scrolls into rooms) */}
          <div
            style={{ opacity: heroOpacity }}
            className={`absolute inset-x-0 top-16 bottom-24 z-20 flex items-start pt-8 sm:items-center sm:pt-0 ${
              heroOpacity < 0.08 ? 'pointer-events-none' : 'pointer-events-none'
            }`}
          >
            <div className="mx-auto w-full max-w-[1440px] px-5 sm:px-8">
              <div className="max-w-xl">
                <p
                  className={`text-[11px] font-medium tracking-[0.22em] uppercase ${
                    isDarkSurface ? 'text-[#C8B08F]' : 'text-[#6A573E]'
                  }`}
                >
                  GRUHABUDDY
                </p>
                <h1
                  className={`mt-3 font-display text-4xl sm:text-5xl lg:text-6xl font-normal leading-[1.06] tracking-[-0.015em] ${
                    isDarkSurface ? 'text-[#F6F4F0]' : 'text-[#1C1B19]'
                  }`}
                >
                  Your Space. Your Vision. Reimagined.
                </h1>
                <p
                  className={`mt-4 max-w-md text-sm sm:text-base leading-relaxed ${
                    isDarkSurface ? 'text-[#CFC9BE]' : 'text-[#3F3B34]'
                  }`}
                >
                  Experience a new way to imagine, design and transform your spaces.
                </p>

                <div className="pointer-events-auto mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleStartDesigning}
                    className={`inline-flex min-h-[44px] items-center gap-2 rounded-sm px-6 text-sm font-medium transition-colors cursor-pointer ${
                      isDarkSurface
                        ? 'bg-[#F2EFE9] text-[#161513] hover:bg-[#B59C7A]'
                        : 'bg-[#1C1B19] text-[#F6F4F0] hover:bg-[#565A42]'
                    }`}
                  >
                    Start Designing
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleExploreExperience}
                    className={`inline-flex min-h-[44px] items-center gap-2 rounded-sm border px-5 text-sm font-medium transition-colors cursor-pointer ${
                      isDarkSurface
                        ? 'border-[#6E675A] bg-[#161513]/85 text-[#F2EFE9] hover:border-[#B59C7A]'
                        : 'border-[#1C1B19]/30 bg-[#F6F4F0]/90 text-[#1C1B19] hover:border-[#1C1B19]'
                    }`}
                  >
                    Explore Experience
                  </button>
                </div>

                <p
                  className={`hidden sm:block mt-6 text-xs tracking-[0.04em] ${
                    isDarkSurface ? 'text-[#A69F93]' : 'text-[#5C564C]'
                  }`}
                >
                  Scroll to tour rooms · Click any material surface to inspect
                </p>
              </div>
            </div>
          </div>

          {/* Minimal Scrolled Chapter Caption (appears after hero fades) */}
          {chapterCaptionVisible && (
            <div className="pointer-events-none absolute left-5 top-22 z-20 max-w-sm sm:left-8">
              <div
                className={`border px-4 py-3 ${
                  isDarkSurface
                    ? 'border-[#3D3A33] bg-[#161513]/90 text-[#F2EFE9]'
                    : 'border-[#D5CEC2] bg-[#F6F4F0]/92 text-[#1C1B19]'
                }`}
              >
                <p
                  className={`text-[10px] font-medium tracking-[0.18em] uppercase ${
                    isDarkSurface ? 'text-[#B59C7A]' : 'text-[#6A573E]'
                  }`}
                >
                  Interactive Walkthrough
                </p>
                <h2 className="mt-1 font-display text-2xl font-normal leading-tight">
                  {activeChapterDef.label}
                </h2>
                <p
                  className={`mt-1 text-xs leading-relaxed ${
                    isDarkSurface ? 'text-[#BFB8AB]' : 'text-[#565148]'
                  }`}
                >
                  {activeChapterDef.subtitle}
                </p>
              </div>
            </div>
          )}

          {/* Contextual Card: Clicked Architectural Element (Raycasting) */}
          {selectedElement && (
            <div className="absolute bottom-20 right-5 z-30 w-[calc(100vw-2.5rem)] max-w-sm sm:bottom-6 sm:right-8">
              <div
                className={`rounded-sm border p-4 ${
                  isDarkSurface
                    ? 'border-[#4B463C] bg-[#161513]/95 text-[#F2EFE9]'
                    : 'border-[#CFC7B9] bg-[#F6F4F0]/96 text-[#1C1B19]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p
                      className={`text-[10px] font-medium tracking-[0.16em] uppercase ${
                        isDarkSurface ? 'text-[#B59C7A]' : 'text-[#6A573E]'
                      }`}
                    >
                      Surface Material
                    </p>
                    <h3 className="mt-1 font-display text-xl font-normal leading-tight">
                      {selectedElement.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Close material details"
                    onClick={() => setSelectedElement(null)}
                    className="rounded-sm p-1 opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p
                  className={`mt-2 text-xs font-medium ${
                    isDarkSurface ? 'text-[#DDD6C9]' : 'text-[#3F3B34]'
                  }`}
                >
                  {selectedElement.material}
                </p>
                <p
                  className={`mt-1 text-xs leading-relaxed ${
                    isDarkSurface ? 'text-[#AEA79B]' : 'text-[#5C574E]'
                  }`}
                >
                  {selectedElement.detail}
                </p>
              </div>
            </div>
          )}

          {/* Contextual Card: Selected Room Hotspot */}
          {activeHotspotDef && !selectedElement && (
            <div className="absolute bottom-20 right-5 z-30 w-[calc(100vw-2.5rem)] max-w-sm sm:bottom-6 sm:right-8">
              <div
                className={`rounded-sm border p-4 ${
                  isDarkSurface
                    ? 'border-[#4B463C] bg-[#161513]/95 text-[#F2EFE9]'
                    : 'border-[#CFC7B9] bg-[#F6F4F0]/96 text-[#1C1B19]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p
                      className={`text-[10px] font-medium tracking-[0.16em] uppercase ${
                        isDarkSurface ? 'text-[#B59C7A]' : 'text-[#6A573E]'
                      }`}
                    >
                      Pavilion Zone
                    </p>
                    <h3 className="mt-1 font-display text-xl font-normal leading-tight">
                      {activeHotspotDef.label}
                    </h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Close room details"
                    onClick={() => setSelectedHotspotId(null)}
                    className="rounded-sm p-1 opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p
                  className={`mt-1.5 text-xs leading-relaxed ${
                    isDarkSurface ? 'text-[#CFC9BE]' : 'text-[#4C473E]'
                  }`}
                >
                  {activeHotspotDef.subtitle}
                </p>
                <p
                  className={`mt-2 border-t pt-2 text-[11px] ${
                    isDarkSurface
                      ? 'border-[#312F29] text-[#A8A196]'
                      : 'border-[#DFD8CC] text-[#635E54]'
                  }`}
                >
                  {activeHotspotDef.materials}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  {matchedTemplate ? (
                    <button
                      type="button"
                      onClick={() => onOpenTemplate(matchedTemplate)}
                      className={`inline-flex items-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        isDarkSurface
                          ? 'bg-[#F2EFE9] text-[#161513] hover:bg-[#B59C7A]'
                          : 'bg-[#1C1B19] text-[#F6F4F0] hover:bg-[#565A42]'
                      }`}
                    >
                      Open in 3D Studio
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onExploreDesigns}
                      className={`inline-flex items-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        isDarkSurface
                          ? 'bg-[#F2EFE9] text-[#161513] hover:bg-[#B59C7A]'
                          : 'bg-[#1C1B19] text-[#F6F4F0] hover:bg-[#565A42]'
                      }`}
                    >
                      Explore Designs
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Minimal Bottom 3D Controls Strip (solid neutral fill, zero backdrop-blur) */}
          <div className="absolute bottom-5 left-5 right-5 z-20 flex flex-wrap items-center justify-between gap-2 sm:bottom-6 sm:left-8 sm:right-8 pointer-events-none">
            <div
              className={`pointer-events-auto inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-sm border p-1 ${
                isDarkSurface
                  ? 'border-[#3D3A33] bg-[#161513]/95 text-[#D8D1C5]'
                  : 'border-[#CFC7B9] bg-[#F6F4F0]/95 text-[#3F3B34]'
              }`}
            >
              {CHAPTER_STOPS.map((stop) => {
                const isActive = activeStop === stop.id;
                return (
                  <button
                    key={stop.id}
                    type="button"
                    onClick={() => handleFocusHotspot(stop.id)}
                    className={`rounded-sm px-2 sm:px-3 py-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? isDarkSurface
                          ? 'bg-[#F2EFE9] text-[#161513]'
                          : 'bg-[#1C1B19] text-[#F6F4F0]'
                        : 'hover:text-[#9A805F]'
                    }`}
                  >
                    {stop.label}
                  </button>
                );
              })}

              <span
                className={`mx-1 h-4 w-px ${isDarkSurface ? 'bg-[#3D3A33]' : 'bg-[#CFC7B9]'}`}
                aria-hidden="true"
              />

              <button
                type="button"
                onClick={() => setEveningMode((prev) => !prev)}
                aria-label={eveningMode ? 'Switch to daylight lighting' : 'Switch to evening lighting'}
                title={eveningMode ? 'Daylight' : 'Evening'}
                className={`inline-flex h-7 items-center gap-1.5 rounded-sm px-2 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                  isDarkSurface
                    ? 'text-[#F2EFE9] hover:text-[#C8B08F]'
                    : 'text-[#1C1B19] hover:text-[#9A805F]'
                }`}
              >
                {eveningMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{eveningMode ? 'Day' : 'Evening'}</span>
              </button>

              <button
                type="button"
                onClick={handleResetView}
                aria-label="Reset camera view"
                title="Reset View"
                className="inline-flex h-7 items-center gap-1 rounded-sm px-2 text-[11px] font-medium hover:text-[#9A805F] cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            </div>
          </div>

          {/* Subtle scroll progress hairline */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[#1C1B19]/10">
            <div
              className="h-full bg-[#9A805F]"
              style={{ width: `${Math.round(scrollProgress * 100)}%` }}
            />
          </div>
        </div>
      </section>

      {/* Studio Capabilities Section */}
      <section
        id="features"
        className="border-t border-[#DDD6C9] bg-[#F6F4F0] py-20 sm:py-28 dark:border-[#2E2B25] dark:bg-[#131311]"
      >
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-6 border-b border-[#DDD6C9] pb-10 dark:border-[#2E2B25] lg:flex-row lg:items-end">
            <div className="max-w-xl">
              <p className="text-[11px] font-medium tracking-[0.18em] uppercase text-[#6A573E] dark:text-[#B59C7A]">
                Studio Capabilities
              </p>
              <h2 className="mt-3 font-display text-3xl sm:text-5xl font-normal leading-[1.1] tracking-[-0.015em]">
                One shared 3D room model from concept to render.
              </h2>
            </div>
            <button
              type="button"
              onClick={handleStartDesigning}
              className="inline-flex min-h-[44px] w-fit items-center gap-2 rounded-sm bg-[#1C1B19] px-5 text-sm font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
            >
              Open Studio Dashboard
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={onExploreDesigns}
              className="group flex flex-col items-start text-left cursor-pointer"
            >
              <Box className="h-5 w-5 text-[#9A805F]" />
              <h3 className="mt-4 font-display text-2xl font-normal group-hover:text-[#9A805F] transition-colors">
                Editable 3D Templates
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5C574E] dark:text-[#A6A096]">
                Start with living rooms, kitchens, bedrooms, offices, and studios built on real metric geometry.
              </p>
              <span className="mt-4 text-xs font-medium underline underline-offset-4">
                Browse templates
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenLibrary}
              className="group flex flex-col items-start text-left cursor-pointer"
            >
              <Layers className="h-5 w-5 text-[#9A805F]" />
              <h3 className="mt-4 font-display text-2xl font-normal group-hover:text-[#9A805F] transition-colors">
                Furniture & Materials
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5C574E] dark:text-[#A6A096]">
                Place composite PBR furniture across 12 categories with oak, travertine, plaster, and live cost totals.
              </p>
              <span className="mt-4 text-xs font-medium underline underline-offset-4">
                Open catalog
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenScan}
              className="group flex flex-col items-start text-left cursor-pointer"
            >
              <ScanLine className="h-5 w-5 text-[#9A805F]" />
              <h3 className="mt-4 font-display text-2xl font-normal group-hover:text-[#9A805F] transition-colors">
                Room Scan & Dimensions
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5C574E] dark:text-[#A6A096]">
                Detect device capture support or enter exact wall lengths and openings manually as a fallback.
              </p>
              <span className="mt-4 text-xs font-medium underline underline-offset-4">
                Capture a room
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenPlan}
              className="group flex flex-col items-start text-left cursor-pointer"
            >
              <Compass className="h-5 w-5 text-[#9A805F]" />
              <h3 className="mt-4 font-display text-2xl font-normal group-hover:text-[#9A805F] transition-colors">
                Plot Planning & AI
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5C574E] dark:text-[#A6A096]">
                Generate conceptual room layouts from plot size and adjust lighting, palette, or furniture via AI.
              </p>
              <span className="mt-4 text-xs font-medium underline underline-offset-4">
                Plan a layout
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* About & Materials Editorial Section */}
      <section
        id="about"
        className="border-t border-[#DDD6C9] bg-[#ECE8DF] py-20 sm:py-28 dark:border-[#2E2B25] dark:bg-[#191815]"
      >
        <div className="mx-auto grid max-w-[1440px] grid-cols-1 items-center gap-12 px-5 sm:px-8 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <img
              src={MATERIALS_FLATLAY_IMG}
              alt="Curated travertine, brushed European oak, linen, and aged bronze material samples"
              className="aspect-[16/10] w-full rounded-sm object-cover"
            />
          </div>
          <div className="lg:col-span-5 lg:col-start-8">
            <p className="text-[11px] font-medium tracking-[0.18em] uppercase text-[#6A573E] dark:text-[#B59C7A]">
              About GRUHABUDDY
            </p>
            <h2 className="mt-3 font-display text-3xl sm:text-4xl font-normal leading-[1.12] tracking-[-0.015em]">
              Calm architectural tools built for real spatial decisions.
            </h2>
            <p className="mt-4 text-sm sm:text-base leading-relaxed text-[#4C473E] dark:text-[#B5AFA5]">
              Every view in GRUHABUDDY — from the courtyard pavilion above to your custom floor plans — runs on interactive metric geometry, honest material palettes, and collision-aware placement. Move furniture freely, preview daylight and evening moods, compare budget swaps, and save iterations right in your browser.
            </p>

            <div className="mt-8 grid grid-cols-3 gap-6 border-t border-[#D3CBC0] pt-6 dark:border-[#322F29]">
              <div>
                <p className="font-display text-3xl font-normal tabular-nums">8</p>
                <p className="mt-1 text-xs text-[#5C574E] dark:text-[#A6A096]">Room templates</p>
              </div>
              <div>
                <p className="font-display text-3xl font-normal tabular-nums">24</p>
                <p className="mt-1 text-xs text-[#5C574E] dark:text-[#A6A096]">3D furniture forms</p>
              </div>
              <div>
                <p className="font-display text-3xl font-normal tabular-nums">12</p>
                <p className="mt-1 text-xs text-[#5C574E] dark:text-[#A6A096]">Catalog categories</p>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleStartDesigning}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-sm bg-[#1C1B19] px-5 text-sm font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
              >
                Start Designing
                <Sparkles className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onOpenPreferences}
                className="inline-flex min-h-[44px] items-center rounded-sm border border-[#1C1B19]/25 px-5 text-sm font-medium text-[#1C1B19] transition-colors hover:border-[#1C1B19] dark:border-[#4B463C] dark:text-[#F2EFE9] cursor-pointer"
              >
                Studio Preferences
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Architectural Footer */}
      <footer className="border-t border-[#DDD6C9] bg-[#F6F4F0] py-10 dark:border-[#2E2B25] dark:bg-[#131311]">
        <div className="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-4 px-5 sm:flex-row sm:items-center sm:px-8">
          <p className="font-display text-lg font-semibold tracking-[0.08em]">GRUHABUDDY</p>
          <p className="text-xs text-[#635E54] dark:text-[#A6A096]">
            Interactive 3D interior design studio · Local browser workspace with JSON backup
          </p>
          <div className="flex items-center gap-5 text-xs font-medium text-[#5C574E] dark:text-[#A6A096]">
            <a href="#explore" onClick={(e) => { e.preventDefault(); handleResetView(); }} className="hover:text-[#9A805F]">
              Explore
            </a>
            <a href="#features" className="hover:text-[#9A805F]">
              Features
            </a>
            <button type="button" onClick={handleStartDesigning} className="hover:text-[#9A805F] cursor-pointer">
              Dashboard
            </button>
          </div>
        </div>
      </footer>

      {/* Honest Local-Workspace Sign In Notice Dialog */}
      {signInOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="signin-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1B19]/65 p-5"
          onClick={() => setSignInOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-sm border border-[#D3CBC0] bg-[#F6F4F0] p-6 text-[#1C1B19] dark:border-[#3D3A33] dark:bg-[#1A1916] dark:text-[#F2EFE9]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-medium tracking-[0.18em] uppercase text-[#6A573E] dark:text-[#B59C7A]">
                  Workspace Access
                </p>
                <h2 id="signin-dialog-title" className="mt-1 font-display text-2xl font-normal">
                  Local Browser Studio
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setSignInOpen(false)}
                className="rounded-sm p-1 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#4C473E] dark:text-[#B5AFA5]">
              Remote accounts and cloud sign-in are not configured for this workspace yet. All projects, version history, and preferences save directly in this browser, and you can export or import JSON backups anytime.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSignInOpen(false);
                  onStartDesigning();
                }}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-sm bg-[#1C1B19] px-5 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
              >
                Enter Dashboard
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setSignInOpen(false);
                  onOpenPreferences();
                }}
                className="inline-flex min-h-[42px] items-center rounded-sm border border-[#1C1B19]/25 px-4 text-xs font-medium hover:border-[#1C1B19] dark:border-[#4B463C] cursor-pointer"
              >
                Preferences & Backups
              </button>
              {onOpenProfile && (
                <button
                  type="button"
                  onClick={() => {
                    setSignInOpen(false);
                    onOpenProfile();
                  }}
                  className="inline-flex min-h-[42px] items-center rounded-sm border border-[#1C1B19]/25 px-4 text-xs font-medium hover:border-[#1C1B19] dark:border-[#4B463C] cursor-pointer"
                >
                  My Profile
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
