import { useState } from 'react';
import { X } from 'lucide-react';
import { FLOOR_MATERIALS, WALL_PALETTE } from '../lib/catalog';
import { createCustomRoomScene } from '../lib/sceneLogic';
import type { FlooringMaterialId, RoomCategory, SceneDocument, WallFinishId } from '../types/scene';

interface CustomRoomModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (scene: SceneDocument) => void;
}

const ROOM_TYPES: { id: RoomCategory; label: string }[] = [
  { id: 'living', label: 'Living Room' },
  { id: 'bedroom', label: 'Bedroom' },
  { id: 'kitchen', label: 'Kitchen' },
  { id: 'dining', label: 'Dining Room' },
  { id: 'office', label: 'Home Office' },
  { id: 'bathroom', label: 'Bathroom' },
  { id: 'study', label: 'Study Room' },
  { id: 'studio', label: 'Studio Apartment' },
];

export function CustomRoomModal({ open, onClose, onCreate }: CustomRoomModalProps) {
  const [name, setName] = useState('Custom Residence Suite');
  const [roomType, setRoomType] = useState<RoomCategory>('living');
  const [width, setWidth] = useState(5.6);
  const [length, setLength] = useState(4.8);
  const [height, setHeight] = useState(3.0);
  const [windowCount, setWindowCount] = useState(1);
  const [doorCount, setDoorCount] = useState(1);
  const [wallFinish, setWallFinish] = useState<WallFinishId>('limewash_ivory');
  const [floorMaterial, setFloorMaterial] = useState<FlooringMaterialId>('european_oak');
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a project name.');
      return;
    }
    if (width < 3 || width > 14 || length < 3 || length > 14 || height < 2.4 || height > 4.8) {
      setError('Width and length must be 3–14 m; height must be 2.4–4.8 m.');
      return;
    }
    setError(null);
    const scene = createCustomRoomScene({
      name,
      roomType,
      width,
      length,
      height,
      windowCount,
      doorCount,
      wallFinish,
      floorMaterial,
    });
    onCreate(scene);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-room-title"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-sm border border-[#E0DAD0] bg-[#F6F4F0] p-6 sm:p-8 dark:border-[#322F29] dark:bg-[#1B1A17]">
        <div className="flex items-start justify-between gap-4 border-b border-[#E0DAD0] pb-4 dark:border-[#322F29]">
          <div>
            <p className="text-xs font-medium text-[#8A7152] dark:text-[#B59C7A]">Custom Room</p>
            <h2
              id="custom-room-title"
              className="mt-1 font-display text-3xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]"
            >
              Draft your room geometry
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close custom room builder"
            className="flex h-9 w-9 items-center justify-center rounded-sm text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#2A2823] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
              Project name
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-white px-3 py-2 text-sm text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              />
            </label>
            <label className="block text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
              Room type
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value as RoomCategory)}
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-white px-3 py-2 text-sm text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              >
                {ROOM_TYPES.map((rt) => (
                  <option key={rt.id} value={rt.id}>
                    {rt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <label className="block text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
              Width (m)
              <input
                type="number"
                step="0.1"
                min="3"
                max="14"
                value={width}
                onChange={(e) => setWidth(Number(e.target.value))}
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              />
            </label>
            <label className="block text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
              Length (m)
              <input
                type="number"
                step="0.1"
                min="3"
                max="14"
                value={length}
                onChange={(e) => setLength(Number(e.target.value))}
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              />
            </label>
            <label className="block text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
              Height (m)
              <input
                type="number"
                step="0.1"
                min="2.4"
                max="4.8"
                value={height}
                onChange={(e) => setHeight(Number(e.target.value))}
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label className="block text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
              Windows
              <select
                value={windowCount}
                onChange={(e) => setWindowCount(Number(e.target.value))}
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-white px-3 py-2 text-sm text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              >
                <option value={0}>None</option>
                <option value={1}>1 architectural window</option>
                <option value={2}>2 glazing bays</option>
                <option value={3}>3 panoramic windows</option>
              </select>
            </label>
            <label className="block text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
              Doors
              <select
                value={doorCount}
                onChange={(e) => setDoorCount(Number(e.target.value))}
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-white px-3 py-2 text-sm text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              >
                <option value={0}>None</option>
                <option value={1}>1 interior door</option>
                <option value={2}>2 doors</option>
              </select>
            </label>
          </div>

          <div>
            <p className="text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">Wall finish</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {WALL_PALETTE.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setWallFinish(w.id)}
                  className={`flex items-center gap-2 rounded-sm border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                    wallFinish === w.id
                      ? 'border-[#1C1B19] bg-white text-[#1C1B19] dark:border-[#F2EFE9] dark:bg-[#24221E] dark:text-[#F2EFE9]'
                      : 'border-[#E0DAD0] text-[#5F5B53] dark:border-[#322F29] dark:text-[#A6A096]'
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full border border-black/15"
                    style={{ backgroundColor: w.color }}
                  />
                  {w.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">Flooring material</p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {FLOOR_MATERIALS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFloorMaterial(f.id)}
                  className={`flex items-center gap-2 rounded-sm border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                    floorMaterial === f.id
                      ? 'border-[#1C1B19] bg-white text-[#1C1B19] dark:border-[#F2EFE9] dark:bg-[#24221E] dark:text-[#F2EFE9]'
                      : 'border-[#E0DAD0] text-[#5F5B53] dark:border-[#322F29] dark:text-[#A6A096]'
                  }`}
                >
                  <span
                    className="h-4 w-4 shrink-0 rounded-sm border border-black/15"
                    style={{ backgroundColor: f.swatchHex }}
                  />
                  <span className="truncate">{f.name}</span>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="text-xs font-medium text-[#9A3A31] dark:text-[#E07B72]" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-[#E0DAD0] pt-5 dark:border-[#322F29]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-sm px-4 py-2 text-xs font-medium text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:text-[#F2EFE9] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-sm bg-[#1C1B19] px-5 py-2.5 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
            >
              Generate 3D room
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
