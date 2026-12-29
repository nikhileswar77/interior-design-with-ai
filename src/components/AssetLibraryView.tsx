import { useMemo, useState } from 'react';
import { Box, Plus, Search, X } from 'lucide-react';
import {
  ASSET_CATALOG,
  LIBRARY_CATEGORIES,
  assetMatchesLibraryCategory,
} from '../lib/catalog';
import { formatInr, usdToInr } from '../lib/currency';
import { formatDimension } from '../lib/sceneLogic';
import type {
  AssetCatalogItem,
  LibraryCategoryId,
  MeasurementUnit,
} from '../types/scene';
import { AssetThumb } from './AssetThumb';
import { AssetPreviewModal } from './AssetPreviewModal';

type PlacementFilter = 'all' | 'floor' | 'wall' | 'ceiling' | 'materials';

const PLACEMENT_FILTERS: { id: PlacementFilter; label: string }[] = [
  { id: 'all', label: 'All types' },
  { id: 'floor', label: 'Floor' },
  { id: 'wall', label: 'Wall' },
  { id: 'ceiling', label: 'Ceiling' },
  { id: 'materials', label: 'Materials' },
];

interface AssetLibraryViewProps {
  unit: MeasurementUnit;
  onPlaceAsset: (asset: AssetCatalogItem, variantId: string) => void;
}

export function AssetLibraryView({ unit, onPlaceAsset }: AssetLibraryViewProps) {
  const [activeCategory, setActiveCategory] = useState<'all' | LibraryCategoryId>('all');
  const [placement, setPlacement] = useState<PlacementFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [previewAsset, setPreviewAsset] = useState<AssetCatalogItem | null>(null);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { all: ASSET_CATALOG.length };
    for (const cat of LIBRARY_CATEGORIES) {
      map[cat.id] = ASSET_CATALOG.filter((a) => assetMatchesLibraryCategory(a, cat.id)).length;
    }
    return map;
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ASSET_CATALOG.filter((item) => {
      if (!assetMatchesLibraryCategory(item, activeCategory)) return false;

      if (placement === 'floor') {
        if (!item.modelId || item.wallMounted || item.ceilingMounted) return false;
      } else if (placement === 'wall') {
        if (!item.wallMounted) return false;
      } else if (placement === 'ceiling') {
        if (!item.ceilingMounted) return false;
      } else if (placement === 'materials') {
        if (!item.floorMaterialId && !item.wallFinishId && !item.materialSampleType) return false;
      }

      if (!q) return true;
      const inTags = item.tags?.some((t) => t.toLowerCase().includes(q)) ?? false;
      const inGroups =
        item.libraryGroups?.some((g) => g.replace('_', ' ').includes(q)) ?? false;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        inTags ||
        inGroups
      );
    });
  }, [activeCategory, placement, query]);

  const placeableCount = useMemo(
    () => ASSET_CATALOG.filter((a) => Boolean(a.modelId)).length,
    []
  );

  return (
    <main className="mx-auto max-w-[1440px] px-5 py-12 sm:px-8 lg:py-14">
      <div className="mb-7 flex flex-col gap-5 border-b border-[#E0DAD0] pb-7 dark:border-[#322F29] md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-[#8A7152] dark:text-[#B59C7A]">
            3D Asset Library · {placeableCount} placeable 3D models &amp; curated finishes
          </p>
          <h1 className="mt-2 font-display text-4xl font-medium tracking-tight text-[#1C1B19] dark:text-[#F2EFE9] sm:text-5xl">
            Curated furniture &amp; finishes
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#5F5B53] dark:text-[#A6A096]">
            Inspect real-time procedural PBR 3D models with rotatable previews, switch materials, export any asset as <span className="font-mono text-xs">.glb</span>, or place items straight into your active room.
          </p>
        </div>

        <label className="relative block w-full md:w-80">
          <span className="sr-only">Search assets</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5F5B53] dark:text-[#A6A096]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search furniture, lighting, stone…"
            className="w-full rounded-sm border border-[#D8D1C6] bg-white py-2.5 pl-9 pr-8 text-sm text-[#1C1B19] placeholder:text-[#8E887E] focus:border-[#565A42] dark:border-[#3B3730] dark:bg-[#1B1A17] dark:text-[#F2EFE9]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E887E] hover:text-[#1C1B19] dark:hover:text-[#F2EFE9] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>
      </div>

      {/* 14-Category Navigation Bar */}
      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Asset categories">
        <button
          type="button"
          role="tab"
          aria-selected={activeCategory === 'all'}
          onClick={() => setActiveCategory('all')}
          className={`rounded-sm px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
            activeCategory === 'all'
              ? 'bg-[#1C1B19] text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311]'
              : 'text-[#5F5B53] hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:bg-[#24221E] dark:hover:text-[#F2EFE9]'
          }`}
        >
          All ({categoryCounts.all})
        </button>
        {LIBRARY_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            role="tab"
            aria-selected={activeCategory === cat.id}
            onClick={() => setActiveCategory(cat.id)}
            className={`rounded-sm px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeCategory === cat.id
                ? 'bg-[#1C1B19] text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311]'
                : 'text-[#5F5B53] hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:bg-[#24221E] dark:hover:text-[#F2EFE9]'
            }`}
          >
            {cat.label}{' '}
            <span className="opacity-65 tabular-nums">{categoryCounts[cat.id]}</span>
          </button>
        ))}
      </div>

      {/* Placement filter & results count */}
      <div className="mb-7 flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE6] pb-4 dark:border-[#26241F]">
        <div className="flex flex-wrap items-center gap-1">
          {PLACEMENT_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setPlacement(f.id)}
              className={`rounded-sm border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                placement === f.id
                  ? 'border-[#8A7152] bg-white text-[#1C1B19] dark:border-[#B59C7A] dark:bg-[#1B1A17] dark:text-[#F2EFE9]'
                  : 'border-transparent text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:text-[#F2EFE9]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <p className="font-mono text-xs text-[#5F5B53] tabular-nums dark:text-[#A6A096]">
          Showing {filtered.length} {filtered.length === 1 ? 'asset' : 'assets'}
        </p>
      </div>

      {filtered.length === 0 ? (
        <div className="py-20 text-center">
          <p className="text-sm text-[#5F5B53] dark:text-[#A6A096]">
            No assets match your current filter and search.
          </p>
          <button
            type="button"
            onClick={() => {
              setActiveCategory('all');
              setPlacement('all');
              setQuery('');
            }}
            className="mt-3 text-xs font-medium text-[#8A7152] underline underline-offset-4 hover:text-[#1C1B19] dark:text-[#B59C7A] dark:hover:text-[#F2EFE9] cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((asset) => {
            const activeVarId = selectedVariants[asset.id] ?? asset.variants[0].id;
            const activeVar =
              asset.variants.find((v) => v.id === activeVarId) ?? asset.variants[0];
            const isPlaceable = Boolean(
              asset.modelId || asset.floorMaterialId || asset.wallFinishId
            );

            return (
              <article
                key={asset.id}
                className="group flex flex-col border border-[#E0DAD0] bg-white transition-colors hover:border-[#B5ABA0] dark:border-[#322F29] dark:bg-[#1B1A17] dark:hover:border-[#524C42]"
              >
                {/* Cached Offscreen-Rendered 3D Thumbnail */}
                <button
                  type="button"
                  onClick={() => setPreviewAsset(asset)}
                  aria-label={`Preview ${asset.name} in 3D`}
                  className="relative block h-48 w-full cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#565A42]"
                >
                  <AssetThumb
                    asset={asset}
                    variant={activeVar}
                    className="h-full w-full p-2"
                    imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <span className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-sm bg-[#F6F4F0]/92 px-2 py-1 text-[10px] font-medium text-[#1C1B19] opacity-0 transition-opacity group-hover:opacity-100 dark:bg-[#131311]/92 dark:text-[#F2EFE9]">
                    <Box className="h-3 w-3" />
                    3D Preview
                  </span>
                </button>

                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#8A7152] dark:text-[#B59C7A]">
                    <span className="truncate font-mono tabular-nums text-[#5F5B53] dark:text-[#A6A096]">
                      {formatDimension(asset.dimensions.width, unit)} ×{' '}
                      {formatDimension(asset.dimensions.depth, unit)} ×{' '}
                      {formatDimension(asset.dimensions.height, unit)}
                    </span>
                    <span className="shrink-0 font-mono font-medium tabular-nums">
                      Est. {formatInr(usdToInr(asset.priceUsd))}
                    </span>
                  </div>

                  <h2 className="mt-1.5 font-display text-xl font-medium leading-snug text-[#1C1B19] dark:text-[#F2EFE9]">
                    {asset.name}
                  </h2>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
                    {asset.description}
                  </p>

                  {/* Variant Swatches */}
                  <div className="mt-4 flex items-center gap-2">
                    {asset.variants.map((variant) => (
                      <button
                        key={variant.id}
                        type="button"
                        title={variant.label}
                        aria-label={`Select ${variant.label} finish for ${asset.name}`}
                        aria-pressed={variant.id === activeVar.id}
                        onClick={() =>
                          setSelectedVariants((prev) => ({
                            ...prev,
                            [asset.id]: variant.id,
                          }))
                        }
                        className={`h-5 w-5 rounded-full border transition-transform cursor-pointer ${
                          variant.id === activeVar.id
                            ? 'scale-110 border-[#1C1B19] ring-1 ring-[#1C1B19] ring-offset-1 dark:border-[#F2EFE9] dark:ring-[#F2EFE9] dark:ring-offset-[#1B1A17]'
                            : 'border-black/20 hover:scale-105'
                        }`}
                        style={{ backgroundColor: variant.color }}
                      />
                    ))}
                    <span className="ml-1 truncate text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                      {activeVar.label}
                    </span>
                  </div>

                  <div className="mt-auto flex items-center gap-2 pt-4">
                    <button
                      type="button"
                      disabled={!isPlaceable}
                      onClick={() => onPlaceAsset(asset, activeVar.id)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-sm bg-[#1C1B19] px-3 py-2 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {asset.floorMaterialId
                        ? 'Apply flooring'
                        : asset.wallFinishId
                          ? 'Apply wall finish'
                          : isPlaceable
                            ? 'Add to Room'
                            : 'In Room tab'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewAsset(asset)}
                      aria-label={`Inspect ${asset.name} in 3D`}
                      title="Interactive 3D preview & GLB export"
                      className="inline-flex h-[34px] shrink-0 items-center justify-center rounded-sm border border-[#D8D1C6] px-2.5 text-xs text-[#1C1B19] transition-colors hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
                    >
                      <Box className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {previewAsset && (
        <AssetPreviewModal
          asset={previewAsset}
          initialVariantId={selectedVariants[previewAsset.id]}
          unit={unit}
          onClose={() => setPreviewAsset(null)}
          onPlaceAsset={onPlaceAsset}
        />
      )}
    </main>
  );
}
