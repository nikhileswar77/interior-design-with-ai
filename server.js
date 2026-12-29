// server.ts
import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";

// src/lib/catalog.ts
var WALL_PALETTE = [
  { id: "limewash_ivory", name: "Limewash Ivory", color: "#ECE8E0" },
  { id: "warm_stone", name: "Warm Stone", color: "#DED6C8" },
  { id: "muted_sand", name: "Muted Sand", color: "#D3C5B0" },
  { id: "soft_greige", name: "Soft Greige", color: "#C8C2B8" },
  { id: "sage_olive", name: "Muted Olive", color: "#9DA08B" },
  { id: "clay_taupe", name: "Clay Taupe", color: "#B4A292" },
  { id: "charcoal_plaster", name: "Charcoal Plaster", color: "#45433E" }
];
var FLOOR_MATERIALS = [
  {
    id: "european_oak",
    name: "European Oak",
    description: "Wide-plank matte brushed timber",
    defaultTint: "#C8AE8C",
    swatchHex: "#B89B75"
  },
  {
    id: "herringbone_oak",
    name: "Herringbone Oak",
    description: "Architectural parquet oak pattern",
    defaultTint: "#BE9F78",
    swatchHex: "#A88961"
  },
  {
    id: "smoked_walnut",
    name: "Smoked Walnut",
    description: "Rich espresso-toned hardwood planks",
    defaultTint: "#7A5F49",
    swatchHex: "#634B38"
  },
  {
    id: "honed_travertine",
    name: "Honed Travertine",
    description: "Large-format porous limestone slabs",
    defaultTint: "#D8CFC2",
    swatchHex: "#CEC3B2"
  },
  {
    id: "terrazzo_stone",
    name: "Terrazzo Stone",
    description: "Warm aggregate mineral composite",
    defaultTint: "#D4CEC4",
    swatchHex: "#C2BBAE"
  },
  {
    id: "microcement",
    name: "Microcement",
    description: "Seamless architectural stone floor",
    defaultTint: "#B2ADA4",
    swatchHex: "#9C978E"
  }
];
var CEILING_FINISHES = [
  { id: "matte_white", name: "Soft Plaster White", color: "#F3F1EC" },
  { id: "warm_plaster", name: "Warm Limestone", color: "#E4DDD2" },
  { id: "oak_slats", name: "European Oak Slats", color: "#BFA07B" },
  { id: "dark_charcoal", name: "Matte Charcoal", color: "#393733" }
];
var LIGHTING_PRESETS = [
  {
    id: "morning_daylight",
    name: "Morning Sunlight",
    description: "Crisp east-angled low morning sun with cool sky fill",
    brightness: 1.12,
    exposure: 1.08,
    warmth: 0.34,
    sunAzimuth: 118,
    sunElevation: 28,
    sunIntensity: 1.55,
    ambientIntensity: 0.62,
    ceilingLightIntensity: 0.15,
    pendantLightIntensity: 0.2,
    spotLightIntensity: 0.25,
    artificialColorTemp: 4e3,
    skyColor: "#D6E4F2",
    groundColor: "#7D6D58",
    sunColor: "#FFF1D9",
    backdropLight: "#E7E4DC",
    backdropDark: "#191815"
  },
  {
    id: "afternoon_sunlight",
    name: "Afternoon Sunlight",
    description: "Bright high-angle daylight with clean shadow contrast",
    brightness: 1.18,
    exposure: 1.1,
    warmth: 0.26,
    sunAzimuth: 225,
    sunElevation: 56,
    sunIntensity: 1.85,
    ambientIntensity: 0.66,
    ceilingLightIntensity: 0.08,
    pendantLightIntensity: 0.1,
    spotLightIntensity: 0.2,
    artificialColorTemp: 4600,
    skyColor: "#DCE8F5",
    groundColor: "#83735F",
    sunColor: "#FFFAF0",
    backdropLight: "#E9E6DE",
    backdropDark: "#1A1916"
  },
  {
    id: "golden_hour",
    name: "Golden Hour",
    description: "Warm low west sunlight casting long amber shadows",
    brightness: 1.04,
    exposure: 1.06,
    warmth: 0.8,
    sunAzimuth: 258,
    sunElevation: 16,
    sunIntensity: 1.65,
    ambientIntensity: 0.44,
    ceilingLightIntensity: 0.28,
    pendantLightIntensity: 0.58,
    spotLightIntensity: 0.5,
    artificialColorTemp: 2850,
    skyColor: "#E5CFAF",
    groundColor: "#69523D",
    sunColor: "#FFBC73",
    backdropLight: "#DDD3C4",
    backdropDark: "#1B1612"
  },
  {
    id: "evening_warm",
    name: "Evening Warm",
    description: "Dusk exterior with intimate pendant, ceiling & lamp glow",
    brightness: 0.78,
    exposure: 1.02,
    warmth: 0.9,
    sunAzimuth: 278,
    sunElevation: 9,
    sunIntensity: 0.35,
    ambientIntensity: 0.28,
    ceilingLightIntensity: 0.85,
    pendantLightIntensity: 1.25,
    spotLightIntensity: 1.15,
    artificialColorTemp: 2650,
    skyColor: "#5B677E",
    groundColor: "#3C322A",
    sunColor: "#C59A79",
    backdropLight: "#494540",
    backdropDark: "#11100E"
  },
  {
    id: "night_time",
    name: "Night-time",
    description: "Deep twilight moonlight balanced with warm interior fixtures",
    brightness: 0.68,
    exposure: 0.98,
    warmth: 0.72,
    sunAzimuth: 295,
    sunElevation: 38,
    sunIntensity: 0.24,
    ambientIntensity: 0.18,
    ceilingLightIntensity: 0.92,
    pendantLightIntensity: 1.45,
    spotLightIntensity: 1.45,
    artificialColorTemp: 2500,
    skyColor: "#2B3A54",
    groundColor: "#201D1A",
    sunColor: "#9FB6DC",
    backdropLight: "#1E2128",
    backdropDark: "#0C0D10"
  },
  {
    id: "studio_neutral",
    name: "Studio Neutral",
    description: "Balanced gallery-grade inspection light for material accuracy",
    brightness: 1.18,
    exposure: 1.1,
    warmth: 0.22,
    sunAzimuth: 205,
    sunElevation: 48,
    sunIntensity: 1.25,
    ambientIntensity: 0.72,
    ceilingLightIntensity: 0.45,
    pendantLightIntensity: 0.35,
    spotLightIntensity: 0.4,
    artificialColorTemp: 5e3,
    skyColor: "#E5E8EC",
    groundColor: "#78736B",
    sunColor: "#FFFFFF",
    backdropLight: "#EAE7E1",
    backdropDark: "#171613"
  }
];
var MATERIAL_SAMPLES = [
  {
    id: "mat_calacatta_marble",
    name: "Calacatta Viola Marble",
    category: "flooring",
    libraryGroups: ["materials", "bathroom", "kitchen"],
    tags: ["marble", "stone", "countertop", "veined"],
    floorMaterialId: "honed_travertine",
    materialSampleType: "marble",
    description: "Polished Italian marble slab with dramatic warm-grey architectural veining.",
    dimensions: { width: 1.2, depth: 1.2, height: 0.02 },
    priceUsd: 210,
    variants: [
      { id: "ivory_vein", label: "Ivory / Grey Vein", color: "#EDEAE4", secondaryColor: "#7A736A" },
      { id: "warm_gold", label: "Calacatta Gold", color: "#F0ECE3", secondaryColor: "#9E8560" },
      { id: "nero_marquina", label: "Charcoal Marble", color: "#373532", secondaryColor: "#D6D0C5" }
    ]
  },
  {
    id: "mat_speckled_granite",
    name: "Honed River Granite",
    category: "flooring",
    libraryGroups: ["materials", "kitchen", "outdoor"],
    tags: ["granite", "stone", "countertop", "durable"],
    floorMaterialId: "terrazzo_stone",
    materialSampleType: "granite",
    description: "Dense crystalline granite slab suited for heavy-use kitchen counters and terraces.",
    dimensions: { width: 1.2, depth: 1.2, height: 0.03 },
    priceUsd: 185,
    variants: [
      { id: "warm_pebble", label: "Warm Pebble", color: "#B8B1A6", secondaryColor: "#5B564F" },
      { id: "basalt_dark", label: "Charcoal Basalt", color: "#4A4844", secondaryColor: "#918C84" }
    ]
  },
  {
    id: "mat_glazed_zellige_tile",
    name: "Handcrafted Zellige Tile",
    category: "walls",
    libraryGroups: ["materials", "bathroom", "kitchen"],
    tags: ["tiles", "ceramic", "backsplash", "glazed"],
    wallFinishId: "warm_stone",
    materialSampleType: "tiles",
    description: "Kiln-glazed running-bond ceramic wall tiles with subtle artisanal color shift.",
    dimensions: { width: 0.9, depth: 0.9, height: 0.015 },
    priceUsd: 140,
    variants: [
      { id: "ivory_glaze", label: "Warm Ivory", color: "#E8E2D7", secondaryColor: "#C9C0B1" },
      { id: "sage_glaze", label: "Muted Sage", color: "#8C947C", secondaryColor: "#6C735E" },
      { id: "terracotta", label: "Desert Clay", color: "#B88469", secondaryColor: "#93644D" }
    ]
  },
  {
    id: "mat_concrete_board",
    name: "Architectural Microconcrete",
    category: "flooring",
    libraryGroups: ["materials", "living_room", "architecture"],
    tags: ["concrete", "minimal", "plaster", "industrial"],
    floorMaterialId: "microcement",
    materialSampleType: "concrete",
    description: "Low-sheen hand-troweled mineral concrete finish with tonal cloud variation.",
    dimensions: { width: 1.2, depth: 1.2, height: 0.02 },
    priceUsd: 135,
    variants: [
      { id: "raw_grey", label: "Warm Greige", color: "#B5AFA5", secondaryColor: "#8B857C" },
      { id: "slate_cast", label: "Graphite Cast", color: "#585550", secondaryColor: "#3C3A36" }
    ]
  },
  {
    id: "mat_stoneware_ceramic",
    name: "Matte Stoneware Ceramic",
    category: "decor",
    libraryGroups: ["materials", "bathroom", "kitchen", "decor"],
    tags: ["ceramic", "porcelain", "vessel", "matte"],
    materialSampleType: "ceramic",
    description: "Fine speckled mineral stoneware finish for architectural basins and tableware.",
    dimensions: { width: 0.8, depth: 0.8, height: 0.02 },
    priceUsd: 95,
    variants: [
      { id: "raw_linen", label: "Raw Chalk", color: "#E6DFD3", secondaryColor: "#9C9283" },
      { id: "sandstone", label: "Warm Clay", color: "#C1A78E", secondaryColor: "#826A54" }
    ]
  },
  {
    id: "mat_botanical_wallpaper",
    name: "Woven Grasscloth Wallpaper",
    category: "walls",
    libraryGroups: ["materials", "bedroom", "living_room", "dining_room"],
    tags: ["wallpaper", "textile", "accent wall", "pattern"],
    wallFinishId: "muted_sand",
    materialSampleType: "wallpaper",
    description: "Tactile geometric linen-backed wallcovering bringing quiet rhythm to feature walls.",
    dimensions: { width: 1, depth: 1, height: 5e-3 },
    priceUsd: 110,
    variants: [
      { id: "champagne", label: "Sand Geo", color: "#E2D9CB", secondaryColor: "#9D8E78" },
      { id: "olive_silk", label: "Olive Silk", color: "#8F937E", secondaryColor: "#5B5E4E" }
    ]
  },
  {
    id: "mat_fluted_glass",
    name: "Low-Iron Architectural Glass",
    category: "openings",
    libraryGroups: ["materials", "openings", "bathroom", "architecture"],
    tags: ["glass", "transparent", "partition", "shower"],
    materialSampleType: "glass",
    description: "Tempered low-iron transparent glazing with bronze channel perimeter framing.",
    dimensions: { width: 1, depth: 1, height: 0.012 },
    priceUsd: 165,
    variants: [
      { id: "clear_bronze", label: "Clear / Bronze", color: "#DDE8E8", secondaryColor: "#8A7152" },
      { id: "smoked_charcoal", label: "Smoked Tint", color: "#88908E", secondaryColor: "#2F2D29" }
    ]
  },
  {
    id: "mat_boucle_fabric",
    name: "Belgian Boucl\xE9 Upholstery",
    category: "sofas",
    libraryGroups: ["materials", "living_room", "bedroom", "furniture"],
    tags: ["fabric", "boucle", "linen", "upholstery", "textile"],
    materialSampleType: "fabric",
    description: "Heavyweight woven performance fabric sample for sofas, armchairs, and headboards.",
    dimensions: { width: 0.8, depth: 0.8, height: 0.02 },
    priceUsd: 88,
    variants: [
      { id: "ivory", label: "Ivory Boucl\xE9", color: "#EDE9E0", secondaryColor: "#C5BBA8" },
      { id: "cognac", label: "Cognac Weave", color: "#9D6D47", secondaryColor: "#6F4A2E" },
      { id: "olive", label: "Muted Olive", color: "#6F7359", secondaryColor: "#4E513E" },
      { id: "charcoal", label: "Charcoal Wool", color: "#45433F", secondaryColor: "#2E2D2A" }
    ]
  }
];
var ASSET_CATALOG = [
  // SOFAS
  {
    id: "asset_sofa_l",
    name: "Sora Modular L-Sofa",
    category: "sofas",
    libraryGroups: ["living_room", "furniture"],
    tags: ["sofa", "sectional", "lounge", "linen", "leather"],
    modelId: "sofa_l_sectional",
    description: "Low-profile linen sectional with deep architectural seat cushions and oak plinth base.",
    dimensions: { width: 2.9, depth: 1.95, height: 0.78 },
    priceUsd: 3850,
    variants: [
      { id: "linen_sand", label: "Sand Linen", color: "#D7CFC2", secondaryColor: "#6F5844" },
      { id: "oat_boucle", label: "Ivory Boucl\xE9", color: "#ECE8DF", secondaryColor: "#8B7355" },
      { id: "cognac_leather", label: "Cognac Leather", color: "#8F5D3A", secondaryColor: "#3E2E22" },
      { id: "olive_velvet", label: "Muted Olive", color: "#6E7257", secondaryColor: "#4B443B" },
      { id: "slate_wool", label: "Charcoal Wool", color: "#4B4A47", secondaryColor: "#2B2926" }
    ]
  },
  {
    id: "asset_sofa_3",
    name: "Veda Three-Seat Sofa",
    category: "sofas",
    libraryGroups: ["living_room", "furniture", "office"],
    tags: ["sofa", "couch", "three seat", "leather"],
    modelId: "sofa_three_seat",
    description: "Refined contemporary sofa with tapered walnut legs and tailored bolsters.",
    dimensions: { width: 2.3, depth: 0.94, height: 0.8 },
    priceUsd: 2650,
    variants: [
      { id: "ivory_linen", label: "Ivory Linen", color: "#E8E2D7", secondaryColor: "#5B4635" },
      { id: "taupe_weave", label: "Taupe Weave", color: "#AEA193", secondaryColor: "#4E3D30" },
      { id: "saddle_leather", label: "Saddle Leather", color: "#94623D", secondaryColor: "#3E2E22" },
      { id: "moss_textile", label: "Moss Olive", color: "#63684F", secondaryColor: "#3E332A" }
    ]
  },
  // CHAIRS
  {
    id: "asset_armchair_boucle",
    name: "Kala Lounge Armchair",
    category: "chairs",
    libraryGroups: ["living_room", "bedroom", "office", "furniture"],
    tags: ["armchair", "chair", "boucle", "accent"],
    modelId: "armchair_boucle",
    description: "Curved barrel silhouette upholstered in tactile boucl\xE9 on solid ash legs.",
    dimensions: { width: 0.82, depth: 0.8, height: 0.78 },
    priceUsd: 920,
    variants: [
      { id: "cream_boucle", label: "Cream Boucl\xE9", color: "#EAE5DC", secondaryColor: "#8F7356" },
      { id: "olive_linen", label: "Olive Linen", color: "#6F7359", secondaryColor: "#5A4634" },
      { id: "cognac_tone", label: "Warm Saddle", color: "#9D6E48", secondaryColor: "#3E332A" }
    ]
  },
  {
    id: "asset_recliner_lounge",
    name: "Aurelia Lounge Recliner",
    category: "chairs",
    libraryGroups: ["living_room", "office", "furniture"],
    tags: ["recliner", "ottoman", "leather", "reading chair", "walnut"],
    modelId: "recliner_lounge",
    description: "Bentwood-shell lounge recliner paired with matching swivel ottoman and tufted cushions.",
    dimensions: { width: 0.86, depth: 1.15, height: 1.02 },
    priceUsd: 1880,
    variants: [
      { id: "saddle_walnut", label: "Cognac / Walnut", color: "#8C5B38", secondaryColor: "#5A402E" },
      { id: "charcoal_oak", label: "Charcoal / Smoked Oak", color: "#3F3D39", secondaryColor: "#4A3A2C" },
      { id: "sand_ash", label: "Warm Sand / Ash", color: "#D6CEC0", secondaryColor: "#9E8262" }
    ]
  },
  {
    id: "asset_dining_chair",
    name: "Atelier Dining Chair",
    category: "chairs",
    libraryGroups: ["dining_room", "kitchen", "furniture"],
    tags: ["dining", "chair", "oak"],
    modelId: "dining_chair",
    description: "Wrap-around upholstered backrest with slender smoked-oak joinery.",
    dimensions: { width: 0.56, depth: 0.54, height: 0.8 },
    priceUsd: 440,
    variants: [
      { id: "stone_boucle", label: "Stone Boucl\xE9", color: "#D6CEC1", secondaryColor: "#5E4A39" },
      { id: "espresso_oak", label: "Charcoal Fabric", color: "#4A4742", secondaryColor: "#403227" },
      { id: "olive_seat", label: "Muted Olive", color: "#6E725A", secondaryColor: "#5A4634" }
    ]
  },
  {
    id: "asset_bar_stool",
    name: "Soren Leather Bar Stool",
    category: "chairs",
    libraryGroups: ["kitchen", "dining_room", "furniture"],
    tags: ["stool", "dining stool", "counter stool", "kitchen island", "leather"],
    modelId: "bar_stool_leather",
    description: "Counter-height saddle leather stool with slender dark steel legs and brass footrest.",
    dimensions: { width: 0.44, depth: 0.44, height: 0.94 },
    priceUsd: 390,
    variants: [
      { id: "cognac_black", label: "Cognac Leather", color: "#96613A", secondaryColor: "#2D2C29" },
      { id: "espresso_bronze", label: "Espresso Leather", color: "#4D3B2E", secondaryColor: "#2D2C29" },
      { id: "sand_linen", label: "Sand Boucl\xE9", color: "#D8CFC2", secondaryColor: "#3D3A35" }
    ]
  },
  {
    id: "asset_office_chair",
    name: "Studio Task Chair",
    category: "chairs",
    libraryGroups: ["office", "furniture"],
    tags: ["office", "desk chair", "ergonomic", "swivel"],
    modelId: "office_chair",
    description: "Ergonomic upholstered swivel chair with brushed bronze star base.",
    dimensions: { width: 0.64, depth: 0.62, height: 0.94 },
    priceUsd: 780,
    variants: [
      { id: "olive_wool", label: "Olive Wool", color: "#5F6349", secondaryColor: "#8A7152" },
      { id: "pewter_leather", label: "Warm Charcoal", color: "#43413D", secondaryColor: "#8A7152" }
    ]
  },
  // TABLES
  {
    id: "asset_coffee_travertine",
    name: "Monolith Travertine Table",
    category: "tables",
    libraryGroups: ["living_room", "furniture"],
    tags: ["coffee table", "travertine", "stone", "low table"],
    modelId: "coffee_table_travertine",
    description: "Architectural low coffee table carved with recessed plinth footing.",
    dimensions: { width: 1.35, depth: 0.82, height: 0.36 },
    priceUsd: 1280,
    variants: [
      { id: "honed_travertine", label: "Honed Travertine", color: "#D6CBB8" },
      { id: "warm_limestone", label: "Pale Limestone", color: "#E3DDD2" },
      { id: "smoked_oak", label: "Smoked Oak", color: "#674F3C" }
    ]
  },
  {
    id: "asset_side_plinth",
    name: "Cove Plinth Side Table",
    category: "tables",
    libraryGroups: ["living_room", "bedroom", "furniture"],
    tags: ["side table", "nightstand", "bedside", "plinth"],
    modelId: "side_table_plinth",
    description: "Compact sculptural cube plinth for lamps, vessels, or bedside placement.",
    dimensions: { width: 0.46, depth: 0.46, height: 0.54 },
    priceUsd: 420,
    variants: [
      { id: "travertine", label: "Travertine", color: "#D8CEBE" },
      { id: "walnut", label: "Solid Walnut", color: "#684F3B" },
      { id: "olive_stone", label: "Matte Olive", color: "#6D715B" }
    ]
  },
  {
    id: "asset_dining_table",
    name: "Tala Solid Dining Table",
    category: "tables",
    libraryGroups: ["dining_room", "furniture"],
    tags: ["dining table", "oak", "six seater", "slab"],
    modelId: "dining_table_oak",
    description: "Seats six to eight on chamfered architectural slab legs.",
    dimensions: { width: 2.35, depth: 1, height: 0.76 },
    priceUsd: 2450,
    variants: [
      { id: "smoked_oak", label: "Smoked Oak", color: "#6D533F" },
      { id: "natural_oak", label: "European Oak", color: "#BC9F7B" },
      { id: "stone_top", label: "Honed Stone", color: "#CEC5B6" }
    ]
  },
  {
    id: "asset_writing_desk",
    name: "Marlow Walnut Desk",
    category: "tables",
    libraryGroups: ["office", "bedroom", "furniture"],
    tags: ["desk", "writing desk", "study", "walnut"],
    modelId: "writing_desk",
    description: "Minimalist writing desk with inset drawers and tapered legs.",
    dimensions: { width: 1.65, depth: 0.76, height: 0.75 },
    priceUsd: 1620,
    variants: [
      { id: "walnut", label: "American Walnut", color: "#6B4F3B", secondaryColor: "#8A7152" },
      { id: "natural_oak", label: "White Oak", color: "#C2A582", secondaryColor: "#5B4B3C" }
    ]
  },
  // BEDS & BEDROOM
  {
    id: "asset_bed_platform",
    name: "Nori Linen Platform Bed",
    category: "beds",
    libraryGroups: ["bedroom", "furniture"],
    tags: ["bed", "king bed", "mattress", "linen", "platform"],
    modelId: "bed_platform_king",
    description: "Low-slung oak platform frame with upholstered headboard, layered linen duvet, and pillows.",
    dimensions: { width: 2.1, depth: 2.25, height: 1.05 },
    priceUsd: 3150,
    variants: [
      { id: "ivory_oak", label: "Ivory Linen / Oak", color: "#ECE8DF", secondaryColor: "#B59671" },
      { id: "oat_walnut", label: "Oatmeal / Walnut", color: "#D7CFC1", secondaryColor: "#664E3A" },
      { id: "sage_oak", label: "Muted Sage / Oak", color: "#8F947E", secondaryColor: "#B59671" }
    ]
  },
  {
    id: "asset_dressing_table",
    name: "Vela Dressing Table",
    category: "tables",
    libraryGroups: ["bedroom", "furniture"],
    tags: ["dressing table", "vanity", "mirror", "stool", "bedroom"],
    modelId: "dressing_table_mirror",
    description: "Fluted walnut dressing desk with brass pulls, arched vanity mirror, and upholstered stool.",
    dimensions: { width: 1.24, depth: 0.56, height: 1.48 },
    priceUsd: 1490,
    variants: [
      { id: "limestone_walnut", label: "Limestone / Walnut", color: "#E2DBD0", secondaryColor: "#6C503B" },
      { id: "ivory_oak", label: "Ivory / White Oak", color: "#EFECE6", secondaryColor: "#BFA17D" }
    ]
  },
  {
    id: "asset_floor_mirror",
    name: "Arch Bronze Floor Mirror",
    category: "decor",
    libraryGroups: ["bedroom", "living_room", "bathroom", "decor"],
    tags: ["mirror", "full length", "arched", "brass"],
    modelId: "floor_mirror_arch",
    description: "Full-length architectural arched mirror framed in hand-rubbed bronze or oak.",
    dimensions: { width: 0.78, depth: 0.28, height: 1.9 },
    priceUsd: 740,
    variants: [
      { id: "brushed_bronze", label: "Brushed Bronze", color: "#8E7351", secondaryColor: "#2D2C29" },
      { id: "matte_black", label: "Blackened Steel", color: "#2F2E2B", secondaryColor: "#242321" },
      { id: "natural_oak", label: "Natural Oak", color: "#BFA07A", secondaryColor: "#5B4635" }
    ]
  },
  // WARDROBES & CABINETS
  {
    id: "asset_wardrobe",
    name: "Fluted Tall Wardrobe",
    category: "wardrobes",
    libraryGroups: ["bedroom", "furniture"],
    tags: ["wardrobe", "closet", "storage", "fluted"],
    modelId: "wardrobe_tall",
    description: "Full-height architectural wardrobe with recessed vertical fluting and bronze pulls.",
    dimensions: { width: 1.85, depth: 0.62, height: 2.35 },
    priceUsd: 2980,
    variants: [
      { id: "walnut_flute", label: "Fluted Walnut", color: "#6E533E", secondaryColor: "#9C8260" },
      { id: "linen_lacquer", label: "Warm Sand Lacquer", color: "#DCD4C8", secondaryColor: "#8A7152" }
    ]
  },
  {
    id: "asset_media_console",
    name: "Linea Media Console & TV",
    category: "cabinets",
    libraryGroups: ["living_room", "furniture"],
    tags: ["tv", "media console", "cabinet", "credenza"],
    modelId: "media_console_tv",
    description: "Floating-look slatted console paired with a matte bezel 65-inch flat display.",
    dimensions: { width: 2.4, depth: 0.44, height: 1.55 },
    priceUsd: 2150,
    variants: [
      { id: "walnut_matte", label: "Walnut / Matte Black", color: "#6C513D", secondaryColor: "#252422" },
      { id: "oak_stone", label: "Oak / Charcoal", color: "#BFA27D", secondaryColor: "#2D2C29" }
    ]
  },
  {
    id: "asset_bookshelf",
    name: "Archival Tall Bookshelf",
    category: "cabinets",
    libraryGroups: ["living_room", "office", "furniture", "decor"],
    tags: ["bookshelf", "shelving", "books", "storage"],
    modelId: "bookshelf_arch",
    description: "Open architectural joinery with curated ceramic vessels and neutral volumes.",
    dimensions: { width: 1.5, depth: 0.36, height: 2.2 },
    priceUsd: 1740,
    variants: [
      { id: "dark_walnut", label: "Smoked Walnut", color: "#614A38", secondaryColor: "#D6CFC2" },
      { id: "pale_oak", label: "Natural Oak", color: "#BC9F7B", secondaryColor: "#EAE4DA" }
    ]
  },
  // KITCHEN & BATHROOM
  {
    id: "asset_kitchen_island",
    name: "Honed Limestone Island",
    category: "appliances",
    libraryGroups: ["kitchen", "dining_room"],
    tags: ["kitchen island", "countertop", "sink", "limestone"],
    modelId: "kitchen_island",
    description: "Monolithic waterfall kitchen island with inset sink, bronze faucet, and seating overhang.",
    dimensions: { width: 2.55, depth: 1.05, height: 0.92 },
    priceUsd: 4950,
    variants: [
      { id: "limestone_bronze", label: "Limestone / Bronze", color: "#DBD3C5", secondaryColor: "#8A7152" },
      { id: "terrazzo_black", label: "Terrazzo / Matte Black", color: "#CCC5B9", secondaryColor: "#2D2C29" }
    ]
  },
  {
    id: "asset_kitchen_run",
    name: "Fluted Kitchen Cabinetry",
    category: "appliances",
    libraryGroups: ["kitchen"],
    tags: ["modular cabinet", "kitchen cabinets", "cooktop", "hood"],
    modelId: "kitchen_cabinet_run",
    description: "Base and upper architectural cabinets with stone backsplash, cooktop, and plaster hood.",
    dimensions: { width: 3.4, depth: 0.65, height: 2.4 },
    priceUsd: 6400,
    variants: [
      { id: "walnut_stone", label: "Walnut / Stone", color: "#6A4F3A", secondaryColor: "#DCD4C8" },
      { id: "sage_stone", label: "Olive / Limestone", color: "#6E725A", secondaryColor: "#E1DACE" }
    ]
  },
  {
    id: "asset_fridge",
    name: "Integrated Tall Fridge",
    category: "appliances",
    libraryGroups: ["kitchen"],
    tags: ["refrigerator", "fridge", "appliance"],
    modelId: "fridge_tall",
    description: "Flush panel-ready French-door refrigerator with linear bronze handles.",
    dimensions: { width: 0.92, depth: 0.72, height: 2.1 },
    priceUsd: 3200,
    variants: [
      { id: "brushed_steel", label: "Brushed Pewter", color: "#9D9992", secondaryColor: "#56534D" },
      { id: "panel_walnut", label: "Walnut Panel", color: "#6B503B", secondaryColor: "#9C8260" }
    ]
  },
  {
    id: "asset_oven_tower",
    name: "Built-In Double Oven Tower",
    category: "appliances",
    libraryGroups: ["kitchen"],
    tags: ["oven", "microwave", "appliance", "tall cabinet"],
    modelId: "oven_built_in",
    description: "Full-height kitchen appliance column housing black-glass convection oven and speed oven.",
    dimensions: { width: 0.74, depth: 0.64, height: 2.1 },
    priceUsd: 3650,
    variants: [
      { id: "steel_walnut", label: "Steel / Walnut", color: "#9D9A94", secondaryColor: "#674E3A" },
      { id: "black_oak", label: "Matte Black / Oak", color: "#383633", secondaryColor: "#BC9F7B" }
    ]
  },
  {
    id: "asset_bath_vanity",
    name: "Stone Vessel Vanity",
    category: "appliances",
    libraryGroups: ["bathroom", "furniture"],
    tags: ["washbasin", "sink", "bathroom cabinet", "mirror", "vanity"],
    modelId: "bathroom_vanity",
    description: "Floating travertine basin counter with circular mirror and brushed bronze tapware.",
    dimensions: { width: 1.5, depth: 0.52, height: 1.85 },
    priceUsd: 2100,
    variants: [
      { id: "travertine_oak", label: "Travertine / Oak", color: "#D8CFC2", secondaryColor: "#8B7055" },
      { id: "charcoal_stone", label: "Slate / Walnut", color: "#5A5854", secondaryColor: "#664D3A" }
    ]
  },
  {
    id: "asset_bathtub",
    name: "Sculptural Soaking Tub",
    category: "appliances",
    libraryGroups: ["bathroom"],
    tags: ["bathtub", "tub", "spa", "freestanding"],
    modelId: "bathtub_freestanding",
    description: "Matte cast-stone freestanding bathtub with floor-mounted bronze filler.",
    dimensions: { width: 1.75, depth: 0.85, height: 0.62 },
    priceUsd: 3400,
    variants: [
      { id: "matte_ivory", label: "Matte Limestone", color: "#EFECE6", secondaryColor: "#8A7152" },
      { id: "warm_sand", label: "Warm Sand Stone", color: "#DDD4C6", secondaryColor: "#8A7152" }
    ]
  },
  {
    id: "asset_toilet",
    name: "Minimalist Ceramic Toilet",
    category: "appliances",
    libraryGroups: ["bathroom"],
    tags: ["toilet", "wc", "ceramic", "bathroom"],
    modelId: "toilet_minimal",
    description: "Skirted one-piece porcelain toilet with soft-close seat and brushed bronze flush plate.",
    dimensions: { width: 0.42, depth: 0.68, height: 0.82 },
    priceUsd: 860,
    variants: [
      { id: "matte_white", label: "Matte Porcelain", color: "#F0EDE8", secondaryColor: "#8A7152" },
      { id: "warm_linen", label: "Soft Bisque", color: "#DDD5C8", secondaryColor: "#8A7152" }
    ]
  },
  {
    id: "asset_shower",
    name: "Frameless Walk-In Shower",
    category: "appliances",
    libraryGroups: ["bathroom", "architecture"],
    tags: ["shower", "glass enclosure", "rainfall", "bronze"],
    modelId: "shower_enclosure",
    description: "Low-iron glass walk-in shower with recessed stone tray, linear drain, and brass rain head.",
    dimensions: { width: 1.24, depth: 1.06, height: 2.15 },
    priceUsd: 2850,
    variants: [
      { id: "bronze_travertine", label: "Bronze / Travertine", color: "#8A7152", secondaryColor: "#D6CBB8" },
      { id: "black_slate", label: "Matte Black / Slate", color: "#2E2D2A", secondaryColor: "#56534E" }
    ]
  },
  // OUTDOOR & GARDEN
  {
    id: "asset_outdoor_lounger",
    name: "Solana Teak Pool Lounger",
    category: "chairs",
    libraryGroups: ["outdoor", "furniture"],
    tags: ["outdoor", "pool", "sunbed", "lounger", "teak", "garden"],
    modelId: "outdoor_lounger",
    description: "Slatted architectural teak sun lounger with weather-resistant linen cushion and bolster.",
    dimensions: { width: 0.78, depth: 2.02, height: 0.76 },
    priceUsd: 1320,
    variants: [
      { id: "ivory_teak", label: "Ivory Linen / Teak", color: "#ECE8DF", secondaryColor: "#9C7A54" },
      { id: "olive_teak", label: "Olive Linen / Teak", color: "#787C63", secondaryColor: "#9C7A54" },
      { id: "stone_dark", label: "Stone / Walnut", color: "#C8C0B2", secondaryColor: "#5B4635" }
    ]
  },
  {
    id: "asset_outdoor_planter",
    name: "Architectural Agave Planter",
    category: "decor",
    libraryGroups: ["outdoor", "plants", "decor"],
    tags: ["planter", "garden", "agave", "outdoor plant", "pot"],
    modelId: "outdoor_planter_tall",
    description: "Tapered cast-stone exterior vessel planted with sculptural Mediterranean agave.",
    dimensions: { width: 0.62, depth: 0.62, height: 1.24 },
    priceUsd: 460,
    variants: [
      { id: "limestone_sage", label: "Limestone / Sage", color: "#6E7A5E", secondaryColor: "#CFC6B8" },
      { id: "charcoal_agave", label: "Charcoal / Blue-Green", color: "#586E66", secondaryColor: "#413E3A" }
    ]
  },
  // LIGHTING
  {
    id: "asset_floor_lamp",
    name: "Arc Bronze Floor Lamp",
    category: "lighting",
    libraryGroups: ["lighting", "living_room", "bedroom", "office"],
    tags: ["floor lamp", "lamp", "bronze", "linen shade"],
    modelId: "floor_lamp_arc",
    description: "Slender brushed-bronze stem with weighted travertine plinth and linen drum shade.",
    dimensions: { width: 0.55, depth: 0.72, height: 1.72 },
    priceUsd: 590,
    variants: [
      { id: "bronze_linen", label: "Bronze / Linen", color: "#8A7152", secondaryColor: "#F3EDE1" },
      { id: "black_linen", label: "Matte Black / Ivory", color: "#2F2E2B", secondaryColor: "#EFECE6" }
    ]
  },
  {
    id: "asset_pendant",
    name: "Alabaster Dome Pendant",
    category: "lighting",
    libraryGroups: ["lighting", "dining_room", "kitchen", "living_room"],
    tags: ["pendant light", "ceiling light", "alabaster", "hanging"],
    modelId: "pendant_alabaster",
    description: "Suspended translucent stone shade emitting warm diffused overhead ambiance.",
    dimensions: { width: 0.65, depth: 0.65, height: 0.8 },
    priceUsd: 840,
    ceilingMounted: true,
    variants: [
      { id: "alabaster_bronze", label: "Alabaster / Bronze", color: "#F2ECE1", secondaryColor: "#8A7152" },
      { id: "smoked_glass", label: "Muted Sand / Brass", color: "#DDD2C0", secondaryColor: "#9C8260" }
    ]
  },
  {
    id: "asset_chandelier",
    name: "Linear Brass Chandelier",
    category: "lighting",
    libraryGroups: ["lighting", "dining_room", "living_room"],
    tags: ["chandelier", "dining light", "brass", "globes", "ceiling light"],
    modelId: "chandelier_linear",
    description: "Suspended five-globe linear chandelier finished in warm brushed brass and opal glass.",
    dimensions: { width: 1.48, depth: 0.34, height: 0.76 },
    priceUsd: 1640,
    ceilingMounted: true,
    variants: [
      { id: "opal_brass", label: "Opal / Brass", color: "#F6EFE2", secondaryColor: "#9C7E52" },
      { id: "amber_black", label: "Warm Opal / Bronze", color: "#F0DEC0", secondaryColor: "#3B352D" }
    ]
  },
  {
    id: "asset_wall_sconce",
    name: "Fluted Alabaster Sconce",
    category: "lighting",
    libraryGroups: ["lighting", "bedroom", "bathroom", "living_room"],
    tags: ["wall light", "sconce", "brass", "alabaster"],
    modelId: "wall_sconce_brass",
    description: "Vertical twin-cylinder wall sconce casting soft bidirectional ambient light.",
    dimensions: { width: 0.14, depth: 0.16, height: 0.52 },
    priceUsd: 340,
    wallMounted: true,
    variants: [
      { id: "brass_ivory", label: "Alabaster / Brass", color: "#F5EFE3", secondaryColor: "#9A7D52" },
      { id: "bronze_warm", label: "Warm Opal / Bronze", color: "#EDE1CA", secondaryColor: "#3E362C" }
    ]
  },
  {
    id: "asset_table_lamp",
    name: "Ceramic Table Lamp",
    category: "lighting",
    libraryGroups: ["lighting", "bedroom", "living_room", "office", "decor"],
    tags: ["table lamp", "bedside lamp", "ceramic"],
    modelId: "table_lamp_ceramic",
    description: "Hand-thrown stoneware base crowned with a pleated parchment shade.",
    dimensions: { width: 0.34, depth: 0.34, height: 0.52 },
    priceUsd: 260,
    variants: [
      { id: "raw_clay", label: "Stone Ceramic", color: "#CEC5B6", secondaryColor: "#F4EFE6" },
      { id: "olive_glaze", label: "Olive Glaze", color: "#6E7259", secondaryColor: "#F2ECE0" }
    ]
  },
  // PLANTS & HOME DECOR
  {
    id: "asset_olive_tree",
    name: "Potted Olive Tree",
    category: "decor",
    libraryGroups: ["plants", "living_room", "outdoor", "decor"],
    tags: ["plant", "olive tree", "indoor plant", "greenery"],
    modelId: "plant_olive_tree",
    description: "Sculptural indoor olive tree in a hand-textured limestone planter.",
    dimensions: { width: 0.85, depth: 0.85, height: 1.75 },
    priceUsd: 380,
    variants: [
      { id: "limestone_pot", label: "Limestone Planter", color: "#5F6A4F", secondaryColor: "#D6CFC2" },
      { id: "charcoal_pot", label: "Charcoal Vessel", color: "#525D44", secondaryColor: "#3E3C38" }
    ]
  },
  {
    id: "asset_fiddle_fig",
    name: "Fiddle Leaf Fig Tree",
    category: "decor",
    libraryGroups: ["plants", "living_room", "office", "decor"],
    tags: ["plant", "fig tree", "indoor plant", "ceramic pot"],
    modelId: "fiddle_leaf_fig",
    description: "Broad glossy indoor fig tree styled in a lathe-turned stoneware planter.",
    dimensions: { width: 0.72, depth: 0.72, height: 1.88 },
    priceUsd: 340,
    variants: [
      { id: "clay_vessel", label: "Warm Clay Vessel", color: "#45613F", secondaryColor: "#C9B9A6" },
      { id: "charcoal_vessel", label: "Charcoal Vessel", color: "#3F5838", secondaryColor: "#3A3835" }
    ]
  },
  {
    id: "asset_rug",
    name: "Handwoven Wool Rug",
    category: "decor",
    libraryGroups: ["decor", "living_room", "bedroom", "dining_room"],
    tags: ["rug", "carpet", "wool", "woven"],
    modelId: "rug_woven",
    description: "Generous low-pile boucl\xE9 wool area rug anchoring seating and dining zones.",
    dimensions: { width: 3.4, depth: 2.5, height: 0.025 },
    priceUsd: 1180,
    variants: [
      { id: "oatmeal_weave", label: "Oatmeal Weave", color: "#DDD5C7", secondaryColor: "#C5BBA9" },
      { id: "stone_border", label: "Warm Stone", color: "#CCC4B6", secondaryColor: "#9E9484" },
      { id: "olive_border", label: "Olive Edge", color: "#DCD6C9", secondaryColor: "#6C7058" }
    ]
  },
  {
    id: "asset_wall_art",
    name: "Abstract Linen Canvas",
    category: "decor",
    libraryGroups: ["decor", "living_room", "bedroom", "dining_room", "office"],
    tags: ["painting", "artwork", "canvas", "frame"],
    modelId: "wall_art_linen",
    description: "Large gallery-framed textile artwork in warm earth and charcoal tones.",
    dimensions: { width: 1.35, depth: 0.06, height: 1.05 },
    priceUsd: 680,
    wallMounted: true,
    variants: [
      { id: "earth_oak", label: "Earth / Oak Frame", color: "#C6B49D", secondaryColor: "#8B7055" },
      { id: "minimal_slate", label: "Stone / Walnut Frame", color: "#B4AEA4", secondaryColor: "#564333" }
    ]
  },
  {
    id: "asset_curtain_pair",
    name: "Sheer Linen Curtain Pair",
    category: "decor",
    libraryGroups: ["decor", "living_room", "bedroom", "openings"],
    tags: ["curtains", "drapes", "linen", "window treatment"],
    modelId: "curtain_linen_pair",
    description: "Floor-to-ceiling pleated linen drapery hung on a slender brushed-bronze track rod.",
    dimensions: { width: 2.5, depth: 0.18, height: 2.45 },
    priceUsd: 620,
    variants: [
      { id: "ivory_linen", label: "Sheer Ivory", color: "#EDE9E1", secondaryColor: "#8A7152" },
      { id: "warm_oat", label: "Oatmeal Linen", color: "#D6CCBD", secondaryColor: "#8A7152" },
      { id: "muted_olive", label: "Olive Linen", color: "#868A74", secondaryColor: "#3C3934" }
    ]
  },
  {
    id: "asset_ceramic_sculpture",
    name: "Amphora Vase & Sculpture",
    category: "decor",
    libraryGroups: ["decor", "living_room", "dining_room", "office"],
    tags: ["vase", "sculpture", "ceramic", "decor object", "tabletop"],
    modelId: "sculpture_ceramic_vase",
    description: "Curated travertine tray pairing a glazed amphora vase with dried stems and sculptural arch.",
    dimensions: { width: 0.48, depth: 0.28, height: 0.78 },
    priceUsd: 245,
    variants: [
      { id: "ivory_stone", label: "Ivory / Sandstone", color: "#EAE5DC", secondaryColor: "#B8A894" },
      { id: "olive_terracotta", label: "Olive / Clay", color: "#6E7358", secondaryColor: "#A9785C" }
    ]
  },
  // ARCHITECTURAL ELEMENTS
  {
    id: "asset_fluted_panel",
    name: "Fluted Timber Wall Panel",
    category: "walls",
    libraryGroups: ["architecture", "living_room", "bedroom", "office"],
    tags: ["panel", "acoustic", "wood slats", "fluted", "architecture"],
    modelId: "fluted_wall_panel",
    description: "Floor-to-ceiling vertical timber slat cladding for feature walls and acoustic warmth.",
    dimensions: { width: 1.24, depth: 0.06, height: 2.55 },
    priceUsd: 540,
    variants: [
      { id: "natural_oak", label: "European Oak", color: "#C1A37E", secondaryColor: "#322E28" },
      { id: "smoked_walnut", label: "Smoked Walnut", color: "#6A4E3A", secondaryColor: "#252320" },
      { id: "charcoal_ash", label: "Charcoal Ash", color: "#3E3C38", secondaryColor: "#1E1D1A" }
    ]
  },
  {
    id: "asset_arch_column",
    name: "Travertine Plinth Column",
    category: "walls",
    libraryGroups: ["architecture", "living_room", "outdoor"],
    tags: ["column", "pillar", "travertine", "architecture", "plinth"],
    modelId: "arch_column_plinth",
    description: "Minimalist classical architectural column with chamfered square plinth and capital.",
    dimensions: { width: 0.48, depth: 0.48, height: 2.62 },
    priceUsd: 1120,
    variants: [
      { id: "honed_travertine", label: "Honed Travertine", color: "#DAD1C3", secondaryColor: "#C5B9A7" },
      { id: "limewash_ivory", label: "Limewash Plaster", color: "#EDE9E1", secondaryColor: "#D6CEC2" }
    ]
  },
  // DOORS & WINDOWS (Library references — openings are configured in Room tab)
  {
    id: "asset_opening_window",
    name: "Floor-to-Ceiling Glazing",
    category: "openings",
    libraryGroups: ["openings", "architecture"],
    tags: ["window", "glazing", "frame", "bronze"],
    materialSampleType: "glass",
    description: "Blackened-bronze mullion architectural window configured through the Studio Room tab.",
    dimensions: { width: 2.6, depth: 0.16, height: 2.2 },
    priceUsd: 1950,
    variants: [
      { id: "bronze_frame", label: "Dark Bronze", color: "#D4E0E0", secondaryColor: "#2F2D29" },
      { id: "natural_oak", label: "Oak Mullions", color: "#DAE3E0", secondaryColor: "#9C7E5A" }
    ]
  },
  {
    id: "asset_opening_door",
    name: "Flush Timber Interior Door",
    category: "openings",
    libraryGroups: ["openings", "architecture"],
    tags: ["door", "timber", "walnut", "interior"],
    materialSampleType: "wood",
    description: "Frameless architectural walnut door configured through the Studio Room tab.",
    dimensions: { width: 0.95, depth: 0.14, height: 2.15 },
    priceUsd: 890,
    variants: [
      { id: "walnut", label: "Smoked Walnut", color: "#694F3A", secondaryColor: "#413023" },
      { id: "ivory", label: "Matte Ivory", color: "#E8E3DA", secondaryColor: "#B8B0A4" }
    ]
  },
  // FLOORING (Quick apply in Room or Asset Library)
  ...FLOOR_MATERIALS.map((f) => {
    const sampleType = f.id === "european_oak" || f.id === "herringbone_oak" || f.id === "smoked_walnut" ? "wood" : f.id === "microcement" ? "concrete" : f.id === "terrazzo_stone" ? "granite" : "marble";
    return {
      id: `floor_${f.id}`,
      name: f.name,
      category: "flooring",
      libraryGroups: ["materials"],
      tags: ["flooring", "floor", sampleType, f.name.toLowerCase()],
      floorMaterialId: f.id,
      materialSampleType: sampleType,
      description: f.description,
      dimensions: { width: 1, depth: 1, height: 0.02 },
      priceUsd: 120,
      variants: [{ id: f.id, label: f.name, color: f.swatchHex }]
    };
  }),
  // WALLS & CEILING (Quick apply in Room or Asset Library)
  ...WALL_PALETTE.map((w) => ({
    id: `wall_${w.id}`,
    name: w.name,
    category: "walls",
    libraryGroups: ["materials"],
    tags: ["wall", "plaster", "limewash", "paint", w.name.toLowerCase()],
    wallFinishId: w.id,
    materialSampleType: "concrete",
    description: "Matte architectural limewash mineral plaster finish.",
    dimensions: { width: 1, depth: 1, height: 0.01 },
    priceUsd: 45,
    variants: [{ id: w.id, label: w.name, color: w.color }]
  })),
  // CURATED MATERIALS & TEXTURES (marble, granite, wood, concrete, ceramic, tiles, wallpaper, glass, fabric)
  ...MATERIAL_SAMPLES
];
function getAssetById(assetId) {
  return ASSET_CATALOG.find((a) => a.id === assetId);
}

// src/lib/currency.ts
var DEFAULT_CURRENCY = "INR";
var DEFAULT_CURRENCY_SYMBOL = "\u20B9";
var USD_TO_INR_RATE = 84;
var inrNumberFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0
});
function formatInr(amount) {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  if (safe < 0) {
    return `-\u20B9${inrNumberFormatter.format(Math.abs(safe))}`;
  }
  return `\u20B9${inrNumberFormatter.format(safe)}`;
}
function usdToInr(usd) {
  if (!Number.isFinite(usd) || usd <= 0) return 0;
  const raw = usd * USD_TO_INR_RATE;
  if (raw >= 1e3) return Math.round(raw / 100) * 100;
  if (raw >= 100) return Math.round(raw / 50) * 50;
  return Math.round(raw);
}
function inrToUsd(inr) {
  if (!Number.isFinite(inr) || inr <= 0) return 0;
  return Math.round(inr / USD_TO_INR_RATE);
}
function buildBudgetSummaryJson(items, userBudgetInr) {
  const normalized = items.map((entry) => {
    const qty = Math.max(1, Math.round(Number.isFinite(entry.quantity) ? entry.quantity : 1));
    const price = Math.max(0, Math.round(Number.isFinite(entry.price_inr) ? entry.price_inr : 0));
    return {
      item: String(entry.item ?? "").trim() || "Item",
      quantity: qty,
      price_inr: price,
      price_type: "estimated"
    };
  });
  const totalCostInr = normalized.reduce((sum, r) => sum + r.price_inr * r.quantity, 0);
  const validBudget = typeof userBudgetInr === "number" && Number.isFinite(userBudgetInr) && userBudgetInr > 0 ? Math.round(userBudgetInr) : null;
  const remainingBudgetInr = validBudget !== null ? validBudget - totalCostInr : null;
  const budgetStatus = validBudget === null ? "no_budget_set" : totalCostInr <= validBudget ? "within_budget" : "budget_exceeded";
  return {
    currency: DEFAULT_CURRENCY,
    currency_symbol: DEFAULT_CURRENCY_SYMBOL,
    user_budget_inr: validBudget,
    recommendations: normalized,
    total_cost_inr: totalCostInr,
    remaining_budget_inr: remainingBudgetInr,
    budget_status: budgetStatus
  };
}

// server/gemini.ts
import { createHash } from "crypto";
import { GoogleGenAI } from "@google/genai";
var GEMINI_KEY_ENV_VARS = ["GEMINI_API_KEY", "GEMINI_API_KEY2"];
var PLACEHOLDER_VALUES = /* @__PURE__ */ new Set([
  "MY_GEMINI_API_KEY",
  "YOUR_GEMINI_API_KEY",
  "YOUR_API_KEY",
  "REPLACE_ME",
  "INSERT_API_KEY",
  "CHANGEME"
]);
var DEFAULT_GEMINI_MODEL = "gemini-helium";
var FAST_ANALYSIS_MODEL = "gemini-3.5-flash-lite";
var FAST_SCENE_MODEL = "gemini-helium";
var cachedClient = null;
var cachedHealth = null;
var inflightVerify = null;
var HEALTH_TTL_CONNECTED_MS = 6e4;
var HEALTH_TTL_BLOCKED_MS = 12e4;
var HEALTH_TTL_TRANSIENT_MS = 15e3;
function isUsableKeyValue(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (PLACEHOLDER_VALUES.has(trimmed.toUpperCase())) return null;
  return trimmed;
}
function hashKey(value) {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}
function resolveActiveKey() {
  for (const envName of GEMINI_KEY_ENV_VARS) {
    const valid = isUsableKeyValue(process.env[envName]);
    if (valid) {
      return {
        apiKey: valid,
        keySource: envName,
        keyHash: hashKey(valid)
      };
    }
  }
  return null;
}
function scrubSecrets(text) {
  let out = text.replace(/AIza[0-9A-Za-z_-]{8,}/g, "[REDACTED]");
  for (const envName of GEMINI_KEY_ENV_VARS) {
    const val = process.env[envName]?.trim();
    if (val && val.length >= 6) {
      out = out.split(val).join("[REDACTED]");
    }
  }
  return out;
}
function getMissingKeyMessage(featureLabel = "AI features") {
  return `${featureLabel} require a valid Gemini API key configured as GEMINI_API_KEY (or fallback GEMINI_API_KEY2) in Settings > Secrets. All manual 3D room editing, materials, lighting, and asset placement remain fully available.`;
}
function getGeminiContext() {
  const resolved = resolveActiveKey();
  if (!resolved) {
    cachedClient = null;
    return null;
  }
  if (!cachedClient || cachedClient.keyHash !== resolved.keyHash) {
    cachedClient = {
      keyHash: resolved.keyHash,
      keySource: resolved.keySource,
      ai: new GoogleGenAI({
        apiKey: resolved.apiKey,
        httpOptions: {
          headers: { "User-Agent": "aistudio-build" },
          timeout: 65e3
        }
      })
    };
  }
  return {
    ai: cachedClient.ai,
    keySource: cachedClient.keySource,
    keyHash: cachedClient.keyHash
  };
}
function extractRetryAfterMs(err) {
  const anyErr = err;
  const headers = anyErr?.headers;
  let raw;
  if (headers && typeof headers.get === "function") {
    raw = headers.get("retry-after");
  } else if (headers && typeof headers === "object") {
    raw = String(headers["retry-after"] ?? headers["Retry-After"] ?? "");
  }
  if (!raw) return void 0;
  const secs = Number(raw);
  if (Number.isFinite(secs) && secs > 0) return Math.min(15e3, Math.round(secs * 1e3));
  return void 0;
}
function classifyGeminiError(err, modelName = DEFAULT_GEMINI_MODEL) {
  const anyErr = err;
  if (anyErr?.name === "AbortError" || anyErr?.code === "ABORT_ERR") {
    return {
      code: "upstream_error",
      httpStatus: 499,
      message: "The AI request was cancelled.",
      retryable: false
    };
  }
  const rawStatus = typeof anyErr?.status === "number" ? anyErr.status : typeof anyErr?.statusCode === "number" ? anyErr.statusCode : typeof anyErr?.code === "number" ? anyErr.code : 500;
  const messageCandidate = err instanceof Error ? err.message : typeof anyErr?.message === "string" ? anyErr.message : String(err ?? "");
  const rawMessage = scrubSecrets(messageCandidate);
  const lower = rawMessage.toLowerCase();
  const retryAfterMs = extractRetryAfterMs(err);
  if (anyErr?.code === "invalid_response" || lower.includes("unexpected end of json") || err instanceof SyntaxError) {
    return {
      code: "invalid_response",
      httpStatus: 502,
      upstreamStatus: rawStatus !== 500 ? rawStatus : void 0,
      message: "The AI response was incomplete or invalid JSON. Please retry\u2014your uploaded photos and completed stages are preserved.",
      retryable: true
    };
  }
  if (anyErr?.name === "RequestTimeoutError" || rawStatus === 408 || rawStatus === 504 || lower.includes("timed out") || lower.includes("timeout")) {
    return {
      code: "timeout",
      httpStatus: 504,
      upstreamStatus: rawStatus,
      message: "The Gemini request timed out before finishing. Please retry\u2014your uploaded photos and completed stages are preserved.",
      retryable: true
    };
  }
  const isInvalidKey = rawStatus === 401 || lower.includes("api_key_invalid") || lower.includes("api key not valid") || lower.includes("invalid api key") || lower.includes("invalid_api_key");
  if (isInvalidKey) {
    return {
      code: "invalid_key",
      httpStatus: 401,
      upstreamStatus: rawStatus,
      message: "The configured Gemini API key was rejected as invalid. Please verify GEMINI_API_KEY (or fallback GEMINI_API_KEY2) in Settings > Secrets.",
      retryable: false
    };
  }
  if (rawStatus === 403 || lower.includes("permission_denied") || lower.includes("permission denied")) {
    return {
      code: "permission_denied",
      httpStatus: 403,
      upstreamStatus: rawStatus,
      message: "The configured Gemini API key does not have permission to access this model or API. Please check your key permissions in Settings > Secrets.",
      retryable: false
    };
  }
  if (rawStatus === 429) {
    const isQuota = lower.includes("quota") || lower.includes("resource_exhausted") || lower.includes("billing") || lower.includes("exceeded your current quota") || lower.includes("daily limit");
    if (isQuota) {
      return {
        code: "quota_exhausted",
        httpStatus: 429,
        upstreamStatus: 429,
        message: "Gemini API quota has been exhausted for the active key. Requests are not retried automatically\u2014please wait for quota reset or update your key tier in Settings > Secrets.",
        retryable: false
      };
    }
    return {
      code: "rate_limited",
      httpStatus: 429,
      upstreamStatus: 429,
      retryAfterMs,
      message: "Gemini API rate limit reached temporarily. Please wait a moment and try again.",
      retryable: true
    };
  }
  if (rawStatus === 404 || lower.includes("not_found") || lower.includes("model not found")) {
    return {
      code: "model_not_found",
      httpStatus: 404,
      upstreamStatus: 404,
      message: `The requested Gemini model (${modelName}) was not found or is unavailable for the active key.`,
      retryable: false
    };
  }
  if (rawStatus === 400) {
    return {
      code: "bad_request",
      httpStatus: 400,
      upstreamStatus: 400,
      message: "The AI request could not be processed with the provided input. Please check your request and try again.",
      retryable: false
    };
  }
  return {
    code: "upstream_error",
    httpStatus: rawStatus >= 500 && rawStatus <= 599 ? rawStatus : 502,
    upstreamStatus: rawStatus,
    message: "Unable to reach the Gemini API service right now. Please try again shortly.",
    retryable: rawStatus >= 500 || rawStatus === 0 || lower.includes("network") || lower.includes("econnreset") || lower.includes("fetch failed")
  };
}
function recordGeminiSuccess(keyHash, keySource) {
  cachedHealth = {
    keyHash,
    keySource,
    status: "connected",
    verified: true,
    checkedAtMs: Date.now(),
    message: `Gemini API connectivity verified using ${keySource}.`
  };
}
function recordGeminiFailure(keyHash, keySource, classified) {
  if (classified.code === "bad_request" && cachedHealth?.keyHash === keyHash) {
    return;
  }
  cachedHealth = {
    keyHash,
    keySource,
    status: classified.code,
    verified: false,
    checkedAtMs: Date.now(),
    message: classified.message
  };
}
function getGeminiStatusSnapshot() {
  const resolved = resolveActiveKey();
  if (!resolved) {
    return {
      keyConfigured: false,
      keySource: null,
      aiConfigured: false,
      aiVerified: false,
      aiStatus: "missing_key",
      checkedAt: null,
      message: getMissingKeyMessage("AI features")
    };
  }
  if (cachedHealth && cachedHealth.keyHash === resolved.keyHash) {
    return {
      keyConfigured: true,
      keySource: resolved.keySource,
      aiConfigured: cachedHealth.verified,
      aiVerified: cachedHealth.verified,
      aiStatus: cachedHealth.status,
      checkedAt: new Date(cachedHealth.checkedAtMs).toISOString(),
      message: cachedHealth.message
    };
  }
  return {
    keyConfigured: true,
    keySource: resolved.keySource,
    aiConfigured: false,
    aiVerified: false,
    aiStatus: "unverified",
    checkedAt: null,
    message: `${resolved.keySource} is set on the server, but live Gemini API connectivity has not been verified yet.`
  };
}
async function verifyGeminiConnectivity(force = false) {
  const ctx = getGeminiContext();
  if (!ctx) {
    return getGeminiStatusSnapshot();
  }
  const now = Date.now();
  if (cachedHealth && cachedHealth.keyHash === ctx.keyHash) {
    const age = now - cachedHealth.checkedAtMs;
    const isBlocked = cachedHealth.status === "quota_exhausted" || cachedHealth.status === "invalid_key" || cachedHealth.status === "permission_denied";
    const ttl = isBlocked ? HEALTH_TTL_BLOCKED_MS : cachedHealth.verified ? HEALTH_TTL_CONNECTED_MS : HEALTH_TTL_TRANSIENT_MS;
    if (age < ttl && (!force || cachedHealth.status === "quota_exhausted")) {
      return getGeminiStatusSnapshot();
    }
  }
  if (inflightVerify) {
    return inflightVerify;
  }
  inflightVerify = (async () => {
    const startedAt = Date.now();
    const checkController = new AbortController();
    try {
      const interaction = await withAbortSignal(
        ctx.ai.interactions.create(
          {
            model: DEFAULT_GEMINI_MODEL,
            input: "Reply with OK.",
            store: false,
            generation_config: { thinking_level: "minimal" }
          },
          {
            timeout_ms: 12e3,
            retries: { strategy: "none" },
            signal: checkController.signal
          }
        ),
        checkController.signal,
        12e3
      );
      if (!interaction || typeof interaction.output_text !== "string" && !interaction.id) {
        const fallbackErr = classifyGeminiError(new Error("Empty response from connectivity check"));
        recordGeminiFailure(ctx.keyHash, ctx.keySource, fallbackErr);
        return getGeminiStatusSnapshot();
      }
      recordGeminiSuccess(ctx.keyHash, ctx.keySource);
      return getGeminiStatusSnapshot();
    } catch (err) {
      const classified = classifyGeminiError(err);
      recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
      console.error(
        `[gemini] connectivity check failed code=${classified.code} status=${classified.upstreamStatus ?? classified.httpStatus} durationMs=${Date.now() - startedAt}`
      );
      return getGeminiStatusSnapshot();
    } finally {
      checkController.abort();
      inflightVerify = null;
    }
  })();
  return inflightVerify;
}
function createRateLimiter(options) {
  const buckets = /* @__PURE__ */ new Map();
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [ip, hits] of buckets.entries()) {
      const active = hits.filter((t) => t > cutoff);
      if (active.length === 0) buckets.delete(ip);
      else buckets.set(ip, active);
    }
  }, Math.max(options.windowMs, 6e4));
  if (typeof cleanupTimer.unref === "function") cleanupTimer.unref();
  return (req, res, next) => {
    const forwarded = req.headers["x-forwarded-for"];
    const rawIp = typeof forwarded === "string" && forwarded.trim() ? forwarded.split(",")[0].trim() : req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const hits = (buckets.get(rawIp) ?? []).filter((t) => t > cutoff);
    if (hits.length >= options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((hits[0] + options.windowMs - now) / 1e3));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        error: `Too many ${options.label} requests. Please wait ${retryAfterSec}s before trying again.`
      });
      return;
    }
    hits.push(now);
    buckets.set(rawIp, hits);
    next();
  };
}
function isAbortError(err) {
  const anyErr = err;
  return anyErr?.name === "AbortError" || anyErr?.code === "ABORT_ERR";
}
function sleepWithAbort(ms, signal) {
  if (!signal) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  if (signal.aborted) {
    return Promise.reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
function withAbortSignal(promise, signal, timeoutMs) {
  if (!signal && !timeoutMs) return promise;
  if (signal?.aborted) {
    return Promise.reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer;
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
    };
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
    if (timeoutMs && timeoutMs > 0) {
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(Object.assign(new Error("Upstream Gemini request timed out."), { code: 504 }));
      }, timeoutMs);
    }
    promise.then(
      (val) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(val);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      }
    );
  });
}
async function runGeminiWithRetry(operation, options = {}) {
  const modelName = options.modelName ?? DEFAULT_GEMINI_MODEL;
  const maxRetries = Math.max(0, Math.min(3, options.maxRetries ?? 2));
  const baseDelayMs = options.baseDelayMs ?? 700;
  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (options.signal?.aborted) {
      throw Object.assign(new Error("Aborted"), { name: "AbortError" });
    }
    options.onAttempt?.(attempt + 1);
    const attemptController = new AbortController();
    const onExternalAbort = () => attemptController.abort();
    if (options.signal) {
      options.signal.addEventListener("abort", onExternalAbort, { once: true });
    }
    const startedAt = Date.now();
    try {
      const value = await withAbortSignal(
        operation({ attempt: attempt + 1, signal: attemptController.signal }),
        attemptController.signal,
        options.timeoutMs
      );
      return { value, attempts: attempt + 1 };
    } catch (err) {
      attemptController.abort();
      lastErr = err;
      if (isAbortError(err) && options.signal?.aborted) {
        throw err;
      }
      const classified = classifyGeminiError(err, modelName);
      const shouldRetry = attempt < maxRetries && classified.retryable;
      console.warn(
        `[gemini] attempt=${attempt + 1}/${maxRetries + 1} model=${modelName} code=${classified.code} status=${classified.upstreamStatus ?? classified.httpStatus} durationMs=${Date.now() - startedAt} retry=${shouldRetry}`
      );
      if (!shouldRetry) {
        throw err;
      }
      const expDelay = Math.min(1e4, Math.round(baseDelayMs * Math.pow(2, attempt) + Math.random() * 300));
      const delayMs = classified.retryAfterMs ? Math.max(expDelay, classified.retryAfterMs) : expDelay;
      await sleepWithAbort(delayMs, options.signal);
    } finally {
      if (options.signal) {
        options.signal.removeEventListener("abort", onExternalAbort);
      }
    }
  }
  throw lastErr;
}

// src/lib/sceneLogic.ts
var VALID_WALL_SURFACES = /* @__PURE__ */ new Set([
  "plaster",
  "wallpaper",
  "marble",
  "stone",
  "wood",
  "tiles",
  "concrete"
]);
var VALID_MATERIAL_TYPES = /* @__PURE__ */ new Set([
  "default",
  "fabric",
  "linen",
  "velvet",
  "suede",
  "leather",
  "wood",
  "brushed_metal",
  "metal",
  "glass",
  "marble",
  "granite",
  "stone",
  "concrete",
  "ceramic",
  "tiles",
  "painted"
]);
var VALID_FLOOR_IDS = new Set(FLOOR_MATERIALS.map((f) => f.id));
var VALID_WALL_IDS = new Set(WALL_PALETTE.map((w) => w.id));
var VALID_CEILING_IDS = new Set(CEILING_FINISHES.map((c) => c.id));
var VALID_LIGHTING_IDS = new Set(LIGHTING_PRESETS.map((l) => l.id));
var VALID_WALL_SIDES = /* @__PURE__ */ new Set(["north", "south", "east", "west"]);
var VALID_CATEGORIES = /* @__PURE__ */ new Set([
  "sofas",
  "chairs",
  "tables",
  "beds",
  "wardrobes",
  "cabinets",
  "appliances",
  "lighting",
  "decor",
  "openings",
  "flooring",
  "walls"
]);
function clamp(val, min, max) {
  return Math.min(Math.max(val, min), max);
}
function isValidHexColor(value) {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}
function clampItemToRoom(item, dims) {
  const halfW = dims.width / 2;
  const halfL = dims.length / 2;
  const scale = clamp(item.scale, 0.6, 1.6);
  const cos = Math.abs(Math.cos(item.rotationY));
  const sin = Math.abs(Math.sin(item.rotationY));
  const effHalfW = (item.dimensions.width * cos + item.dimensions.depth * sin) * scale / 2;
  const effHalfD = (item.dimensions.width * sin + item.dimensions.depth * cos) * scale / 2;
  const pad = 0.08;
  const maxX = Math.max(0, halfW - Math.min(effHalfW, halfW - 0.1) - pad);
  const maxZ = Math.max(0, halfL - Math.min(effHalfD, halfL - 0.1) - pad);
  const nextX = clamp(item.position.x, -maxX, maxX);
  const nextZ = clamp(item.position.z, -maxZ, maxZ);
  let nextY = 0;
  if (item.ceilingMounted) {
    nextY = Math.max(1.85, dims.height - item.dimensions.height * scale * 0.9);
  } else if (item.wallMounted) {
    nextY = clamp(item.position.y, 0.4, Math.max(1.1, dims.height - 0.35));
  } else if (Number.isFinite(item.position.y)) {
    nextY = clamp(item.position.y, 0, Math.max(0.2, dims.height - 0.3));
  }
  return {
    ...item,
    scale,
    position: {
      x: Number(nextX.toFixed(3)),
      y: Number(nextY.toFixed(3)),
      z: Number(nextZ.toFixed(3))
    }
  };
}
function createSceneItemFromAsset(assetId, dims, options) {
  const asset = getAssetById(assetId);
  if (!asset || !asset.modelId) return null;
  const variant = asset.variants.find((v) => v.id === options?.variantId) ?? asset.variants[0];
  const defaultY = asset.ceilingMounted ? dims.height - asset.dimensions.height * 0.9 : asset.wallMounted ? 1.55 : 0;
  const defaultZ = asset.wallMounted ? -dims.length / 2 + 0.06 : 0;
  const raw = {
    id: options?.id ?? `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    assetId: asset.id,
    modelId: asset.modelId,
    name: asset.name,
    category: asset.category,
    position: {
      x: options?.x ?? 0,
      y: options?.y ?? defaultY,
      z: options?.z ?? defaultZ
    },
    rotationY: options?.rotationY ?? 0,
    scale: options?.scale ?? 1,
    variantId: variant.id,
    color: variant.color,
    secondaryColor: variant.secondaryColor,
    originalColor: variant.color,
    originalSecondaryColor: variant.secondaryColor,
    dimensions: { ...asset.dimensions },
    priceUsd: asset.priceUsd,
    wallMounted: asset.wallMounted,
    ceilingMounted: asset.ceilingMounted
  };
  return clampItemToRoom(raw, dims);
}
function validateDesignCommand(raw) {
  if (!raw || typeof raw !== "object") return null;
  const cmd = raw;
  const type = cmd.type;
  switch (type) {
    case "set_wall_color": {
      if (!isValidHexColor(cmd.color)) return null;
      const result = {
        type: "set_wall_color",
        color: cmd.color.trim()
      };
      if (typeof cmd.finish === "string" && VALID_WALL_IDS.has(cmd.finish)) {
        result.finish = cmd.finish;
      }
      if (typeof cmd.wallSide === "string" && VALID_WALL_SIDES.has(cmd.wallSide)) {
        result.wallSide = cmd.wallSide;
      }
      if (typeof cmd.surfaceType === "string" && VALID_WALL_SURFACES.has(cmd.surfaceType)) {
        result.surfaceType = cmd.surfaceType;
      }
      if (typeof cmd.roughness === "number" && Number.isFinite(cmd.roughness)) {
        result.roughness = clamp(cmd.roughness, 0.1, 1);
      }
      if (typeof cmd.accentWallSide === "string" && VALID_WALL_SIDES.has(cmd.accentWallSide) && isValidHexColor(cmd.accentWallColor)) {
        result.accentWallSide = cmd.accentWallSide;
        result.accentWallColor = cmd.accentWallColor.trim();
      }
      return result;
    }
    case "set_floor_material": {
      if (typeof cmd.material !== "string" || !VALID_FLOOR_IDS.has(cmd.material)) {
        return null;
      }
      const result = {
        type: "set_floor_material",
        material: cmd.material
      };
      if (isValidHexColor(cmd.colorTint)) {
        result.colorTint = cmd.colorTint.trim();
      }
      if (typeof cmd.roughness === "number" && Number.isFinite(cmd.roughness)) {
        result.roughness = clamp(cmd.roughness, 0.08, 1);
      }
      return result;
    }
    case "set_ceiling_finish": {
      if (typeof cmd.finish !== "string" || !VALID_CEILING_IDS.has(cmd.finish)) {
        return null;
      }
      return {
        type: "set_ceiling_finish",
        finish: cmd.finish,
        ...isValidHexColor(cmd.color) ? { color: cmd.color.trim() } : {},
        ...typeof cmd.showCeiling === "boolean" ? { showCeiling: cmd.showCeiling } : {}
      };
    }
    case "set_lighting": {
      const result = { type: "set_lighting" };
      if (typeof cmd.preset === "string" && VALID_LIGHTING_IDS.has(cmd.preset)) {
        result.preset = cmd.preset;
      }
      if (typeof cmd.brightness === "number" && Number.isFinite(cmd.brightness)) {
        result.brightness = clamp(cmd.brightness, 0.5, 1.6);
      }
      if (typeof cmd.exposure === "number" && Number.isFinite(cmd.exposure)) {
        result.exposure = clamp(cmd.exposure, 0.75, 1.45);
      }
      if (typeof cmd.warmth === "number" && Number.isFinite(cmd.warmth)) {
        result.warmth = clamp(cmd.warmth, 0, 1);
      }
      if (typeof cmd.sunAzimuth === "number" && Number.isFinite(cmd.sunAzimuth)) {
        result.sunAzimuth = (cmd.sunAzimuth % 360 + 360) % 360;
      }
      if (typeof cmd.sunElevation === "number" && Number.isFinite(cmd.sunElevation)) {
        result.sunElevation = clamp(cmd.sunElevation, 5, 85);
      }
      if (typeof cmd.sunIntensity === "number" && Number.isFinite(cmd.sunIntensity)) {
        result.sunIntensity = clamp(cmd.sunIntensity, 0, 2.2);
      }
      if (typeof cmd.ambientIntensity === "number" && Number.isFinite(cmd.ambientIntensity)) {
        result.ambientIntensity = clamp(cmd.ambientIntensity, 0.1, 1.5);
      }
      if (typeof cmd.ceilingLightIntensity === "number" && Number.isFinite(cmd.ceilingLightIntensity)) {
        result.ceilingLightIntensity = clamp(cmd.ceilingLightIntensity, 0, 2);
      }
      if (typeof cmd.pendantLightIntensity === "number" && Number.isFinite(cmd.pendantLightIntensity)) {
        result.pendantLightIntensity = clamp(cmd.pendantLightIntensity, 0, 2);
      }
      if (typeof cmd.spotLightIntensity === "number" && Number.isFinite(cmd.spotLightIntensity)) {
        result.spotLightIntensity = clamp(cmd.spotLightIntensity, 0, 2.5);
      }
      if (typeof cmd.artificialColorTemp === "number" && Number.isFinite(cmd.artificialColorTemp)) {
        result.artificialColorTemp = clamp(cmd.artificialColorTemp, 2e3, 6500);
      }
      if (isValidHexColor(cmd.artificialColor)) {
        result.artificialColor = cmd.artificialColor.trim();
      }
      if (typeof cmd.whiteBalance === "number" && Number.isFinite(cmd.whiteBalance)) {
        result.whiteBalance = clamp(cmd.whiteBalance, -1, 1);
      }
      if (typeof cmd.shadowSoftness === "number" && Number.isFinite(cmd.shadowSoftness)) {
        result.shadowSoftness = clamp(cmd.shadowSoftness, 1, 4);
      }
      if (cmd.qualityMode === "preview" || cmd.qualityMode === "high") {
        result.qualityMode = cmd.qualityMode;
      }
      return result;
    }
    case "add_item": {
      if (typeof cmd.assetId !== "string") return null;
      const asset = getAssetById(cmd.assetId);
      if (!asset || !asset.modelId) return null;
      return {
        type: "add_item",
        assetId: asset.id,
        ...typeof cmd.x === "number" && Number.isFinite(cmd.x) ? { x: cmd.x } : {},
        ...typeof cmd.z === "number" && Number.isFinite(cmd.z) ? { z: cmd.z } : {},
        ...typeof cmd.rotationY === "number" && Number.isFinite(cmd.rotationY) ? { rotationY: cmd.rotationY } : {},
        ...typeof cmd.variantId === "string" ? { variantId: cmd.variantId } : {}
      };
    }
    case "replace_item": {
      if (typeof cmd.newAssetId !== "string") return null;
      const asset = getAssetById(cmd.newAssetId);
      if (!asset || !asset.modelId) return null;
      return {
        type: "replace_item",
        newAssetId: asset.id,
        ...typeof cmd.targetItemId === "string" ? { targetItemId: cmd.targetItemId } : {},
        ...typeof cmd.targetCategory === "string" && VALID_CATEGORIES.has(cmd.targetCategory) ? { targetCategory: cmd.targetCategory } : {},
        ...typeof cmd.variantId === "string" ? { variantId: cmd.variantId } : {}
      };
    }
    case "move_item": {
      if (typeof cmd.itemId !== "string" || typeof cmd.x !== "number" || typeof cmd.z !== "number" || !Number.isFinite(cmd.x) || !Number.isFinite(cmd.z)) {
        return null;
      }
      return {
        type: "move_item",
        itemId: cmd.itemId,
        x: cmd.x,
        z: cmd.z,
        ...typeof cmd.y === "number" && Number.isFinite(cmd.y) ? { y: cmd.y } : {},
        ...typeof cmd.rotationY === "number" && Number.isFinite(cmd.rotationY) ? { rotationY: cmd.rotationY } : {}
      };
    }
    case "scale_item": {
      if (typeof cmd.itemId !== "string" || typeof cmd.scale !== "number" || !Number.isFinite(cmd.scale)) {
        return null;
      }
      return {
        type: "scale_item",
        itemId: cmd.itemId,
        scale: clamp(cmd.scale, 0.6, 1.6)
      };
    }
    case "recolor_item": {
      if (!isValidHexColor(cmd.color)) return null;
      return {
        type: "recolor_item",
        color: cmd.color.trim(),
        ...isValidHexColor(cmd.secondaryColor) ? { secondaryColor: cmd.secondaryColor.trim() } : {},
        ...typeof cmd.materialType === "string" && VALID_MATERIAL_TYPES.has(cmd.materialType) ? { materialType: cmd.materialType } : {},
        ...typeof cmd.itemId === "string" ? { itemId: cmd.itemId } : {},
        ...typeof cmd.targetCategory === "string" && VALID_CATEGORIES.has(cmd.targetCategory) ? { targetCategory: cmd.targetCategory } : {}
      };
    }
    case "remove_item": {
      if (typeof cmd.itemId !== "string") return null;
      return { type: "remove_item", itemId: cmd.itemId };
    }
    case "resize_room": {
      return {
        type: "resize_room",
        ...typeof cmd.width === "number" && Number.isFinite(cmd.width) ? { width: clamp(cmd.width, 3, 14) } : {},
        ...typeof cmd.length === "number" && Number.isFinite(cmd.length) ? { length: clamp(cmd.length, 3, 14) } : {},
        ...typeof cmd.height === "number" && Number.isFinite(cmd.height) ? { height: clamp(cmd.height, 2.4, 4.8) } : {}
      };
    }
    case "auto_arrange":
      return { type: "auto_arrange" };
    default:
      return null;
  }
}

// src/lib/photoTo3d.ts
var MAX_PHOTO_RAW_BYTES = 12 * 1024 * 1024;
var VALID_ROOM_TYPES = /* @__PURE__ */ new Set([
  "living",
  "bedroom",
  "kitchen",
  "dining",
  "bathroom",
  "office",
  "study",
  "studio"
]);
var VALID_WALL_SIDES2 = /* @__PURE__ */ new Set(["north", "south", "east", "west"]);
var VALID_WALL_SURFACES2 = /* @__PURE__ */ new Set([
  "plaster",
  "wallpaper",
  "marble",
  "stone",
  "wood",
  "tiles",
  "concrete"
]);
var VALID_FLOOR_IDS2 = new Set(FLOOR_MATERIALS.map((f) => f.id));
var VALID_CEILING_IDS2 = new Set(CEILING_FINISHES.map((c) => c.id));
var VALID_LIGHTING_IDS2 = new Set(LIGHTING_PRESETS.map((l) => l.id));
var VALID_WALL_FINISH_IDS = new Set(WALL_PALETTE.map((w) => w.id));
var VALID_MATERIAL_TYPES2 = /* @__PURE__ */ new Set([
  "default",
  "fabric",
  "linen",
  "velvet",
  "suede",
  "leather",
  "wood",
  "brushed_metal",
  "metal",
  "glass",
  "marble",
  "granite",
  "stone",
  "concrete",
  "ceramic",
  "tiles",
  "painted"
]);
function closestWallFinish(hex) {
  const toRgb = (h) => ({
    r: parseInt(h.slice(1, 3), 16),
    g: parseInt(h.slice(3, 5), 16),
    b: parseInt(h.slice(5, 7), 16)
  });
  const target = toRgb(isValidHexColor(hex) ? hex : "#ECE8E0");
  let best = "limewash_ivory";
  let bestDist = Infinity;
  for (const preset of WALL_PALETTE) {
    const p = toRgb(preset.color);
    const d = (p.r - target.r) ** 2 + (p.g - target.g) ** 2 + (p.b - target.b) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = preset.id;
    }
  }
  return best;
}
function sanitizePhotoAnalysis(raw, userDimensions) {
  const obj = raw && typeof raw === "object" ? raw : {};
  const rawDims = obj.dimensions && typeof obj.dimensions === "object" ? obj.dimensions : {};
  const hasUserW = typeof userDimensions?.width === "number" && Number.isFinite(userDimensions.width);
  const hasUserL = typeof userDimensions?.length === "number" && Number.isFinite(userDimensions.length);
  const hasUserH = typeof userDimensions?.height === "number" && Number.isFinite(userDimensions.height);
  const userProvidedAll = hasUserW && hasUserL;
  const width = clamp(
    hasUserW ? userDimensions.width : Number(rawDims.width) || 5.2,
    3,
    14
  );
  const length = clamp(
    hasUserL ? userDimensions.length : Number(rawDims.length) || 4.6,
    3,
    14
  );
  const height = clamp(
    hasUserH ? userDimensions.height : Number(rawDims.height) || 2.85,
    2.4,
    4.8
  );
  const roomType = typeof obj.roomType === "string" && VALID_ROOM_TYPES.has(obj.roomType) ? obj.roomType : "living";
  const rawWalls = obj.walls && typeof obj.walls === "object" ? obj.walls : {};
  const primaryColor = isValidHexColor(rawWalls.primaryColor) ? rawWalls.primaryColor.toUpperCase() : "#ECE8E0";
  const surfaceType = typeof rawWalls.surfaceType === "string" && VALID_WALL_SURFACES2.has(rawWalls.surfaceType) ? rawWalls.surfaceType : "plaster";
  const rawFloor = obj.floor && typeof obj.floor === "object" ? obj.floor : {};
  const floorMaterial = typeof rawFloor.material === "string" && VALID_FLOOR_IDS2.has(rawFloor.material) ? rawFloor.material : "european_oak";
  const rawCeiling = obj.ceiling && typeof obj.ceiling === "object" ? obj.ceiling : {};
  const ceilingFinish = typeof rawCeiling.finish === "string" && VALID_CEILING_IDS2.has(rawCeiling.finish) ? rawCeiling.finish : "matte_white";
  const ceilingColor = isValidHexColor(rawCeiling.color) ? rawCeiling.color.toUpperCase() : "#F3F1EC";
  const rawLighting = obj.lighting && typeof obj.lighting === "object" ? obj.lighting : {};
  const lightingPreset = typeof rawLighting.preset === "string" && VALID_LIGHTING_IDS2.has(rawLighting.preset) ? rawLighting.preset : "morning_daylight";
  const rawOpenings = Array.isArray(obj.openings) ? obj.openings : [];
  const openings = rawOpenings.slice(0, 8).map((entry, idx) => {
    const o = entry && typeof entry === "object" ? entry : {};
    const type = o.type === "door" ? "door" : "window";
    const wall = typeof o.wall === "string" && VALID_WALL_SIDES2.has(o.wall) ? o.wall : type === "window" ? "west" : "east";
    const span = wall === "north" || wall === "south" ? width : length;
    const w = clamp(Number(o.width) || (type === "window" ? 1.8 : 0.95), 0.6, Math.max(0.8, span - 0.6));
    const h = clamp(Number(o.height) || (type === "window" ? 1.6 : 2.1), 0.7, Math.max(0.9, height - 0.25));
    const maxOffset = Math.max(0, span / 2 - w / 2 - 0.2);
    return {
      id: `op_${type}_${idx + 1}`,
      type,
      wall,
      offset: Number(clamp(Number(o.offset) || 0, -maxOffset, maxOffset).toFixed(2)),
      width: Number(w.toFixed(2)),
      height: Number(h.toFixed(2)),
      sillHeight: type === "door" ? 0 : Number(clamp(Number(o.sillHeight) ?? 0.7, 0, Math.max(0, height - h - 0.1)).toFixed(2)),
      confidence: o.confidence === "detected" ? "detected" : "estimated",
      notes: typeof o.notes === "string" ? o.notes.slice(0, 140) : void 0
    };
  });
  const rawItems = Array.isArray(obj.detectedItems) ? obj.detectedItems : [];
  const detectedItems = rawItems.slice(0, 18).map((entry, idx) => {
    const it = entry && typeof entry === "object" ? entry : {};
    const matched = typeof it.matchedAssetId === "string" && getAssetById(it.matchedAssetId)?.modelId ? it.matchedAssetId : void 0;
    return {
      id: `det_${idx + 1}`,
      label: typeof it.label === "string" && it.label.trim() ? it.label.trim().slice(0, 60) : `Item ${idx + 1}`,
      category: typeof it.category === "string" && it.category.trim() ? it.category.trim().slice(0, 30) : "furniture",
      approximateColor: isValidHexColor(it.approximateColor) ? it.approximateColor.toUpperCase() : void 0,
      approximateMaterial: typeof it.approximateMaterial === "string" ? it.approximateMaterial.slice(0, 40) : void 0,
      action: it.action === "preserve" || it.action === "remove" ? it.action : "replace",
      matchedAssetId: matched,
      confidence: it.confidence === "detected" ? "detected" : "estimated"
    };
  });
  const warnings = Array.isArray(obj.uncertaintyWarnings) ? obj.uncertaintyWarnings.filter((w) => typeof w === "string" && w.trim().length > 0).slice(0, 6) : [];
  if (!userProvidedAll && !warnings.some((w) => /dimension|measure|estimate/i.test(w))) {
    warnings.unshift("Dimensions are estimated from visual perspective. Please confirm width, length, and ceiling height before generating the 3D room.");
  }
  return {
    roomType,
    roomTypeConfidence: obj.roomTypeConfidence === "detected" ? "detected" : "estimated",
    dimensions: {
      width: Number(width.toFixed(2)),
      length: Number(length.toFixed(2)),
      height: Number(height.toFixed(2)),
      source: userProvidedAll ? "user" : "estimated",
      confidence: userProvidedAll ? "high" : rawDims.confidence === "medium" || rawDims.confidence === "high" ? rawDims.confidence : "low",
      note: typeof rawDims.note === "string" && rawDims.note.trim() ? rawDims.note.slice(0, 220) : userProvidedAll ? "Using user-provided room measurements." : "Approximate size inferred from visible architectural cues."
    },
    walls: {
      primaryColor,
      surfaceType,
      notes: typeof rawWalls.notes === "string" ? rawWalls.notes.slice(0, 180) : void 0
    },
    floor: {
      material: floorMaterial,
      colorTint: isValidHexColor(rawFloor.colorTint) ? rawFloor.colorTint.toUpperCase() : void 0,
      notes: typeof rawFloor.notes === "string" ? rawFloor.notes.slice(0, 180) : void 0
    },
    ceiling: {
      finish: ceilingFinish,
      color: ceilingColor,
      notes: typeof rawCeiling.notes === "string" ? rawCeiling.notes.slice(0, 180) : void 0
    },
    lighting: {
      preset: lightingPreset,
      sources: Array.isArray(rawLighting.sources) ? rawLighting.sources.filter((s) => typeof s === "string").slice(0, 6) : []
    },
    openings,
    detectedItems,
    architecturalFeatures: Array.isArray(obj.architecturalFeatures) ? obj.architecturalFeatures.filter((f) => typeof f === "string").slice(0, 8) : [],
    cornersVisible: Math.max(0, Math.min(4, Math.round(Number(obj.cornersVisible) || 0))),
    summary: typeof obj.summary === "string" && obj.summary.trim() ? obj.summary.slice(0, 320) : "Analysed room structure, finishes, lighting, and visible furnishings.",
    uncertaintyWarnings: warnings,
    dimensionConfirmationNeeded: !userProvidedAll || Boolean(obj.dimensionConfirmationNeeded)
  };
}
function buildEditableSceneFromPhotoSpec(rawSpec, analysis, fallbackName = "Photo-to-3D Room") {
  const spec = rawSpec && typeof rawSpec === "object" ? rawSpec : {};
  const dims = {
    width: clamp(analysis.dimensions.width, 3, 14),
    length: clamp(analysis.dimensions.length, 3, 14),
    height: clamp(analysis.dimensions.height, 2.4, 4.8)
  };
  const openings = analysis.openings.map((op) => {
    const span = op.wall === "north" || op.wall === "south" ? dims.width : dims.length;
    const w = clamp(op.width, 0.6, Math.max(0.8, span - 0.5));
    const h = clamp(op.height, 0.7, Math.max(0.9, dims.height - 0.2));
    const maxOffset = Math.max(0, span / 2 - w / 2 - 0.15);
    return {
      id: op.id,
      type: op.type,
      wall: op.wall,
      offset: Number(clamp(op.offset, -maxOffset, maxOffset).toFixed(2)),
      width: Number(w.toFixed(2)),
      height: Number(h.toFixed(2)),
      sillHeight: op.type === "door" ? 0 : Number(clamp(op.sillHeight, 0, Math.max(0, dims.height - h - 0.1)).toFixed(2))
    };
  });
  const rawSurfaces = spec.surfaces && typeof spec.surfaces === "object" ? spec.surfaces : {};
  const wallColor = isValidHexColor(rawSurfaces.wallColor) ? rawSurfaces.wallColor.toUpperCase() : analysis.walls.primaryColor;
  const wallFinish = typeof rawSurfaces.wallFinish === "string" && VALID_WALL_FINISH_IDS.has(rawSurfaces.wallFinish) ? rawSurfaces.wallFinish : closestWallFinish(wallColor);
  const wallSurfaceType = typeof rawSurfaces.wallSurfaceType === "string" && VALID_WALL_SURFACES2.has(rawSurfaces.wallSurfaceType) ? rawSurfaces.wallSurfaceType : analysis.walls.surfaceType;
  const floorMaterial = typeof rawSurfaces.floorMaterial === "string" && VALID_FLOOR_IDS2.has(rawSurfaces.floorMaterial) ? rawSurfaces.floorMaterial : analysis.floor.material;
  const floorPreset = FLOOR_MATERIALS.find((f) => f.id === floorMaterial) ?? FLOOR_MATERIALS[0];
  const floorColorTint = isValidHexColor(rawSurfaces.floorColorTint) ? rawSurfaces.floorColorTint.toUpperCase() : analysis.floor.colorTint ?? floorPreset.defaultTint;
  const ceilingFinish = typeof rawSurfaces.ceilingFinish === "string" && VALID_CEILING_IDS2.has(rawSurfaces.ceilingFinish) ? rawSurfaces.ceilingFinish : analysis.ceiling.finish;
  const ceilingPreset = CEILING_FINISHES.find((c) => c.id === ceilingFinish) ?? CEILING_FINISHES[0];
  const perWallOverrides = {};
  if (rawSurfaces.walls && typeof rawSurfaces.walls === "object") {
    for (const side of ["north", "south", "east", "west"]) {
      const cfg = rawSurfaces.walls[side];
      if (cfg && isValidHexColor(cfg.color)) {
        perWallOverrides[side] = {
          color: cfg.color.toUpperCase(),
          ...typeof cfg.surfaceType === "string" && VALID_WALL_SURFACES2.has(cfg.surfaceType) ? { surfaceType: cfg.surfaceType } : {},
          ...typeof cfg.roughness === "number" && Number.isFinite(cfg.roughness) ? { roughness: clamp(cfg.roughness, 0.1, 1) } : {}
        };
      }
    }
  }
  const rawLighting = spec.lighting && typeof spec.lighting === "object" ? spec.lighting : {};
  const lightingPreset = typeof rawLighting.preset === "string" && VALID_LIGHTING_IDS2.has(rawLighting.preset) ? rawLighting.preset : analysis.lighting.preset;
  const lightBase = LIGHTING_PRESETS.find((l) => l.id === lightingPreset) ?? LIGHTING_PRESETS[0];
  const items = [];
  const warnings = [...analysis.uncertaintyWarnings];
  const rawItems = Array.isArray(spec.items) ? spec.items : [];
  let rejectedCount = 0;
  let deduplicatedCount = 0;
  rawItems.slice(0, 26).forEach((entry, idx) => {
    const it = entry && typeof entry === "object" ? entry : {};
    const assetId = typeof it.assetId === "string" ? it.assetId.trim() : "";
    const asset = getAssetById(assetId);
    if (!asset || !asset.modelId) {
      rejectedCount += 1;
      return;
    }
    const baseItem = createSceneItemFromAsset(asset.id, dims, {
      id: `photo_item_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
      x: typeof it.x === "number" && Number.isFinite(it.x) ? it.x : 0,
      y: typeof it.y === "number" && Number.isFinite(it.y) ? it.y : void 0,
      z: typeof it.z === "number" && Number.isFinite(it.z) ? it.z : 0,
      rotationY: typeof it.rotationY === "number" && Number.isFinite(it.rotationY) ? it.rotationY : 0,
      scale: typeof it.scale === "number" && Number.isFinite(it.scale) ? clamp(it.scale, 0.7, 1.35) : 1,
      variantId: typeof it.variantId === "string" ? it.variantId : void 0
    });
    if (!baseItem) return;
    if (isValidHexColor(it.color)) {
      baseItem.color = it.color.toUpperCase();
    }
    if (isValidHexColor(it.secondaryColor)) {
      baseItem.secondaryColor = it.secondaryColor.toUpperCase();
    }
    if (typeof it.materialType === "string" && VALID_MATERIAL_TYPES2.has(it.materialType)) {
      baseItem.materialOverride = { materialType: it.materialType };
    }
    const clamped = clampItemToRoom(baseItem, dims);
    const isDuplicateOverlap = items.some(
      (existing) => existing.assetId === clamped.assetId && Math.abs(existing.position.x - clamped.position.x) < 0.15 && Math.abs(existing.position.y - clamped.position.y) < 0.15 && Math.abs(existing.position.z - clamped.position.z) < 0.15
    );
    if (isDuplicateOverlap) {
      deduplicatedCount += 1;
      return;
    }
    items.push(clamped);
  });
  if (rejectedCount > 0) {
    warnings.push(`${rejectedCount} suggested object(s) did not match a valid 3D catalog asset and were omitted.`);
  }
  if (deduplicatedCount > 0) {
    warnings.push(`${deduplicatedCount} duplicate overlapping object(s) were removed automatically.`);
  }
  const roomType = typeof spec.roomType === "string" && VALID_ROOM_TYPES.has(spec.roomType) ? spec.roomType : analysis.roomType;
  const scene = {
    id: `scene_photo_${Date.now()}`,
    name: typeof spec.name === "string" && spec.name.trim() ? spec.name.trim().slice(0, 64) : fallbackName,
    roomType,
    dimensions: dims,
    openings,
    surfaces: {
      wallColor,
      wallFinish,
      wallSurfaceType,
      wallRoughness: typeof rawSurfaces.wallRoughness === "number" && Number.isFinite(rawSurfaces.wallRoughness) ? clamp(rawSurfaces.wallRoughness, 0.15, 1) : 0.86,
      ...Object.keys(perWallOverrides).length > 0 ? { walls: perWallOverrides } : {},
      floorMaterial,
      floorColorTint,
      floorRoughness: typeof rawSurfaces.floorRoughness === "number" && Number.isFinite(rawSurfaces.floorRoughness) ? clamp(rawSurfaces.floorRoughness, 0.1, 0.95) : 0.52,
      ceilingFinish,
      ceilingColor: isValidHexColor(rawSurfaces.ceilingColor) ? rawSurfaces.ceilingColor.toUpperCase() : ceilingPreset.color,
      showCeiling: true
    },
    lighting: {
      preset: lightingPreset,
      brightness: typeof rawLighting.brightness === "number" && Number.isFinite(rawLighting.brightness) ? clamp(rawLighting.brightness, 0.55, 1.5) : lightBase.brightness,
      exposure: typeof rawLighting.exposure === "number" && Number.isFinite(rawLighting.exposure) ? clamp(rawLighting.exposure, 0.8, 1.35) : lightBase.exposure,
      warmth: typeof rawLighting.warmth === "number" && Number.isFinite(rawLighting.warmth) ? clamp(rawLighting.warmth, 0, 1) : lightBase.warmth
    },
    items,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  const estimatedCostUsd = items.reduce((sum, item) => sum + item.priceUsd, 0);
  return {
    scene,
    rationale: typeof spec.rationale === "string" && spec.rationale.trim() ? spec.rationale.trim() : "Generated an editable 3D room from your uploaded photo analysis and real GRUHABUDDY catalog furniture.",
    warnings,
    budgetNote: typeof spec.budgetNote === "string" ? spec.budgetNote : void 0,
    estimatedCostUsd,
    placedAssetCount: items.length,
    preservedOpeningsCount: openings.length
  };
}
function buildCompactAnalysisCatalog() {
  return ASSET_CATALOG.filter((a) => Boolean(a.modelId)).map((a) => `${a.id}:${a.category}`).join(", ");
}
function buildCompactCatalogForPrompt() {
  return ASSET_CATALOG.filter((a) => Boolean(a.modelId)).map(
    (a) => `${a.id}|${a.category}|${a.dimensions.width}x${a.dimensions.depth}x${a.dimensions.height}|est.${formatInr(usdToInr(a.priceUsd))}`
  ).join("\n");
}
var FINISHING_CATEGORIES = /* @__PURE__ */ new Set(["lighting", "decor"]);
function buildInitialShellResult(analysis, fallbackName, roomTypeOverride) {
  const dims = {
    width: clamp(analysis.dimensions.width, 3, 14),
    length: clamp(analysis.dimensions.length, 3, 14),
    height: clamp(analysis.dimensions.height, 2.4, 4.8)
  };
  const openings = analysis.openings.map((op) => {
    const span = op.wall === "north" || op.wall === "south" ? dims.width : dims.length;
    const w = clamp(op.width, 0.6, Math.max(0.8, span - 0.5));
    const h = clamp(op.height, 0.7, Math.max(0.9, dims.height - 0.2));
    const maxOffset = Math.max(0, span / 2 - w / 2 - 0.15);
    return {
      id: op.id,
      type: op.type,
      wall: op.wall,
      offset: Number(clamp(op.offset, -maxOffset, maxOffset).toFixed(2)),
      width: Number(w.toFixed(2)),
      height: Number(h.toFixed(2)),
      sillHeight: op.type === "door" ? 0 : Number(clamp(op.sillHeight, 0, Math.max(0, dims.height - h - 0.1)).toFixed(2))
    };
  });
  const floorPreset = FLOOR_MATERIALS.find((f) => f.id === analysis.floor.material) ?? FLOOR_MATERIALS[0];
  const ceilingPreset = CEILING_FINISHES.find((c) => c.id === analysis.ceiling.finish) ?? CEILING_FINISHES[0];
  const lightBase = LIGHTING_PRESETS.find((l) => l.id === analysis.lighting.preset) ?? LIGHTING_PRESETS[0];
  const resolvedRoomType = roomTypeOverride ?? analysis.roomType;
  const label = `${resolvedRoomType[0].toUpperCase()}${resolvedRoomType.slice(1)}`;
  const scene = {
    id: `scene_photo_${Date.now()}`,
    name: fallbackName ?? `${label} Room Shell`,
    roomType: resolvedRoomType,
    dimensions: dims,
    openings,
    surfaces: {
      wallColor: isValidHexColor(analysis.walls.primaryColor) ? analysis.walls.primaryColor.toUpperCase() : "#ECE8E0",
      wallFinish: closestWallFinish(analysis.walls.primaryColor),
      wallSurfaceType: analysis.walls.surfaceType,
      wallRoughness: 0.86,
      floorMaterial: floorPreset.id,
      floorColorTint: isValidHexColor(analysis.floor.colorTint) ? analysis.floor.colorTint.toUpperCase() : floorPreset.defaultTint,
      floorRoughness: 0.52,
      ceilingFinish: ceilingPreset.id,
      ceilingColor: isValidHexColor(analysis.ceiling.color) ? analysis.ceiling.color.toUpperCase() : ceilingPreset.color,
      showCeiling: true
    },
    lighting: {
      preset: lightBase.id,
      brightness: lightBase.brightness,
      exposure: lightBase.exposure,
      warmth: lightBase.warmth
    },
    items: [],
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  return {
    scene,
    rationale: "Building your room shell first\u2014furniture, materials, lighting, and decor are being placed progressively.",
    warnings: [...analysis.uncertaintyWarnings],
    estimatedCostUsd: 0,
    placedAssetCount: 0,
    preservedOpeningsCount: openings.length
  };
}
function buildStage4PartialResult(full) {
  const coreItems = full.scene.items.filter((item) => !FINISHING_CATEGORIES.has(item.category) && item.assetId !== "asset_rug" && item.assetId !== "asset_curtain").map((item) => ({
    ...item,
    // Apply raw catalog default appearance in Stage 4; refined overrides arrive in Stage 5
    materialOverride: void 0
  }));
  return {
    ...full,
    scene: {
      ...full.scene,
      items: coreItems,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    rationale: "Core furniture layout is placed. Applying final materials, lighting, and decorative styling\u2026",
    estimatedCostUsd: coreItems.reduce((sum, item) => sum + item.priceUsd, 0),
    placedAssetCount: coreItems.length
  };
}

// src/lib/copilot.ts
var VALID_ROOM_TYPES2 = /* @__PURE__ */ new Set([
  "living",
  "bedroom",
  "kitchen",
  "dining",
  "bathroom",
  "office",
  "study",
  "studio"
]);
var VALID_SUGGESTION_CATEGORIES = /* @__PURE__ */ new Set([
  "style",
  "wall",
  "flooring",
  "ceiling",
  "furniture",
  "lighting",
  "decor",
  "material"
]);
var VALID_WALL_IDS2 = new Set(WALL_PALETTE.map((w) => w.id));
var VALID_WALL_SURFACES3 = /* @__PURE__ */ new Set([
  "plaster",
  "wallpaper",
  "marble",
  "stone",
  "wood",
  "tiles",
  "concrete"
]);
var VALID_FLOOR_IDS3 = new Set(FLOOR_MATERIALS.map((f) => f.id));
var VALID_CEILING_IDS3 = new Set(CEILING_FINISHES.map((c) => c.id));
var VALID_LIGHTING_IDS3 = new Set(LIGHTING_PRESETS.map((l) => l.id));
function computeCopilotPlanBudget(furniture, targetBudgetInr) {
  let totalUsd = 0;
  let count = 0;
  const jsonItems = [];
  for (const item of furniture) {
    const qty = Math.max(1, Math.round(item.quantity || 1));
    const unitInr = Number.isFinite(item.estimatedPriceInr) && item.estimatedPriceInr > 0 ? Math.round(item.estimatedPriceInr) : usdToInr(item.estimatedPriceUsd || 0);
    if (unitInr > 0) {
      count += 1;
    }
    totalUsd += (item.estimatedPriceUsd || 0) * qty;
    jsonItems.push({ item: item.name, quantity: qty, price_inr: unitInr });
  }
  const budgetJson = buildBudgetSummaryJson(jsonItems, targetBudgetInr ?? null);
  return {
    estimatedTotalUsd: Math.round(totalUsd),
    estimatedTotalInr: budgetJson.total_cost_inr,
    remainingBudgetInr: budgetJson.remaining_budget_inr === null ? void 0 : budgetJson.remaining_budget_inr,
    budgetStatus: budgetJson.budget_status,
    pricingAvailable: count > 0,
    budgetJson
  };
}
function mergeCopilotPreferences(base, patch) {
  if (!patch || typeof patch !== "object") return base;
  const p = patch;
  const next = {
    ...base,
    preferredColors: [...base.preferredColors],
    furniturePreferences: [...base.furniturePreferences],
    materialPreferences: [...base.materialPreferences]
  };
  if (typeof p.roomType === "string" && VALID_ROOM_TYPES2.has(p.roomType)) {
    next.roomType = p.roomType;
  }
  if (typeof p.width === "number" && Number.isFinite(p.width) && p.width >= 2.5 && p.width <= 14) {
    next.width = Number(clamp(p.width, 3, 14).toFixed(2));
  }
  if (typeof p.length === "number" && Number.isFinite(p.length) && p.length >= 2.5 && p.length <= 14) {
    next.length = Number(clamp(p.length, 3, 14).toFixed(2));
  }
  if (typeof p.height === "number" && Number.isFinite(p.height) && p.height >= 2.2 && p.height <= 4.8) {
    next.height = Number(clamp(p.height, 2.4, 4.8).toFixed(2));
  }
  if (typeof p.style === "string" && p.style.trim()) {
    next.style = p.style.trim().slice(0, 48);
  }
  if (typeof p.budgetInr === "number" && Number.isFinite(p.budgetInr) && p.budgetInr > 0) {
    next.budgetInr = Math.min(5e7, Math.round(p.budgetInr));
    next.budgetUsd = inrToUsd(next.budgetInr);
  } else if (typeof p.budgetUsd === "number" && Number.isFinite(p.budgetUsd) && p.budgetUsd > 0) {
    next.budgetUsd = Math.min(5e5, Math.round(p.budgetUsd));
    next.budgetInr = usdToInr(next.budgetUsd);
  }
  if (Array.isArray(p.preferredColors)) {
    const incoming = p.preferredColors.filter((c) => typeof c === "string" && c.trim().length > 0).map((c) => c.trim().slice(0, 32));
    if (incoming.length > 0) {
      next.preferredColors = Array.from(/* @__PURE__ */ new Set([...next.preferredColors, ...incoming])).slice(0, 8);
    }
  }
  if (typeof p.colorDescription === "string" && p.colorDescription.trim()) {
    next.colorDescription = p.colorDescription.trim().slice(0, 160);
  }
  if (Array.isArray(p.furniturePreferences)) {
    const incoming = p.furniturePreferences.filter((f) => typeof f === "string" && f.trim().length > 0).map((f) => f.trim().slice(0, 48));
    if (incoming.length > 0) {
      next.furniturePreferences = Array.from(
        /* @__PURE__ */ new Set([...next.furniturePreferences, ...incoming])
      ).slice(0, 12);
    }
  }
  if (typeof p.lightingPreference === "string" && VALID_LIGHTING_IDS3.has(p.lightingPreference)) {
    next.lightingPreference = p.lightingPreference;
  }
  if (typeof p.lightingNotes === "string" && p.lightingNotes.trim()) {
    next.lightingNotes = p.lightingNotes.trim().slice(0, 160);
  }
  if (Array.isArray(p.materialPreferences)) {
    const incoming = p.materialPreferences.filter((m) => typeof m === "string" && m.trim().length > 0).map((m) => m.trim().slice(0, 40));
    if (incoming.length > 0) {
      next.materialPreferences = Array.from(
        /* @__PURE__ */ new Set([...next.materialPreferences, ...incoming])
      ).slice(0, 10);
    }
  }
  if (typeof p.notes === "string" && p.notes.trim()) {
    next.notes = p.notes.trim().slice(0, 300);
  }
  return next;
}
function sanitizeCopilotSuggestions(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  raw.slice(0, 4).forEach((entry, idx) => {
    if (!entry || typeof entry !== "object") return;
    const s = entry;
    const title = typeof s.title === "string" ? s.title.trim().slice(0, 72) : "";
    const value = typeof s.value === "string" ? s.value.trim().slice(0, 96) : "";
    const rationale = typeof s.rationale === "string" ? s.rationale.trim().slice(0, 220) : "";
    if (!title || !value) return;
    const category = typeof s.category === "string" && VALID_SUGGESTION_CATEGORIES.has(s.category) ? s.category : "material";
    const asset = typeof s.assetId === "string" ? getAssetById(s.assetId) : void 0;
    const validAssetId = asset?.modelId ? asset.id : void 0;
    out.push({
      id: `sug_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      category,
      title,
      value,
      rationale: rationale || "Curated to complement your room proportions and style direction.",
      ...isValidHexColor(s.colorHex) ? { colorHex: s.colorHex.toUpperCase() } : {},
      ...validAssetId ? {
        assetId: validAssetId,
        estimatedPriceUsd: asset.priceUsd,
        estimatedPriceInr: usdToInr(asset.priceUsd)
      } : {},
      ...typeof s.floorMaterialId === "string" && VALID_FLOOR_IDS3.has(s.floorMaterialId) ? { floorMaterialId: s.floorMaterialId } : {},
      ...typeof s.wallFinishId === "string" && VALID_WALL_IDS2.has(s.wallFinishId) ? { wallFinishId: s.wallFinishId } : {},
      ...typeof s.wallSurfaceType === "string" && VALID_WALL_SURFACES3.has(s.wallSurfaceType) ? { wallSurfaceType: s.wallSurfaceType } : {},
      ...typeof s.ceilingFinishId === "string" && VALID_CEILING_IDS3.has(s.ceilingFinishId) ? { ceilingFinishId: s.ceilingFinishId } : {},
      ...typeof s.lightingPreset === "string" && VALID_LIGHTING_IDS3.has(s.lightingPreset) ? { lightingPreset: s.lightingPreset } : {},
      status: "pending"
    });
  });
  return out;
}
function sanitizeCopilotDesignPlan(raw, fallbackPrefs) {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw;
  const roomType = typeof obj.roomType === "string" && VALID_ROOM_TYPES2.has(obj.roomType) ? obj.roomType : fallbackPrefs.roomType ?? "living";
  const rawDims = obj.dimensions && typeof obj.dimensions === "object" ? obj.dimensions : {};
  const width = clamp(Number(rawDims.width) || fallbackPrefs.width || 5.2, 3, 14);
  const length = clamp(Number(rawDims.length) || fallbackPrefs.length || 4.4, 3, 14);
  const height = clamp(Number(rawDims.height) || fallbackPrefs.height || 2.9, 2.4, 4.8);
  const rawMat = obj.materials && typeof obj.materials === "object" ? obj.materials : {};
  const wallFinishId = typeof rawMat.wallFinishId === "string" && VALID_WALL_IDS2.has(rawMat.wallFinishId) ? rawMat.wallFinishId : "limewash_ivory";
  const wallPreset = WALL_PALETTE.find((w) => w.id === wallFinishId) ?? WALL_PALETTE[0];
  const wallColor = isValidHexColor(rawMat.wallColor) ? rawMat.wallColor.toUpperCase() : wallPreset.color;
  const wallSurfaceType = typeof rawMat.wallSurfaceType === "string" && VALID_WALL_SURFACES3.has(rawMat.wallSurfaceType) ? rawMat.wallSurfaceType : "plaster";
  const floorMaterialId = typeof rawMat.floorMaterialId === "string" && VALID_FLOOR_IDS3.has(rawMat.floorMaterialId) ? rawMat.floorMaterialId : "european_oak";
  const ceilingFinishId = typeof rawMat.ceilingFinishId === "string" && VALID_CEILING_IDS3.has(rawMat.ceilingFinishId) ? rawMat.ceilingFinishId : "matte_white";
  const ceilingPreset = CEILING_FINISHES.find((c) => c.id === ceilingFinishId) ?? CEILING_FINISHES[0];
  const rawLight = obj.lighting && typeof obj.lighting === "object" ? obj.lighting : {};
  const lightingPreset = typeof rawLight.preset === "string" && VALID_LIGHTING_IDS3.has(rawLight.preset) ? rawLight.preset : fallbackPrefs.lightingPreference ?? "golden_hour";
  const rawPalette = Array.isArray(obj.colorPalette) ? obj.colorPalette : [];
  const colorPalette = rawPalette.slice(0, 6).map((entry, idx) => {
    const c = entry && typeof entry === "object" ? entry : {};
    return {
      role: typeof c.role === "string" && c.role.trim() ? c.role.trim().slice(0, 28) : idx === 0 ? "Primary" : "Accent",
      name: typeof c.name === "string" && c.name.trim() ? c.name.trim().slice(0, 32) : "Tone",
      hex: isValidHexColor(c.hex) ? c.hex.toUpperCase() : wallColor
    };
  });
  if (colorPalette.length === 0) {
    colorPalette.push(
      { role: "Walls", name: wallPreset.name, hex: wallColor },
      {
        role: "Floor",
        name: FLOOR_MATERIALS.find((f) => f.id === floorMaterialId)?.name ?? "Oak",
        hex: FLOOR_MATERIALS.find((f) => f.id === floorMaterialId)?.swatchHex ?? "#B89B75"
      },
      { role: "Ceiling", name: ceilingPreset.name, hex: ceilingPreset.color }
    );
  }
  const rawFurniture = Array.isArray(obj.furniture) ? obj.furniture : [];
  const furniture = [];
  rawFurniture.slice(0, 16).forEach((entry, idx) => {
    const f = entry && typeof entry === "object" ? entry : {};
    const asset = typeof f.assetId === "string" ? getAssetById(f.assetId.trim()) : void 0;
    if (!asset || !asset.modelId) return;
    const qty = clamp(Math.round(Number(f.quantity) || 1), 1, 6);
    furniture.push({
      id: `pf_${idx + 1}_${asset.id}`,
      assetId: asset.id,
      name: asset.name,
      category: asset.category,
      placementNote: typeof f.placementNote === "string" && f.placementNote.trim() ? f.placementNote.trim().slice(0, 140) : "Balanced against architectural focal wall with clear walkway",
      finishNote: typeof f.finishNote === "string" && f.finishNote.trim() ? f.finishNote.trim().slice(0, 80) : void 0,
      colorHex: isValidHexColor(f.colorHex) ? f.colorHex.toUpperCase() : asset.variants[0]?.color,
      estimatedPriceUsd: asset.priceUsd,
      estimatedPriceInr: usdToInr(asset.priceUsd),
      quantity: qty
    });
  });
  if (furniture.length === 0) return null;
  const targetBudgetInr = fallbackPrefs.budgetInr ?? (fallbackPrefs.budgetUsd ? usdToInr(fallbackPrefs.budgetUsd) : void 0);
  const {
    estimatedTotalUsd,
    estimatedTotalInr,
    remainingBudgetInr,
    budgetStatus,
    pricingAvailable
  } = computeCopilotPlanBudget(furniture, targetBudgetInr);
  const defaultOpenings = [
    {
      id: "op_window_1",
      type: "window",
      wall: "west",
      offset: 0,
      width: Number(Math.min(2, length * 0.4).toFixed(2)),
      height: Number(Math.min(1.85, height - 0.85).toFixed(2)),
      sillHeight: 0.65,
      confidence: "estimated",
      notes: "Natural daylight window"
    },
    {
      id: "op_door_1",
      type: "door",
      wall: "east",
      offset: Number((length * 0.2).toFixed(2)),
      width: 0.95,
      height: Number(Math.min(2.1, height - 0.4).toFixed(2)),
      sillHeight: 0,
      confidence: "estimated",
      notes: "Main entry door"
    }
  ];
  const roomLabel = `${roomType[0].toUpperCase()}${roomType.slice(1)}`;
  return {
    id: `plan_${Date.now()}`,
    title: typeof obj.title === "string" && obj.title.trim() ? obj.title.trim().slice(0, 64) : `${fallbackPrefs.style ?? "Modern"} ${roomLabel}`,
    roomType,
    dimensions: {
      width: Number(width.toFixed(2)),
      length: Number(length.toFixed(2)),
      height: Number(height.toFixed(2))
    },
    style: typeof obj.style === "string" && obj.style.trim() ? obj.style.trim().slice(0, 48) : fallbackPrefs.style ?? "Modern Luxury",
    summary: typeof obj.summary === "string" && obj.summary.trim() ? obj.summary.trim().slice(0, 320) : "Tailored interior layout with coordinated finishes, lighting, and real GRUHABUDDY 3D catalog furnishings.",
    colorPalette,
    materials: {
      wallColor,
      wallFinishId,
      wallSurfaceType,
      floorMaterialId,
      floorNote: typeof rawMat.floorNote === "string" ? rawMat.floorNote.slice(0, 100) : void 0,
      ceilingFinishId,
      ceilingColor: isValidHexColor(rawMat.ceilingColor) ? rawMat.ceilingColor.toUpperCase() : ceilingPreset.color
    },
    lighting: {
      preset: lightingPreset,
      warmthNote: typeof rawLight.warmthNote === "string" && rawLight.warmthNote.trim() ? rawLight.warmthNote.trim().slice(0, 140) : LIGHTING_PRESETS.find((l) => l.id === lightingPreset)?.description ?? "Balanced layered lighting",
      fixturesNote: typeof rawLight.fixturesNote === "string" && rawLight.fixturesNote.trim() ? rawLight.fixturesNote.trim().slice(0, 140) : void 0
    },
    openings: defaultOpenings,
    furniture,
    decorNotes: Array.isArray(obj.decorNotes) ? obj.decorNotes.filter((n) => typeof n === "string" && n.trim().length > 0).slice(0, 6) : [],
    targetBudgetUsd: fallbackPrefs.budgetUsd ?? (targetBudgetInr ? inrToUsd(targetBudgetInr) : void 0),
    targetBudgetInr,
    estimatedTotalUsd,
    estimatedTotalInr,
    remainingBudgetInr,
    budgetStatus,
    pricingAvailable,
    approved: false,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// server/copilot.ts
var VALID_WALLS = WALL_PALETTE.map((w) => `${w.id}=${w.color} (${w.name})`).join(", ");
var VALID_FLOORS = FLOOR_MATERIALS.map((f) => `${f.id} (${f.name})`).join(", ");
var VALID_CEILINGS = CEILING_FINISHES.map((c) => `${c.id} (${c.name})`).join(", ");
var VALID_LIGHTS = LIGHTING_PRESETS.map((l) => `${l.id} (${l.name})`).join(", ");
var COMPACT_CATALOG = buildCompactCatalogForPrompt();
var COPILOT_CHAT_TIMEOUT_MS = 45e3;
var COPILOT_PLAN_TIMEOUT_MS = 5e4;
var COPILOT_CHAT_INSTRUCTION = `You are the **AI Interior Design Copilot** inside GRUHABUDDY \u2014 a warm, concise, senior architectural interior designer.
Respond ONLY with JSON matching the schema.

Your conversational behavior:
- Guide the user naturally like a real interior designer: understand room type, approximate dimensions (width x length x height in meters), style, budget in **Indian Rupees (\u20B9 / INR)** with Indian number formatting (e.g. \u20B950,000, \u20B91,50,000, \u20B95,00,000), preferred colours/materials, furniture needs, and lighting mood.
- Always refer to prices as **Estimated Prices** (never verified market prices).
- If the user mentions a budget, record it in \`extractedPreferences.budgetInr\` (numeric INR, e.g. 150000 for \u20B91.5 lakh).
- Ask **ONE** clear, relevant follow-up question at a time in "reply" until you have enough details (at least roomType + style, plus ideally dimensions or budget or colour/lighting cues).
- Maintain context from conversation history, preferences, and accepted/rejected/modified suggestions. Handle corrections naturally without restarting.
- When helpful (especially after learning roomType and style), provide 2 to 3 concrete "suggestions" cards spanning themes, wall colours/textures, flooring, ceiling, furniture, lighting, or decor. Give a brief practical "rationale" explaining why each fits. Never repeat rejected suggestions.
- Whenever enough info is gathered (or user explicitly asks to plan now), set "planReady": true and include a complete grounded "designPlan" using ONLY real catalog asset IDs below.
- Never invent assetId strings. Never claim a 3D scene has already been generated or modified \u2014 approval is required before 3D generation.
- Keep "reply" friendly, crisp, and practical (2 to 4 sentences max). Provide 2 to 4 short "quickReplies" chips directly answering your follow-up question.

Valid walls (wallFinishId): ${VALID_WALLS}
Valid wall surfaces (wallSurfaceType): plaster, wallpaper, marble, stone, wood, tiles, concrete
Valid floors (floorMaterialId): ${VALID_FLOORS}
Valid ceilings (ceilingFinishId): ${VALID_CEILINGS}
Valid lighting presets (lightingPreset / preset): ${VALID_LIGHTS}
Valid 3D catalog assets (assetId|category|WxDxH|est.INR):
${COMPACT_CATALOG}`;
var COPILOT_PLAN_INSTRUCTION = `You are the senior architectural interior planner inside GRUHABUDDY.
Generate ONLY JSON matching the schema for a complete, cohesive, buildable **designPlan** grounded in real GRUHABUDDY catalog assets.
Rules:
- Default currency is **Indian Rupees (\u20B9 / INR)**. Respect the user's target budget in INR (\`budgetInr\`) when choosing pieces \u2014 prefer affordable catalog items if the budget is tight.
- Honor every provided user preference and accepted suggestion; avoid rejected suggestions.
- Pick 6 to 12 complementary REAL assetId items from the catalog below appropriate for the roomType and target budget. Never invent assetId strings.
- Provide practical placementNote guidance for every furniture item (respect walkways and focal walls).
- Include coordinated colorPalette (4-5 swatches with role, name, hex), materials, lighting plan, and brief decorNotes.
- Keep summary concise (2 sentences) and mention that prices are estimated in INR (\u20B9).

Valid walls (wallFinishId): ${VALID_WALLS}
Valid wall surfaces (wallSurfaceType): plaster, wallpaper, marble, stone, wood, tiles, concrete
Valid floors (floorMaterialId): ${VALID_FLOORS}
Valid ceilings (ceilingFinishId): ${VALID_CEILINGS}
Valid lighting presets: ${VALID_LIGHTS}
Valid 3D catalog assets (assetId|category|WxDxH|est.INR):
${COMPACT_CATALOG}`;
var DESIGN_PLAN_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    roomType: {
      type: "string",
      enum: ["living", "bedroom", "kitchen", "dining", "bathroom", "office", "study", "studio"]
    },
    dimensions: {
      type: "object",
      properties: {
        width: { type: "number" },
        length: { type: "number" },
        height: { type: "number" }
      },
      required: ["width", "length", "height"]
    },
    style: { type: "string" },
    summary: { type: "string" },
    colorPalette: {
      type: "array",
      items: {
        type: "object",
        properties: {
          role: { type: "string" },
          name: { type: "string" },
          hex: { type: "string" }
        },
        required: ["role", "name", "hex"]
      }
    },
    materials: {
      type: "object",
      properties: {
        wallColor: { type: "string" },
        wallFinishId: { type: "string" },
        wallSurfaceType: {
          type: "string",
          enum: ["plaster", "wallpaper", "marble", "stone", "wood", "tiles", "concrete"]
        },
        floorMaterialId: { type: "string" },
        floorNote: { type: "string" },
        ceilingFinishId: { type: "string" },
        ceilingColor: { type: "string" }
      },
      required: ["wallColor", "wallFinishId", "wallSurfaceType", "floorMaterialId", "ceilingFinishId"]
    },
    lighting: {
      type: "object",
      properties: {
        preset: { type: "string" },
        warmthNote: { type: "string" },
        fixturesNote: { type: "string" }
      },
      required: ["preset", "warmthNote"]
    },
    furniture: {
      type: "array",
      items: {
        type: "object",
        properties: {
          assetId: { type: "string" },
          placementNote: { type: "string" },
          finishNote: { type: "string" },
          colorHex: { type: "string" },
          quantity: { type: "integer" }
        },
        required: ["assetId", "placementNote"]
      }
    },
    decorNotes: { type: "array", items: { type: "string" } }
  },
  required: ["title", "roomType", "dimensions", "style", "summary", "colorPalette", "materials", "lighting", "furniture"]
};
var COPILOT_CHAT_SCHEMA = {
  type: "object",
  properties: {
    reply: { type: "string" },
    stage: {
      type: "string",
      enum: ["discovery", "refining", "plan_ready", "editing"]
    },
    quickReplies: { type: "array", items: { type: "string" } },
    extractedPreferences: {
      type: "object",
      properties: {
        roomType: {
          type: "string",
          enum: ["living", "bedroom", "kitchen", "dining", "bathroom", "office", "study", "studio"]
        },
        width: { type: "number" },
        length: { type: "number" },
        height: { type: "number" },
        style: { type: "string" },
        budgetInr: { type: "number" },
        budgetUsd: { type: "number" },
        preferredColors: { type: "array", items: { type: "string" } },
        colorDescription: { type: "string" },
        furniturePreferences: { type: "array", items: { type: "string" } },
        lightingPreference: { type: "string" },
        lightingNotes: { type: "string" },
        materialPreferences: { type: "array", items: { type: "string" } },
        notes: { type: "string" }
      }
    },
    suggestions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          category: {
            type: "string",
            enum: ["style", "wall", "flooring", "ceiling", "furniture", "lighting", "decor", "material"]
          },
          title: { type: "string" },
          value: { type: "string" },
          rationale: { type: "string" },
          colorHex: { type: "string" },
          assetId: { type: "string" },
          floorMaterialId: { type: "string" },
          wallFinishId: { type: "string" },
          wallSurfaceType: { type: "string" },
          ceilingFinishId: { type: "string" },
          lightingPreset: { type: "string" }
        },
        required: ["category", "title", "value", "rationale"]
      }
    },
    planReady: { type: "boolean" },
    designPlan: DESIGN_PLAN_SCHEMA
  },
  required: ["reply", "stage", "quickReplies", "planReady"]
};
function sanitizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-12).map((entry) => {
    if (!entry || typeof entry !== "object") return null;
    const e = entry;
    if (e.role !== "user" && e.role !== "assistant") return null;
    if (typeof e.content !== "string" || !e.content.trim()) return null;
    return {
      role: e.role,
      content: e.content.trim().slice(0, 600)
    };
  }).filter((v) => Boolean(v));
}
function sanitizeSuggestionSummaries(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 16).map((entry) => {
    if (!entry || typeof entry !== "object") return null;
    const s = entry;
    if (typeof s.title !== "string" || typeof s.value !== "string") return null;
    return {
      category: typeof s.category === "string" ? s.category : "material",
      title: s.title.slice(0, 72),
      value: s.value.slice(0, 96),
      status: s.status === "accepted" || s.status === "rejected" || s.status === "modified" ? s.status : "pending",
      ...typeof s.userNote === "string" && s.userNote.trim() ? { userNote: s.userNote.trim().slice(0, 120) } : {}
    };
  }).filter((v) => Boolean(v));
}
async function callCopilotGeminiJson(systemInstruction, inputText, schema, timeoutMs) {
  const ctx = getGeminiContext();
  if (!ctx) {
    throw Object.assign(new Error(getMissingKeyMessage("AI Interior Design Copilot")), {
      status: 503,
      code: "missing_key"
    });
  }
  const invoke = async (model, maxRetries, perModelTimeoutMs) => runGeminiWithRetry(
    ({ signal }) => ctx.ai.interactions.create(
      {
        model,
        system_instruction: systemInstruction,
        input: inputText,
        store: false,
        generation_config: { thinking_level: "minimal" },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema
        }
      },
      {
        timeout_ms: perModelTimeoutMs,
        retries: { strategy: "none" },
        signal
      }
    ),
    {
      modelName: model,
      maxRetries,
      baseDelayMs: 650,
      timeoutMs: perModelTimeoutMs
    }
  );
  let rawText = "";
  let modelUsed = FAST_SCENE_MODEL;
  try {
    const res = await invoke(FAST_SCENE_MODEL, 0, Math.min(timeoutMs, 18e3));
    rawText = res.value.output_text?.trim() ?? "";
    recordGeminiSuccess(ctx.keyHash, ctx.keySource);
  } catch (err) {
    const classified = classifyGeminiError(err, FAST_SCENE_MODEL);
    if (String(FAST_ANALYSIS_MODEL) !== String(FAST_SCENE_MODEL) && (classified.code === "rate_limited" || classified.code === "model_not_found" || classified.code === "timeout" || classified.code === "upstream_error")) {
      modelUsed = FAST_ANALYSIS_MODEL;
      const res = await invoke(FAST_ANALYSIS_MODEL, 1, Math.min(timeoutMs, 28e3));
      rawText = res.value.output_text?.trim() ?? "";
      recordGeminiSuccess(ctx.keyHash, ctx.keySource);
    } else {
      throw err;
    }
  }
  if (!rawText) {
    throw Object.assign(new Error("Copilot returned an empty response. Please try again."), {
      status: 502,
      code: "invalid_response"
    });
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw Object.assign(new Error("Copilot returned incomplete JSON. Please retry."), {
      status: 502,
      code: "invalid_response"
    });
  }
  return { parsed, modelUsed };
}
async function runCopilotChatTurn(body) {
  const message = typeof body.message === "string" ? body.message.trim().slice(0, 1e3) : "";
  if (!message) {
    throw Object.assign(new Error("Please enter a message for the AI Interior Design Copilot."), {
      status: 400,
      code: "bad_request"
    });
  }
  const history = sanitizeHistory(body.history);
  const currentPrefs = mergeCopilotPreferences(
    { preferredColors: [], furniturePreferences: [], materialPreferences: [] },
    body.preferences
  );
  const suggestionSummaries = sanitizeSuggestionSummaries(body.suggestions);
  const compactPlan = body.currentPlan && typeof body.currentPlan === "object" ? {
    title: body.currentPlan.title,
    roomType: body.currentPlan.roomType,
    dimensions: body.currentPlan.dimensions,
    style: body.currentPlan.style,
    approved: Boolean(body.currentPlan.approved)
  } : null;
  const inputPayload = [
    `KnownPreferences: ${JSON.stringify(currentPrefs)}`,
    suggestionSummaries.length > 0 ? `SuggestionsStatus: ${JSON.stringify(suggestionSummaries)}` : "",
    compactPlan ? `ExistingPlan: ${JSON.stringify(compactPlan)}` : "",
    history.length > 0 ? `RecentConversation:
${history.map((h) => `${h.role === "user" ? "User" : "Copilot"}: ${h.content}`).join("\n")}` : "",
    `LatestUserMessage: ${message}`
  ].filter(Boolean).join("\n\n");
  const { parsed, modelUsed } = await callCopilotGeminiJson(
    COPILOT_CHAT_INSTRUCTION,
    inputPayload,
    COPILOT_CHAT_SCHEMA,
    COPILOT_CHAT_TIMEOUT_MS
  );
  const obj = parsed && typeof parsed === "object" ? parsed : {};
  const updatedPrefs = mergeCopilotPreferences(currentPrefs, obj.extractedPreferences);
  const suggestions = sanitizeCopilotSuggestions(obj.suggestions);
  const designPlan = obj.designPlan ? sanitizeCopilotDesignPlan(obj.designPlan, updatedPrefs) : null;
  const rawStage = obj.stage;
  const stage = designPlan || rawStage === "plan_ready" ? "plan_ready" : rawStage === "editing" ? "editing" : rawStage === "refining" ? "refining" : "discovery";
  const quickReplies = Array.isArray(obj.quickReplies) ? obj.quickReplies.filter((q) => typeof q === "string" && q.trim().length > 0).map((q) => q.trim().slice(0, 64)).slice(0, 4) : [];
  return {
    reply: typeof obj.reply === "string" && obj.reply.trim() ? obj.reply.trim().slice(0, 900) : "Got it. Could you share any colour, material, or lighting preferences next?",
    stage,
    quickReplies,
    preferences: updatedPrefs,
    suggestions,
    planReady: Boolean(obj.planReady && designPlan),
    designPlan,
    modelUsed
  };
}
async function runCopilotGeneratePlan(body) {
  const preferences = mergeCopilotPreferences(
    { preferredColors: [], furniturePreferences: [], materialPreferences: [] },
    body.preferences
  );
  const suggestionSummaries = sanitizeSuggestionSummaries(body.suggestions);
  const history = sanitizeHistory(body.history);
  const refinementNote = typeof body.refinementNote === "string" ? body.refinementNote.trim().slice(0, 400) : "";
  const inputPayload = [
    `Preferences: ${JSON.stringify(preferences)}`,
    suggestionSummaries.length > 0 ? `SuggestionsFeedback: ${JSON.stringify(suggestionSummaries)}` : "",
    refinementNote ? `RefinementRequest: ${refinementNote}` : "",
    history.length > 0 ? `ConversationContext:
${history.slice(-8).map((h) => `${h.role}: ${h.content}`).join("\n")}` : ""
  ].filter(Boolean).join("\n\n");
  const { parsed, modelUsed } = await callCopilotGeminiJson(
    COPILOT_PLAN_INSTRUCTION,
    inputPayload,
    DESIGN_PLAN_SCHEMA,
    COPILOT_PLAN_TIMEOUT_MS
  );
  const plan = sanitizeCopilotDesignPlan(parsed, preferences);
  if (!plan) {
    throw Object.assign(
      new Error("Could not build a grounded design plan from catalog assets. Please retry."),
      { status: 502, code: "invalid_response" }
    );
  }
  const { budgetJson } = computeCopilotPlanBudget(
    plan.furniture,
    plan.targetBudgetInr ?? preferences.budgetInr ?? null
  );
  return { designPlan: plan, budget_summary: budgetJson, modelUsed };
}
function handleCopilotError(err, contextLabel) {
  const anyErr = err;
  if (anyErr?.code === "bad_request" && anyErr.status === 400) {
    return {
      httpStatus: 400,
      code: "bad_request",
      message: anyErr.message ?? "Invalid Copilot request."
    };
  }
  if (anyErr?.code === "missing_key") {
    return {
      httpStatus: 503,
      code: "missing_key",
      message: getMissingKeyMessage("AI Interior Design Copilot")
    };
  }
  const classified = classifyGeminiError(err, FAST_SCENE_MODEL);
  const ctx = getGeminiContext();
  if (ctx) recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
  console.error(
    `[copilot] ${contextLabel} failed code=${classified.code} status=${classified.upstreamStatus ?? classified.httpStatus} detail=${scrubSecrets(anyErr?.message ?? classified.code).slice(0, 180)}`
  );
  return {
    httpStatus: classified.httpStatus,
    code: classified.code,
    upstreamStatus: classified.upstreamStatus,
    message: classified.message
  };
}

// server/photoJobs.ts
import { createHash as createHash2, randomBytes, randomUUID, timingSafeEqual } from "crypto";
var VALID_FLOOR_IDS4 = FLOOR_MATERIALS.map((f) => f.id).join(", ");
var VALID_WALL_IDS3 = WALL_PALETTE.map((w) => `${w.id}=${w.color}`).join(", ");
var VALID_LIGHT_IDS = LIGHTING_PRESETS.map((l) => l.id).join(", ");
var COMPACT_ANALYSIS_CATALOG = buildCompactAnalysisCatalog();
var COMPACT_SCENE_CATALOG = buildCompactCatalogForPrompt();
var FAST_PHOTO_ANALYSIS_INSTRUCTION = `Architectural room vision analyst. Return ONLY concise JSON matching the schema.
Rules:
- Never claim exact mm measurements from photos. If user dimensions are given, honor them; else mark confidence="low" (or "medium" only with clear cues) and dimensionConfirmationNeeded=true.
- Walls: north=-Z (far straight), south=+Z (behind camera), west=-X (left), east=+X (right).
- Keep summary <= 18 words, notes <= 10 words, max 2 short warnings.
- Optionally match detected items to assetId from: ${COMPACT_ANALYSIS_CATALOG}
- Floors: ${VALID_FLOOR_IDS4}
- Wall surfaces: plaster, wallpaper, marble, stone, wood, tiles, concrete
- Ceilings: matte_white, warm_plaster, oak_slats, dark_charcoal
- Lighting: ${VALID_LIGHT_IDS}`;
var FAST_PHOTO_ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    roomType: {
      type: "string",
      enum: ["living", "bedroom", "kitchen", "dining", "bathroom", "office", "study", "studio"]
    },
    roomTypeConfidence: { type: "string", enum: ["detected", "estimated"] },
    dimensions: {
      type: "object",
      properties: {
        width: { type: "number" },
        length: { type: "number" },
        height: { type: "number" },
        confidence: { type: "string", enum: ["low", "medium", "high"] },
        note: { type: "string" }
      },
      required: ["width", "length", "height", "confidence", "note"]
    },
    walls: {
      type: "object",
      properties: {
        primaryColor: { type: "string" },
        surfaceType: {
          type: "string",
          enum: ["plaster", "wallpaper", "marble", "stone", "wood", "tiles", "concrete"]
        }
      },
      required: ["primaryColor", "surfaceType"]
    },
    floor: {
      type: "object",
      properties: {
        material: { type: "string" },
        colorTint: { type: "string" }
      },
      required: ["material"]
    },
    ceiling: {
      type: "object",
      properties: {
        finish: { type: "string" },
        color: { type: "string" }
      },
      required: ["finish", "color"]
    },
    lighting: {
      type: "object",
      properties: {
        preset: { type: "string" },
        sources: { type: "array", items: { type: "string" } }
      },
      required: ["preset", "sources"]
    },
    openings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["window", "door"] },
          wall: { type: "string", enum: ["north", "south", "east", "west"] },
          offset: { type: "number" },
          width: { type: "number" },
          height: { type: "number" },
          sillHeight: { type: "number" },
          confidence: { type: "string", enum: ["detected", "estimated"] }
        },
        required: ["type", "wall", "width", "height", "confidence"]
      }
    },
    detectedItems: {
      type: "array",
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          category: { type: "string" },
          approximateColor: { type: "string" },
          approximateMaterial: { type: "string" },
          matchedAssetId: { type: "string" },
          confidence: { type: "string", enum: ["detected", "estimated"] }
        },
        required: ["label", "category", "confidence"]
      }
    },
    architecturalFeatures: { type: "array", items: { type: "string" } },
    cornersVisible: { type: "integer" },
    summary: { type: "string" },
    uncertaintyWarnings: { type: "array", items: { type: "string" } },
    dimensionConfirmationNeeded: { type: "boolean" }
  },
  required: ["roomType", "dimensions", "walls", "floor", "ceiling", "lighting", "openings", "detectedItems", "summary"]
};
var FAST_PHOTO_GENERATE_INSTRUCTION = `3D spatial layout engine. Output ONLY compact JSON matching the schema.
Rules:
- Room center (0,0,0). X: [-width/2,+width/2] (west\u2192east), Z: [-length/2,+length/2] (north\u2192south), Y=0 floor.
- Leave >=1.0m clear in front of doors; do not block tall windows.
- Place 6 to 14 complementary REAL assetId items from the catalog below. Never invent assetId strings.
- Keep rationale <= 22 words.
- Floors: ${VALID_FLOOR_IDS4}
- Walls: ${VALID_WALL_IDS3}
- Lighting: ${VALID_LIGHT_IDS}
- Ceilings: matte_white, warm_plaster, oak_slats, dark_charcoal
Catalog (id|category|WxDxH|price):
${COMPACT_SCENE_CATALOG}`;
var FAST_PHOTO_GENERATE_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string" },
    roomType: {
      type: "string",
      enum: ["living", "bedroom", "kitchen", "dining", "bathroom", "office", "study", "studio"]
    },
    rationale: { type: "string" },
    budgetNote: { type: "string" },
    surfaces: {
      type: "object",
      properties: {
        wallColor: { type: "string" },
        wallFinish: { type: "string" },
        wallSurfaceType: {
          type: "string",
          enum: ["plaster", "wallpaper", "marble", "stone", "wood", "tiles", "concrete"]
        },
        wallRoughness: { type: "number" },
        floorMaterial: { type: "string" },
        floorColorTint: { type: "string" },
        floorRoughness: { type: "number" },
        ceilingFinish: { type: "string" },
        ceilingColor: { type: "string" }
      },
      required: ["wallColor", "floorMaterial", "ceilingFinish"]
    },
    lighting: {
      type: "object",
      properties: {
        preset: { type: "string" },
        brightness: { type: "number" },
        exposure: { type: "number" },
        warmth: { type: "number" }
      },
      required: ["preset"]
    },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          assetId: { type: "string" },
          variantId: { type: "string" },
          x: { type: "number" },
          y: { type: "number" },
          z: { type: "number" },
          rotationY: { type: "number" },
          scale: { type: "number" },
          color: { type: "string" },
          secondaryColor: { type: "string" },
          materialType: {
            type: "string",
            enum: ["default", "fabric", "linen", "velvet", "suede", "leather", "wood", "brushed_metal", "metal", "glass", "marble", "granite", "stone", "concrete", "ceramic", "tiles", "painted"]
          }
        },
        required: ["assetId", "x", "z"]
      }
    }
  },
  required: ["name", "roomType", "rationale", "surfaces", "lighting", "items"]
};
var STAGE_LABELS = {
  preparing_images: "Preparing image",
  analyzing_vision: "Analysing with Gemini",
  validating_geometry: "Constructing 3D scene",
  constructing_scene: "Constructing 3D scene",
  refining_geometry: "Refining geometry",
  applying_materials_lighting: "Applying materials and lighting",
  finalising_model: "Finalising 3D model"
};
var MAX_JOBS = 60;
var JOB_TTL_MS = 20 * 6e4;
var MAX_JOB_RUNTIME_MS = 18e4;
var CACHE_TTL_ANALYSIS_MS = 20 * 6e4;
var CACHE_TTL_SCENE_MS = 15 * 6e4;
var MAX_CACHE_ENTRIES = 40;
var ANALYSIS_GEMINI_TIMEOUT_MS = 6e4;
var SCENE_GEMINI_TIMEOUT_MS = 65e3;
var jobs = /* @__PURE__ */ new Map();
var analysisCache = /* @__PURE__ */ new Map();
var sceneCache = /* @__PURE__ */ new Map();
function sha256(value) {
  return createHash2("sha256").update(value).digest("hex");
}
function setBoundedCache(map, key, value, modelUsed) {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey) map.delete(oldestKey);
  }
  map.set(key, { value, createdAtMs: Date.now(), modelUsed });
}
function getFreshCache(map, key, ttlMs) {
  const hit = map.get(key);
  if (!hit) return null;
  if (Date.now() - hit.createdAtMs > ttlMs) {
    map.delete(key);
    return null;
  }
  return hit;
}
function sweepExpired() {
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    const age = now - job.updatedAtMs;
    if (job.status === "running" && now - job.createdAtMs > MAX_JOB_RUNTIME_MS) {
      job.controller?.abort();
      job.status = "failed";
      job.error = {
        code: "timeout",
        message: "Generation exceeded the server time limit. Completed stages were preserved\u2014try retrying.",
        retryable: true
      };
      job.updatedAtMs = now;
      job.controller = void 0;
    } else if (age > JOB_TTL_MS && job.status !== "running") {
      job.analyzeInput = void 0;
      job.generateInput = void 0;
      jobs.delete(id);
    }
  }
  for (const [key, entry] of analysisCache.entries()) {
    if (now - entry.createdAtMs > CACHE_TTL_ANALYSIS_MS) analysisCache.delete(key);
  }
  for (const [key, entry] of sceneCache.entries()) {
    if (now - entry.createdAtMs > CACHE_TTL_SCENE_MS) sceneCache.delete(key);
  }
}
var cleanupInterval = setInterval(sweepExpired, 6e4);
if (typeof cleanupInterval.unref === "function") cleanupInterval.unref();
function evictIfFull() {
  if (jobs.size < MAX_JOBS) return;
  const sorted = Array.from(jobs.values()).sort((a, b) => a.updatedAtMs - b.updatedAtMs);
  for (const job of sorted) {
    if (job.status !== "running" && job.status !== "queued") {
      job.analyzeInput = void 0;
      job.generateInput = void 0;
      jobs.delete(job.jobId);
      if (jobs.size < MAX_JOBS) break;
    }
  }
}
function timingSafeMatch(expected, provided) {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
function addCompletedStage(job, stage) {
  if (!job.completedStages.includes(stage)) {
    job.completedStages.push(stage);
  }
}
function toSnapshot(job) {
  const isActive = job.status === "queued" || job.status === "running";
  const nonRetryableCode = job.error?.code === "missing_key" || job.error?.code === "invalid_key" || job.error?.code === "permission_denied" || job.error?.code === "quota_exhausted";
  return {
    jobId: job.jobId,
    kind: job.kind,
    status: job.status,
    stage: job.stage,
    stageLabel: STAGE_LABELS[job.stage],
    completedStages: [...job.completedStages],
    createdAt: new Date(job.createdAtMs).toISOString(),
    updatedAt: new Date(job.updatedAtMs).toISOString(),
    ...job.analysis ? { analysis: job.analysis } : {},
    ...job.partialResult ? { partialResult: job.partialResult } : {},
    ...job.result ? { result: job.result } : {},
    timings: { ...job.timings },
    ...job.error ? { error: { ...job.error } } : {},
    retryCount: job.retryCount,
    canRetry: (job.status === "failed" || job.status === "canceled") && !nonRetryableCode && Boolean(job.analyzeInput || job.generateInput),
    canCancel: isActive
  };
}
function buildAnalysisFingerprint(input) {
  const h = createHash2("sha256");
  for (const img of input.images) {
    h.update(img.mime_type);
    h.update(":");
    h.update(img.data);
    h.update("|");
  }
  h.update(JSON.stringify(input.optionalDimensions ?? {}));
  h.update("|");
  h.update((input.notes ?? "").trim());
  return h.digest("hex");
}
function buildSceneFingerprint(input) {
  return sha256(JSON.stringify({ a: input.analysis, r: input.requirements }));
}
function findDuplicateActiveJob(kind, fingerprint, requestKeyHash) {
  const now = Date.now();
  for (const job of jobs.values()) {
    if (job.kind !== kind) continue;
    if (requestKeyHash && job.requestKeyHash === requestKeyHash && now - job.createdAtMs < 12e4) {
      return job;
    }
    if (job.fingerprint === fingerprint && (job.status === "queued" || job.status === "running") && now - job.createdAtMs < 12e4) {
      return job;
    }
  }
  return null;
}
async function streamGeminiJsonText(ctx, params, options) {
  const startedAt = Date.now();
  const stream = await ctx.ai.interactions.create(
    {
      model: params.model,
      system_instruction: params.system_instruction,
      input: params.input,
      store: false,
      stream: true,
      generation_config: { thinking_level: "minimal" },
      response_format: params.response_format
    },
    {
      timeout_ms: options.timeoutMs,
      retries: { strategy: "none" },
      signal: options.signal
    }
  );
  let rawText = "";
  let ttftMs;
  let streamChunks = 0;
  let lastReportMs = 0;
  for await (const event of stream) {
    if (options.signal.aborted) {
      throw Object.assign(new Error("Aborted"), { name: "AbortError" });
    }
    if (event.event_type === "error") {
      const msg = event.error?.message || "Gemini stream returned an error event.";
      const code = event.error?.code;
      const numericCode = typeof code === "number" ? code : 502;
      throw Object.assign(new Error(scrubSecrets(msg)), {
        status: numericCode,
        code: typeof code === "string" ? code : numericCode
      });
    }
    if (event.event_type === "step.delta" && event.delta?.type === "text" && event.delta.text) {
      if (ttftMs === void 0) {
        ttftMs = Math.max(1, Date.now() - startedAt);
      }
      rawText += event.delta.text;
      streamChunks += 1;
      const now = Date.now();
      if (options.onProgress && (streamChunks === 1 || now - lastReportMs >= 120)) {
        lastReportMs = now;
        options.onProgress({
          ttftMs,
          outputChars: rawText.length,
          streamChunks
        });
      }
    }
  }
  const metrics = {
    ttftMs,
    outputChars: rawText.length,
    streamChunks
  };
  options.onProgress?.(metrics);
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw Object.assign(new Error("Gemini returned an empty streamed response."), {
      status: 502,
      code: "invalid_response"
    });
  }
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw Object.assign(new Error("Gemini stream ended with incomplete or invalid JSON."), {
      status: 502,
      code: "invalid_response"
    });
  }
  return { rawText: trimmed, parsed, metrics };
}
async function executeFastPhotoAnalysis(input, options = {}) {
  const fingerprint = buildAnalysisFingerprint(input);
  if (!options.skipCache) {
    const cached = getFreshCache(analysisCache, fingerprint, CACHE_TTL_ANALYSIS_MS);
    if (cached) {
      return {
        analysis: cached.value,
        geminiMs: 0,
        cacheHit: true,
        modelUsed: cached.modelUsed,
        attemptCount: 0
      };
    }
  }
  const ctx = getGeminiContext();
  if (!ctx) {
    throw Object.assign(new Error(getMissingKeyMessage("Photo-to-3D vision analysis")), {
      status: 503,
      code: "missing_key"
    });
  }
  const contentBlocks = [
    ...input.images.map((img) => ({
      type: "image",
      mime_type: img.mime_type,
      data: img.data
    })),
    {
      type: "text",
      text: `Analyze ${input.images.length} room photo(s). UserDims(m): ${JSON.stringify(input.optionalDimensions ?? {})}. Notes: ${(input.notes ?? "").slice(0, 350) || "none"}.`
    }
  ];
  const t0 = Date.now();
  let modelUsed = FAST_ANALYSIS_MODEL;
  let totalAttempts = 0;
  const invokeModel = async (model) => runGeminiWithRetry(
    ({ signal }) => streamGeminiJsonText(
      ctx,
      {
        model,
        system_instruction: FAST_PHOTO_ANALYSIS_INSTRUCTION,
        input: contentBlocks,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: FAST_PHOTO_ANALYSIS_SCHEMA
        }
      },
      {
        timeoutMs: ANALYSIS_GEMINI_TIMEOUT_MS,
        signal,
        onProgress: options.onProgress
      }
    ),
    {
      modelName: model,
      maxRetries: 2,
      baseDelayMs: 700,
      timeoutMs: ANALYSIS_GEMINI_TIMEOUT_MS,
      signal: options.signal,
      onAttempt: (attempt) => options.onAttempt?.(totalAttempts + attempt)
    }
  );
  let streamOut;
  try {
    const res = await invokeModel(FAST_ANALYSIS_MODEL);
    streamOut = res.value;
    totalAttempts += res.attempts;
    recordGeminiSuccess(ctx.keyHash, ctx.keySource);
  } catch (err) {
    const classified = classifyGeminiError(err, FAST_ANALYSIS_MODEL);
    if (classified.code === "model_not_found" && !options.signal?.aborted) {
      modelUsed = FAST_SCENE_MODEL;
      const res = await invokeModel(FAST_SCENE_MODEL);
      streamOut = res.value;
      totalAttempts += res.attempts;
      recordGeminiSuccess(ctx.keyHash, ctx.keySource);
    } else {
      throw err;
    }
  }
  const analysis = sanitizePhotoAnalysis(streamOut.parsed, input.optionalDimensions);
  const geminiMs = Date.now() - t0;
  setBoundedCache(analysisCache, fingerprint, analysis, modelUsed);
  return {
    analysis,
    geminiMs,
    cacheHit: false,
    modelUsed,
    ttftMs: streamOut.metrics.ttftMs,
    outputChars: streamOut.metrics.outputChars,
    streamChunks: streamOut.metrics.streamChunks,
    attemptCount: totalAttempts
  };
}
async function executeFastPhotoSceneGen(input, options = {}) {
  const fingerprint = buildSceneFingerprint(input);
  if (!options.skipCache) {
    const cached = getFreshCache(sceneCache, fingerprint, CACHE_TTL_SCENE_MS);
    if (cached) {
      return {
        result: cached.value,
        geminiMs: 0,
        assemblyMs: 1,
        cacheHit: true,
        modelUsed: cached.modelUsed,
        attemptCount: 0
      };
    }
  }
  const ctx = getGeminiContext();
  if (!ctx) {
    throw Object.assign(new Error(getMissingKeyMessage("Photo-to-3D scene generation")), {
      status: 503,
      code: "missing_key"
    });
  }
  const safeAnalysis = sanitizePhotoAnalysis(input.analysis, {
    width: input.analysis.dimensions.width,
    length: input.analysis.dimensions.length,
    height: input.analysis.dimensions.height
  });
  safeAnalysis.openings = input.analysis.openings;
  safeAnalysis.detectedItems = input.analysis.detectedItems;
  const compactAnalysis = {
    roomType: safeAnalysis.roomType,
    dims: {
      w: safeAnalysis.dimensions.width,
      l: safeAnalysis.dimensions.length,
      h: safeAnalysis.dimensions.height
    },
    walls: { c: safeAnalysis.walls.primaryColor, s: safeAnalysis.walls.surfaceType },
    floor: safeAnalysis.floor.material,
    ceiling: safeAnalysis.ceiling.finish,
    lighting: safeAnalysis.lighting.preset,
    openings: safeAnalysis.openings.map((o) => ({
      t: o.type,
      wall: o.wall,
      off: o.offset,
      w: o.width,
      h: o.height,
      sill: o.sillHeight
    })),
    detectedItems: safeAnalysis.detectedItems.map((i) => ({
      label: i.label,
      cat: i.category,
      act: i.action,
      assetId: i.matchedAssetId
    }))
  };
  const compactReq = {
    instructions: input.requirements.instructions.slice(0, 420),
    roomType: input.requirements.roomType,
    style: input.requirements.style,
    colors: input.requirements.preferredColors.slice(0, 120),
    furniture: input.requirements.furniturePreferences.slice(0, 140),
    materials: input.requirements.materialPreferences.slice(0, 120),
    budgetUsd: input.requirements.budgetUsd,
    preserve: input.requirements.preserveItems.slice(0, 140),
    remove: input.requirements.removeItems.slice(0, 140)
  };
  const t0 = Date.now();
  let modelUsed = FAST_SCENE_MODEL;
  let totalAttempts = 0;
  const invokeSceneModel = async (model, maxRetries) => runGeminiWithRetry(
    ({ signal }) => streamGeminiJsonText(
      ctx,
      {
        model,
        system_instruction: FAST_PHOTO_GENERATE_INSTRUCTION,
        input: `RoomAnalysis:${JSON.stringify(compactAnalysis)}
Brief:${JSON.stringify(compactReq)}`,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: FAST_PHOTO_GENERATE_SCHEMA
        }
      },
      {
        timeoutMs: SCENE_GEMINI_TIMEOUT_MS,
        signal,
        onProgress: options.onProgress
      }
    ),
    {
      modelName: model,
      maxRetries,
      baseDelayMs: 750,
      timeoutMs: SCENE_GEMINI_TIMEOUT_MS,
      signal: options.signal,
      onAttempt: (attempt) => options.onAttempt?.(totalAttempts + attempt)
    }
  );
  let streamOut;
  try {
    const res = await invokeSceneModel(FAST_SCENE_MODEL, 0);
    streamOut = res.value;
    totalAttempts += res.attempts;
    recordGeminiSuccess(ctx.keyHash, ctx.keySource);
  } catch (err) {
    const classified = classifyGeminiError(err, FAST_SCENE_MODEL);
    if ((classified.code === "rate_limited" || classified.code === "model_not_found") && !options.signal?.aborted) {
      modelUsed = FAST_ANALYSIS_MODEL;
      const res = await invokeSceneModel(FAST_ANALYSIS_MODEL, 1);
      streamOut = res.value;
      totalAttempts += res.attempts;
      recordGeminiSuccess(ctx.keyHash, ctx.keySource);
    } else {
      throw err;
    }
  }
  const geminiMs = Date.now() - t0;
  const tAsm = Date.now();
  const result = buildEditableSceneFromPhotoSpec(
    streamOut.parsed,
    safeAnalysis,
    `Redesigned ${safeAnalysis.roomType[0].toUpperCase()}${safeAnalysis.roomType.slice(1)} Room`
  );
  const assemblyMs = Math.max(1, Date.now() - tAsm);
  setBoundedCache(sceneCache, fingerprint, result, modelUsed);
  return {
    result,
    geminiMs,
    assemblyMs,
    cacheHit: false,
    modelUsed,
    ttftMs: streamOut.metrics.ttftMs,
    outputChars: streamOut.metrics.outputChars,
    streamChunks: streamOut.metrics.streamChunks,
    attemptCount: totalAttempts
  };
}
function runAnalyzeWorker(job) {
  const input = job.analyzeInput;
  if (!input) {
    job.status = "failed";
    job.error = {
      code: "missing_input",
      message: "Original photo data is no longer retained. Please re-upload and try again.",
      retryable: false
    };
    job.updatedAtMs = Date.now();
    return;
  }
  const controller = new AbortController();
  job.controller = controller;
  job.status = "running";
  job.error = void 0;
  job.stage = "analyzing_vision";
  job.updatedAtMs = Date.now();
  void (async () => {
    try {
      const {
        analysis,
        geminiMs,
        cacheHit,
        modelUsed,
        ttftMs,
        outputChars,
        streamChunks,
        attemptCount
      } = await executeFastPhotoAnalysis(input, {
        signal: controller.signal,
        skipCache: job.retryCount > 0,
        onAttempt: (attempt) => {
          job.timings = { ...job.timings, attemptCount: attempt };
          job.updatedAtMs = Date.now();
        },
        onProgress: (metrics) => {
          job.timings = {
            ...job.timings,
            ttftMs: metrics.ttftMs,
            outputChars: metrics.outputChars,
            streamChunks: metrics.streamChunks
          };
          job.updatedAtMs = Date.now();
        }
      });
      if (controller.signal.aborted) {
        throw Object.assign(new Error("Cancelled"), { name: "AbortError" });
      }
      addCompletedStage(job, "analyzing_vision");
      job.stage = "validating_geometry";
      job.updatedAtMs = Date.now();
      job.analysis = analysis;
      addCompletedStage(job, "validating_geometry");
      job.status = "completed";
      job.timings = {
        ...job.timings,
        geminiMs,
        ttftMs,
        outputChars,
        streamChunks,
        attemptCount,
        cacheHit,
        modelUsed,
        totalMs: Date.now() - job.createdAtMs
      };
      job.analyzeInput = void 0;
      job.controller = void 0;
      job.updatedAtMs = Date.now();
    } catch (err) {
      job.controller = void 0;
      const anyErr = err;
      if (controller.signal.aborted || anyErr?.name === "AbortError") {
        job.status = "canceled";
        job.error = {
          code: "canceled",
          message: "Room analysis was canceled.",
          retryable: true
        };
        job.updatedAtMs = Date.now();
        return;
      }
      if (anyErr?.code === "missing_key") {
        job.status = "failed";
        job.error = {
          code: "missing_key",
          message: getMissingKeyMessage("Photo-to-3D vision analysis"),
          retryable: false
        };
        job.updatedAtMs = Date.now();
        return;
      }
      const classified = classifyGeminiError(err, FAST_ANALYSIS_MODEL);
      const ctx = getGeminiContext();
      if (ctx) recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
      console.error(
        `[photo-jobs] analyze failed code=${classified.code} status=${classified.upstreamStatus ?? classified.httpStatus} model=${FAST_ANALYSIS_MODEL} durationMs=${Date.now() - job.createdAtMs} retryable=${classified.retryable} detail=${scrubSecrets(anyErr?.message ?? classified.code).slice(0, 180)}`
      );
      job.status = "failed";
      job.error = {
        code: classified.code,
        message: classified.message,
        retryable: classified.retryable,
        ...classified.upstreamStatus !== void 0 ? { upstreamStatus: classified.upstreamStatus } : {}
      };
      job.timings.totalMs = Date.now() - job.createdAtMs;
      job.updatedAtMs = Date.now();
    }
  })();
}
function runGenerateWorker(job) {
  const input = job.generateInput;
  if (!input) {
    job.status = "failed";
    job.error = {
      code: "missing_input",
      message: "Room analysis context expired. Please return to Step 2 and try again.",
      retryable: false
    };
    job.updatedAtMs = Date.now();
    return;
  }
  const controller = new AbortController();
  job.controller = controller;
  job.status = "running";
  job.error = void 0;
  job.stage = "refining_geometry";
  job.updatedAtMs = Date.now();
  void (async () => {
    try {
      const {
        result,
        geminiMs,
        assemblyMs,
        cacheHit,
        modelUsed,
        ttftMs,
        outputChars,
        streamChunks,
        attemptCount
      } = await executeFastPhotoSceneGen(input, {
        signal: controller.signal,
        skipCache: job.retryCount > 0,
        onAttempt: (attempt) => {
          job.timings = { ...job.timings, attemptCount: attempt };
          job.updatedAtMs = Date.now();
        },
        onProgress: (metrics) => {
          job.timings = {
            ...job.timings,
            ttftMs: metrics.ttftMs,
            outputChars: metrics.outputChars,
            streamChunks: metrics.streamChunks
          };
          job.updatedAtMs = Date.now();
        }
      });
      if (controller.signal.aborted) {
        throw Object.assign(new Error("Cancelled"), { name: "AbortError" });
      }
      job.partialResult = buildStage4PartialResult(result);
      addCompletedStage(job, "refining_geometry");
      job.stage = "applying_materials_lighting";
      job.timings = {
        ...job.timings,
        geminiMs,
        assemblyMs,
        ttftMs,
        outputChars,
        streamChunks,
        attemptCount,
        cacheHit,
        modelUsed
      };
      job.updatedAtMs = Date.now();
      job.partialResult = result;
      addCompletedStage(job, "applying_materials_lighting");
      job.stage = "finalising_model";
      job.result = result;
      addCompletedStage(job, "finalising_model");
      job.status = "completed";
      job.timings = {
        ...job.timings,
        totalMs: Date.now() - job.createdAtMs
      };
      job.controller = void 0;
      job.updatedAtMs = Date.now();
    } catch (err) {
      job.controller = void 0;
      const anyErr = err;
      if (controller.signal.aborted || anyErr?.name === "AbortError") {
        job.status = "canceled";
        job.error = {
          code: "canceled",
          message: "Generation stopped. Your completed room shell and stages were preserved.",
          retryable: true
        };
        job.updatedAtMs = Date.now();
        return;
      }
      if (anyErr?.code === "missing_key") {
        job.status = "failed";
        job.error = {
          code: "missing_key",
          message: getMissingKeyMessage("Photo-to-3D scene generation"),
          retryable: false
        };
        job.updatedAtMs = Date.now();
        return;
      }
      const classified = classifyGeminiError(err, FAST_SCENE_MODEL);
      const ctx = getGeminiContext();
      if (ctx) recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
      console.error(
        `[photo-jobs] generate failed code=${classified.code} status=${classified.upstreamStatus ?? classified.httpStatus} model=${FAST_SCENE_MODEL} durationMs=${Date.now() - job.createdAtMs} retryable=${classified.retryable} detail=${scrubSecrets(anyErr?.message ?? classified.code).slice(0, 180)}`
      );
      job.status = "failed";
      job.error = {
        code: classified.code,
        message: `${classified.message} Your room shell and openings remain intact and editable.`,
        retryable: classified.retryable,
        ...classified.upstreamStatus !== void 0 ? { upstreamStatus: classified.upstreamStatus } : {}
      };
      job.timings.totalMs = Date.now() - job.createdAtMs;
      job.updatedAtMs = Date.now();
    }
  })();
}
function createAnalyzeJob(input, clientRequestKey) {
  evictIfFull();
  const payloadBytes = input.images.reduce((sum, img) => sum + img.data.length, 0);
  const fingerprint = buildAnalysisFingerprint(input);
  const requestKeyHash = typeof clientRequestKey === "string" && clientRequestKey.trim() ? sha256(clientRequestKey.trim().slice(0, 128)) : void 0;
  const existing = findDuplicateActiveJob("analyze", fingerprint, requestKeyHash);
  if (existing) {
    return {
      jobId: existing.jobId,
      ownerToken: existing.ownerToken,
      job: toSnapshot(existing),
      deduplicated: true
    };
  }
  const now = Date.now();
  const job = {
    jobId: randomUUID(),
    ownerToken: randomBytes(24).toString("hex"),
    requestKeyHash,
    fingerprint,
    kind: "analyze",
    status: "queued",
    stage: "preparing_images",
    completedStages: ["preparing_images"],
    createdAtMs: now,
    updatedAtMs: now,
    timings: {
      payloadBytes,
      imageCount: input.images.length
    },
    retryCount: 0,
    analyzeInput: input
  };
  jobs.set(job.jobId, job);
  setImmediate(() => runAnalyzeWorker(job));
  return {
    jobId: job.jobId,
    ownerToken: job.ownerToken,
    job: toSnapshot(job),
    deduplicated: false
  };
}
function createGenerateJob(input, clientRequestKey) {
  evictIfFull();
  const fingerprint = buildSceneFingerprint(input);
  const requestKeyHash = typeof clientRequestKey === "string" && clientRequestKey.trim() ? sha256(clientRequestKey.trim().slice(0, 128)) : void 0;
  const existing = findDuplicateActiveJob("generate", fingerprint, requestKeyHash);
  if (existing) {
    return {
      jobId: existing.jobId,
      ownerToken: existing.ownerToken,
      job: toSnapshot(existing),
      deduplicated: true
    };
  }
  const tShell = Date.now();
  const safeAnalysis = sanitizePhotoAnalysis(input.analysis, {
    width: input.analysis.dimensions.width,
    length: input.analysis.dimensions.length,
    height: input.analysis.dimensions.height
  });
  safeAnalysis.openings = input.analysis.openings;
  safeAnalysis.detectedItems = input.analysis.detectedItems;
  const roomTypeOverride = input.requirements.roomType && input.requirements.roomType !== "auto" ? input.requirements.roomType : void 0;
  const labelRoomType = roomTypeOverride ?? safeAnalysis.roomType;
  const shellResult = buildInitialShellResult(
    safeAnalysis,
    `${labelRoomType[0].toUpperCase()}${labelRoomType.slice(1)} Room \u2014 Generating`,
    roomTypeOverride
  );
  const shellMs = Math.max(1, Date.now() - tShell);
  const now = Date.now();
  const job = {
    jobId: randomUUID(),
    ownerToken: randomBytes(24).toString("hex"),
    requestKeyHash,
    fingerprint,
    kind: "generate",
    status: "queued",
    stage: "constructing_scene",
    // Shell with dimensions, floor, walls, ceiling & openings is built immediately
    completedStages: ["constructing_scene"],
    createdAtMs: now,
    updatedAtMs: now,
    partialResult: shellResult,
    timings: {
      shellMs
    },
    retryCount: 0,
    generateInput: { analysis: safeAnalysis, requirements: input.requirements }
  };
  jobs.set(job.jobId, job);
  setImmediate(() => runGenerateWorker(job));
  return {
    jobId: job.jobId,
    ownerToken: job.ownerToken,
    job: toSnapshot(job),
    deduplicated: false
  };
}
function authorizeJob(jobId, ownerToken) {
  const job = jobs.get(jobId);
  if (!job) {
    return { ok: false, status: 404, error: "Generation job not found or expired." };
  }
  if (!ownerToken || !timingSafeMatch(job.ownerToken, ownerToken)) {
    return { ok: false, status: 403, error: "Invalid job ownership token." };
  }
  return { ok: true, job };
}
function getJobSnapshotForOwner(jobId, ownerToken) {
  const auth = authorizeJob(jobId, ownerToken);
  if (!auth.ok) return auth;
  return { ok: true, job: toSnapshot(auth.job) };
}
function cancelJobForOwner(jobId, ownerToken) {
  const auth = authorizeJob(jobId, ownerToken);
  if (!auth.ok) return auth;
  const { job } = auth;
  if (job.status === "queued" || job.status === "running") {
    job.controller?.abort();
    job.status = "canceled";
    job.error = {
      code: "canceled",
      message: job.kind === "generate" ? "Generation canceled. Your completed room shell and openings were preserved." : "Room analysis canceled.",
      retryable: true
    };
    job.updatedAtMs = Date.now();
  }
  return { ok: true, job: toSnapshot(job) };
}
function retryJobForOwner(jobId, ownerToken) {
  const auth = authorizeJob(jobId, ownerToken);
  if (!auth.ok) return auth;
  const { job } = auth;
  if (job.status === "queued" || job.status === "running") {
    return { ok: true, job: toSnapshot(job) };
  }
  if (job.status === "completed") {
    return { ok: true, job: toSnapshot(job) };
  }
  const nonRetryable = job.error?.code === "missing_key" || job.error?.code === "invalid_key" || job.error?.code === "permission_denied" || job.error?.code === "quota_exhausted";
  if (nonRetryable) {
    return {
      ok: false,
      status: 400,
      error: job.error?.message ?? "This error cannot be retried automatically."
    };
  }
  if (job.retryCount >= 3) {
    return {
      ok: false,
      status: 429,
      error: "Maximum retry attempts reached for this job. Please start a fresh generation."
    };
  }
  job.retryCount += 1;
  job.status = "queued";
  job.error = void 0;
  job.updatedAtMs = Date.now();
  if (job.kind === "analyze") {
    setImmediate(() => runAnalyzeWorker(job));
  } else {
    setImmediate(() => runGenerateWorker(job));
  }
  return { ok: true, job: toSnapshot(job) };
}

// src/lib/moodboard.ts
var VALID_KINDS = /* @__PURE__ */ new Set([
  "wall",
  "flooring",
  "furniture",
  "lighting",
  "fabric",
  "material",
  "decor"
]);
var VALID_FLOORS2 = new Set(FLOOR_MATERIALS.map((f) => f.id));
var VALID_WALLS2 = new Set(WALL_PALETTE.map((w) => w.id));
var VALID_LIGHTS2 = new Set(LIGHTING_PRESETS.map((l) => l.id));
var VALID_MATS = /* @__PURE__ */ new Set([
  "default",
  "fabric",
  "linen",
  "velvet",
  "suede",
  "leather",
  "wood",
  "brushed_metal",
  "metal",
  "glass",
  "marble",
  "granite",
  "stone",
  "concrete",
  "ceramic",
  "tiles",
  "painted"
]);
var KIND_LABELS = {
  wall: "Wall Colour",
  flooring: "Flooring",
  furniture: "Furniture",
  lighting: "Lighting",
  fabric: "Fabric & Textile",
  material: "Material",
  decor: "Decorative"
};
function sanitizeMoodboard(raw, params) {
  const data = raw ?? {};
  const rawElements = Array.isArray(data.elements) ? data.elements : [];
  const elements = [];
  for (let i = 0; i < rawElements.length; i++) {
    const entry = rawElements[i];
    const kind = typeof entry?.kind === "string" && VALID_KINDS.has(entry.kind) ? entry.kind : "material";
    const rawAssetId = typeof entry?.assetId === "string" ? entry.assetId : void 0;
    const matchedAsset = rawAssetId ? getAssetById(rawAssetId) : void 0;
    const rawFloor = typeof entry?.floorMaterialId === "string" && VALID_FLOORS2.has(entry.floorMaterialId) ? entry.floorMaterialId : matchedAsset?.floorMaterialId;
    const rawWall = typeof entry?.wallFinishId === "string" && VALID_WALLS2.has(entry.wallFinishId) ? entry.wallFinishId : matchedAsset?.wallFinishId;
    const variantId = matchedAsset && typeof entry?.variantId === "string" && matchedAsset.variants.some((v) => v.id === entry.variantId) ? entry.variantId : matchedAsset?.variants[0]?.id;
    const colorHex = isValidHexColor(entry?.colorHex) ? entry.colorHex.trim() : matchedAsset?.variants[0]?.color ?? (rawWall ? WALL_PALETTE.find((w) => w.id === rawWall)?.color : void 0) ?? (rawFloor ? FLOOR_MATERIALS.find((f) => f.id === rawFloor)?.swatchHex : void 0) ?? "#DED6C8";
    const secondaryHex = isValidHexColor(entry?.secondaryHex) ? entry.secondaryHex.trim() : matchedAsset?.variants[0]?.secondaryColor;
    const materialType = typeof entry?.materialType === "string" && VALID_MATS.has(entry.materialType) ? entry.materialType : void 0;
    elements.push({
      id: `mb_el_${i}_${Date.now().toString(36)}`,
      kind,
      label: typeof entry?.label === "string" && entry.label.trim() ? entry.label.trim() : KIND_LABELS[kind],
      title: typeof entry?.title === "string" && entry.title.trim() ? entry.title.trim() : matchedAsset?.name ?? KIND_LABELS[kind],
      description: typeof entry?.description === "string" && entry.description.trim() ? entry.description.trim() : matchedAsset?.description ?? "Coordinated architectural selection.",
      colorHex,
      secondaryHex,
      assetId: matchedAsset?.id,
      floorMaterialId: rawFloor,
      wallFinishId: rawWall,
      variantId,
      materialType,
      estimatedPriceUsd: matchedAsset?.priceUsd ?? (typeof entry?.estimatedPriceUsd === "number" && entry.estimatedPriceUsd > 0 ? Math.round(entry.estimatedPriceUsd) : void 0),
      inLibrary: Boolean(matchedAsset || rawFloor || rawWall)
    });
  }
  const lightingPreset = typeof data.suggestedLightingPreset === "string" && VALID_LIGHTS2.has(data.suggestedLightingPreset) ? data.suggestedLightingPreset : "golden_hour";
  const recommendations = Array.isArray(data.recommendations) ? data.recommendations.filter((r) => typeof r === "string" && r.trim().length > 0).slice(0, 6) : [];
  return {
    id: `mb_${Date.now().toString(36)}`,
    title: typeof data.title === "string" && data.title.trim() ? data.title.trim() : `${params.style} ${params.roomType[0].toUpperCase()}${params.roomType.slice(1)} Board`,
    style: params.style,
    roomType: params.roomType,
    preferredColors: params.preferredColors,
    budgetUsd: params.budgetUsd,
    summary: typeof data.summary === "string" && data.summary.trim() ? data.summary.trim() : `A cohesive ${params.style.toLowerCase()} palette pairing real GRUHABUDDY finishes, lighting, and furnishings.`,
    recommendations,
    suggestedLightingPreset: lightingPreset,
    elements: elements.length > 0 ? elements : buildCuratedMoodboard(params).elements,
    source: "ai",
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function buildCuratedMoodboard(params) {
  const s = params.style.toLowerCase();
  const accentPref = params.preferredColors[0];
  let wallId = "limewash_ivory";
  let floorId = "european_oak";
  let lightPreset = "golden_hour";
  let fabricTitle = "Ivory Boucl\xE9 & Oatmeal Linen";
  let fabricHex = "#EBE5DB";
  let fabricMat = "fabric";
  let matAssetId = "mat_calacatta_marble";
  let lightAssetId = "asset_pendant";
  let decorAssetId = "asset_olive_tree";
  let rugAssetId = "asset_rug";
  if (s.includes("luxury")) {
    wallId = "warm_stone";
    floorId = "honed_travertine";
    lightPreset = "golden_hour";
    fabricTitle = "Warm Boucl\xE9 & Silk Linen";
    fabricHex = "#E5DDD0";
    matAssetId = "mat_calacatta_marble";
    lightAssetId = "asset_chandelier";
    decorAssetId = "asset_ceramic_sculpture";
  } else if (s.includes("minimal")) {
    wallId = "limewash_ivory";
    floorId = "microcement";
    lightPreset = "studio_neutral";
    fabricTitle = "Raw Chalk Linen";
    fabricHex = "#EFECE5";
    matAssetId = "mat_concrete_board";
    lightAssetId = "asset_pendant";
    decorAssetId = "asset_ceramic_sculpture";
  } else if (s.includes("scandinavian")) {
    wallId = "limewash_ivory";
    floorId = "european_oak";
    lightPreset = "morning_daylight";
    fabricTitle = "Oatmeal Wool Boucl\xE9";
    fabricHex = "#E4DDD2";
    matAssetId = "mat_stoneware_ceramic";
    lightAssetId = "asset_floor_lamp";
    decorAssetId = "asset_fiddle_fig";
  } else if (s.includes("industrial")) {
    wallId = "charcoal_plaster";
    floorId = "microcement";
    lightPreset = "evening_warm";
    fabricTitle = "Cognac Saddle Leather";
    fabricHex = "#8E5B3C";
    fabricMat = "leather";
    matAssetId = "mat_concrete_board";
    lightAssetId = "asset_floor_lamp";
    decorAssetId = "asset_wall_art";
  } else if (s.includes("japandi")) {
    wallId = "muted_sand";
    floorId = "european_oak";
    lightPreset = "golden_hour";
    fabricTitle = "Unbleached Belgian Linen";
    fabricHex = "#DBD2C3";
    matAssetId = "mat_stoneware_ceramic";
    lightAssetId = "asset_table_lamp";
    decorAssetId = "asset_olive_tree";
  } else if (s.includes("classic")) {
    wallId = "warm_stone";
    floorId = "herringbone_oak";
    lightPreset = "afternoon_sunlight";
    fabricTitle = "Muted Olive Velvet";
    fabricHex = "#636850";
    fabricMat = "velvet";
    matAssetId = "mat_botanical_wallpaper";
    lightAssetId = "asset_chandelier";
    decorAssetId = "asset_curtain_pair";
  } else if (s.includes("indian")) {
    wallId = "clay_taupe";
    floorId = "smoked_walnut";
    lightPreset = "golden_hour";
    fabricTitle = "Terracotta Handloom Linen";
    fabricHex = "#A96E52";
    matAssetId = "mat_glazed_zellige_tile";
    lightAssetId = "asset_wall_sconce";
    decorAssetId = "asset_olive_tree";
  } else {
    wallId = "soft_greige";
    floorId = "herringbone_oak";
    lightPreset = "afternoon_sunlight";
    fabricTitle = "Charcoal Tailored Wool";
    fabricHex = "#4E4B45";
    matAssetId = "mat_calacatta_marble";
    lightAssetId = "asset_chandelier";
    decorAssetId = "asset_wall_art";
  }
  const wall = WALL_PALETTE.find((w) => w.id === wallId) ?? WALL_PALETTE[0];
  const floor = FLOOR_MATERIALS.find((f) => f.id === floorId) ?? FLOOR_MATERIALS[0];
  const lightAsset = getAssetById(lightAssetId);
  const matAsset = getAssetById(matAssetId);
  const decorAsset = getAssetById(decorAssetId);
  const rugAsset = getAssetById(rugAssetId);
  const heroAssetId = params.roomType === "bedroom" ? "asset_bed_platform" : params.roomType === "dining" ? "asset_dining_table" : params.roomType === "kitchen" ? "asset_kitchen_island" : params.roomType === "bathroom" ? "asset_bathtub" : params.roomType === "office" || params.roomType === "study" ? "asset_writing_desk" : "asset_sofa_l";
  const secondaryAssetId = params.roomType === "bedroom" ? "asset_wardrobe" : params.roomType === "dining" ? "asset_dining_chair" : params.roomType === "kitchen" ? "asset_bar_stool" : params.roomType === "bathroom" ? "asset_bath_vanity" : params.roomType === "office" || params.roomType === "study" ? "asset_office_chair" : "asset_armchair_boucle";
  const heroAsset = getAssetById(heroAssetId);
  const secondaryAsset = getAssetById(secondaryAssetId);
  const elements = [
    {
      id: "el_wall",
      kind: "wall",
      label: "Primary Wall Finish",
      title: wall.name,
      description: "Matte mineral limewash wall finish creating soft light diffusion across elevations.",
      colorHex: accentPref && isValidHexColor(accentPref) ? accentPref : wall.color,
      wallFinishId: wall.id,
      estimatedPriceUsd: 45,
      inLibrary: true
    },
    {
      id: "el_floor",
      kind: "flooring",
      label: "Flooring Material",
      title: floor.name,
      description: floor.description,
      colorHex: floor.swatchHex,
      floorMaterialId: floor.id,
      estimatedPriceUsd: 120,
      inLibrary: true
    },
    {
      id: "el_hero",
      kind: "furniture",
      label: "Hero Furniture",
      title: heroAsset?.name ?? "Signature Piece",
      description: heroAsset?.description ?? "Anchored centerpiece proportioned for the room.",
      colorHex: heroAsset?.variants[0]?.color ?? "#D8CEBF",
      secondaryHex: heroAsset?.variants[0]?.secondaryColor,
      assetId: heroAsset?.id,
      variantId: heroAsset?.variants[0]?.id,
      estimatedPriceUsd: heroAsset?.priceUsd,
      inLibrary: Boolean(heroAsset)
    },
    {
      id: "el_secondary",
      kind: "furniture",
      label: "Accent Seating / Casework",
      title: secondaryAsset?.name ?? "Accent Piece",
      description: secondaryAsset?.description ?? "Secondary piece completing the functional zone.",
      colorHex: secondaryAsset?.variants[0]?.color ?? "#C6BBA8",
      secondaryHex: secondaryAsset?.variants[0]?.secondaryColor,
      assetId: secondaryAsset?.id,
      variantId: secondaryAsset?.variants[0]?.id,
      estimatedPriceUsd: secondaryAsset?.priceUsd,
      inLibrary: Boolean(secondaryAsset)
    },
    {
      id: "el_lighting",
      kind: "lighting",
      label: "Signature Lighting",
      title: lightAsset?.name ?? "Architectural Fixture",
      description: lightAsset?.description ?? "Layered ambient and warm focal lighting.",
      colorHex: lightAsset?.variants[0]?.color ?? "#F5EFE3",
      secondaryHex: lightAsset?.variants[0]?.secondaryColor,
      assetId: lightAsset?.id,
      variantId: lightAsset?.variants[0]?.id,
      estimatedPriceUsd: lightAsset?.priceUsd,
      inLibrary: Boolean(lightAsset)
    },
    {
      id: "el_fabric",
      kind: "fabric",
      label: "Upholstery & Drapery",
      title: fabricTitle,
      description: "Tactile upholstery weave layered to soften stone, plaster, and timber surfaces.",
      colorHex: fabricHex,
      materialType: fabricMat,
      inLibrary: false
    },
    {
      id: "el_material",
      kind: "material",
      label: "Feature Surface",
      title: matAsset?.name ?? "Mineral Stone",
      description: matAsset?.description ?? "Tactile architectural stone or ceramic accent surface.",
      colorHex: matAsset?.variants[0]?.color ?? "#E2DBD0",
      secondaryHex: matAsset?.variants[0]?.secondaryColor,
      assetId: matAsset?.id,
      floorMaterialId: matAsset?.floorMaterialId,
      wallFinishId: matAsset?.wallFinishId,
      estimatedPriceUsd: matAsset?.priceUsd,
      inLibrary: Boolean(matAsset)
    },
    {
      id: "el_decor",
      kind: "decor",
      label: "Botanical / Sculptural Decor",
      title: decorAsset?.name ?? "Curated Accent",
      description: decorAsset?.description ?? "Organic accent piece giving vertical rhythm and calm.",
      colorHex: decorAsset?.variants[0]?.color ?? "#646E52",
      secondaryHex: decorAsset?.variants[0]?.secondaryColor,
      assetId: decorAsset?.id,
      variantId: decorAsset?.variants[0]?.id,
      estimatedPriceUsd: decorAsset?.priceUsd,
      inLibrary: Boolean(decorAsset)
    },
    {
      id: "el_rug",
      kind: "decor",
      label: "Area Textile",
      title: rugAsset?.name ?? "Handwoven Wool Rug",
      description: rugAsset?.description ?? "Low-pile woven wool rug grounding the primary zone.",
      colorHex: rugAsset?.variants[0]?.color ?? "#DDD5C7",
      secondaryHex: rugAsset?.variants[0]?.secondaryColor,
      assetId: rugAsset?.id,
      variantId: rugAsset?.variants[0]?.id,
      estimatedPriceUsd: rugAsset?.priceUsd,
      inLibrary: Boolean(rugAsset)
    }
  ];
  const budgetNote = params.budgetUsd ? `Reference target: ${formatInr(usdToInr(params.budgetUsd))} (Estimated Prices).` : "Studio-curated pairings using real assets from the GRUHABUDDY catalog (Estimated Prices in \u20B9 INR).";
  return {
    id: `mb_cur_${Date.now().toString(36)}`,
    title: `${params.style} ${params.roomType[0].toUpperCase()}${params.roomType.slice(1)} Board`,
    style: params.style,
    roomType: params.roomType,
    preferredColors: params.preferredColors,
    budgetUsd: params.budgetUsd,
    summary: `Coordinated ${params.style.toLowerCase()} concept built directly from real GRUHABUDDY finishes, lighting, and furniture. ${budgetNote}`,
    recommendations: [
      `Pair ${wall.name} walls with ${floor.name} flooring to anchor the tonal warmth of the room.`,
      `Layer ${lightAsset?.name ?? "pendant lighting"} with the ${LIGHTING_PRESETS.find((l) => l.id === lightPreset)?.name ?? "Golden Hour"} lighting preset for depth after dusk.`,
      `Balance architectural hard surfaces with ${fabricTitle.toLowerCase()} upholstery and natural greenery.`
    ],
    suggestedLightingPreset: lightPreset,
    elements,
    source: "curated",
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT) || 3e3;
var isProd = process.env.NODE_ENV === "production";
var VALID_ASSETS_SUMMARY = ASSET_CATALOG.filter((a) => Boolean(a.modelId)).map(
  (a) => `- ${a.id} (${a.category}): "${a.name}", est. ${formatInr(usdToInr(a.priceUsd))}, dims ${a.dimensions.width}x${a.dimensions.depth}x${a.dimensions.height}m, variants: ${a.variants.map((v) => `${v.id}=${v.color}`).join(", ")}`
).join("\n");
var VALID_FLOORS3 = FLOOR_MATERIALS.map((f) => `${f.id} (${f.name})`).join(", ");
var VALID_WALLS3 = WALL_PALETTE.map((w) => `${w.id}=${w.color} (${w.name})`).join(", ");
var VALID_LIGHTS3 = LIGHTING_PRESETS.map((l) => `${l.id} (${l.name})`).join(", ");
var DESIGN_SYSTEM_INSTRUCTION = `You are the senior architectural interior designer inside GRUHABUDDY.
You receive a user's design request plus the current 3D room JSON summary.
Respond ONLY with JSON matching the provided schema.
Return a concise, warm, architectural rationale in "message" and an ordered array of concrete scene-editing commands in "commands".
Always produce valid commands that actually edit the room rather than only giving advice.
Default currency is **Indian Rupees (\u20B9 / INR)** with Indian number formatting (e.g., \u20B950,000, \u20B91,50,000). Always label prices as "Estimated Prices" and never claim they are verified market prices.

Available floor materials: ${VALID_FLOORS3}
Available wall finishes: ${VALID_WALLS3}
Available lighting presets: ${VALID_LIGHTS3}
Available ceiling finishes: matte_white, warm_plaster, oak_slats, dark_charcoal
Available 3D assets (use exact assetId strings):
${VALID_ASSETS_SUMMARY}

Rules:
- Room coordinates are centered at (0,0). X ranges roughly [-width/2 + 0.5, width/2 - 0.5], Z ranges roughly [-length/2 + 0.5, length/2 - 0.5].
- North wall is -Z, South wall is +Z, West wall (windows) is -X, East wall (door) is +X.
- For "luxury" or "Modern Luxury", favor honed_travertine or smoked_walnut flooring, warm_stone or limewash_ivory walls, golden_hour lighting, chandelier_linear or pendant_alabaster, plant_olive_tree, wall_art_linen, and sculpture_ceramic_vase.
- For "Minimalist", favor microcement or european_oak flooring, limewash_ivory walls, studio_neutral lighting, uncluttered spacing, and neutral linen/stone finishes.
- For "Contemporary", favor herringbone_oak flooring, soft_greige walls, sculptural chairs, linear lighting, and balanced charcoal/bronze contrast.
- For "Scandinavian", favor pale european_oak flooring, limewash_ivory walls, morning_daylight brightness, boucl\xE9 armchairs, fiddle_leaf_fig, and warm oak accents.
- For "Industrial", favor microcement flooring, charcoal_plaster accent wall, dark leather seating, studio_neutral lighting, and blackened metal accents.
- For "Japandi", favor european_oak flooring, warm_stone or muted_sand walls, low-profile furniture, ceramic vases, fiddle_leaf_fig or olive tree, and golden_hour warmth.
- For "Modern Classic", favor herringbone_oak flooring, warm_stone walls, fluted_wall_panel, arch_column_plinth, chandelier_linear, and tailored drapery (curtain_linen_pair).
- For "Traditional Indian", favor honed_travertine or smoked_walnut flooring, clay_taupe or muted_sand walls, warm golden_hour lighting, rich walnut joinery, woven rugs, and brass sconces/chandeliers.
- Never move, replace, recolor, or remove any item marked locked: true.
- You can target an individual wall with set_wall_color by passing wallSide ("north"|"south"|"east"|"west"), surfaceType ("plaster"|"wallpaper"|"marble"|"stone"|"wood"|"tiles"|"concrete"), and roughness (0.1-1.0).
- You can change a piece's surface finish with recolor_item by passing materialType ("fabric"|"linen"|"velvet"|"suede"|"leather"|"wood"|"brushed_metal"|"metal"|"glass"|"marble"|"granite"|"stone"|"concrete"|"ceramic"|"tiles"|"painted").
- For "brighter", use morning_daylight or studio_neutral, higher brightness (1.2-1.45), higher exposure (1.12-1.3), and lighter wall colors.
- For replacing a sofa, use replace_item with targetCategory="sofas" and newAssetId="asset_sofa_l" (for L-shaped) or "asset_sofa_3".
- For budgeting requests, consider the estimated INR prices listed above, suggest affordable alternatives if the target budget is tight or exceeded, and write a brief estimate summary in "budgetNote" in \u20B9 INR (note: the application recalculates exact totals).
- Keep "message" concise (1-3 sentences explaining the design rationale).`;
var RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    message: { type: "string", description: "Concise explanation of the changes applied to the room." },
    budgetNote: { type: "string", description: "Optional brief budget summary if relevant." },
    commands: {
      type: "array",
      description: "Ordered list of structured 3D scene modification commands.",
      items: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: [
              "set_wall_color",
              "set_floor_material",
              "set_ceiling_finish",
              "set_lighting",
              "add_item",
              "replace_item",
              "move_item",
              "scale_item",
              "recolor_item",
              "remove_item",
              "resize_room",
              "auto_arrange"
            ]
          },
          color: { type: "string" },
          secondaryColor: { type: "string" },
          finish: { type: "string" },
          wallSide: { type: "string", enum: ["north", "south", "east", "west"] },
          surfaceType: {
            type: "string",
            enum: ["plaster", "wallpaper", "marble", "stone", "wood", "tiles", "concrete"]
          },
          roughness: { type: "number" },
          materialType: {
            type: "string",
            enum: ["default", "fabric", "linen", "velvet", "suede", "leather", "wood", "brushed_metal", "metal", "glass", "marble", "granite", "stone", "concrete", "ceramic", "tiles", "painted"]
          },
          accentWallSide: { type: "string" },
          accentWallColor: { type: "string" },
          material: { type: "string" },
          colorTint: { type: "string" },
          showCeiling: { type: "boolean" },
          preset: { type: "string" },
          brightness: { type: "number" },
          exposure: { type: "number" },
          warmth: { type: "number" },
          assetId: { type: "string" },
          newAssetId: { type: "string" },
          targetItemId: { type: "string" },
          targetCategory: { type: "string" },
          itemId: { type: "string" },
          variantId: { type: "string" },
          x: { type: "number" },
          y: { type: "number" },
          z: { type: "number" },
          rotationY: { type: "number" },
          scale: { type: "number" },
          width: { type: "number" },
          length: { type: "number" },
          height: { type: "number" }
        },
        required: ["type"]
      }
    }
  },
  required: ["message", "commands"]
};
var ALLOWED_IMAGE_MIMES = /* @__PURE__ */ new Set(["image/jpeg", "image/png", "image/webp"]);
var MAX_UPLOAD_IMAGES = 6;
var MAX_IMAGE_BASE64_LEN = 36e5;
var MAX_TOTAL_IMAGE_BASE64_LEN = 6e6;
function validateImagePayload(raw) {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: "Please upload at least one room photograph." };
  }
  if (raw.length > MAX_UPLOAD_IMAGES) {
    return { ok: false, error: `Please upload at most ${MAX_UPLOAD_IMAGES} photographs.` };
  }
  const images = [];
  let totalLen = 0;
  for (const entry of raw) {
    const item = entry;
    const mime = typeof item?.mimeType === "string" ? item.mimeType : "";
    const data = typeof item?.base64 === "string" ? item.base64 : typeof item?.data === "string" ? item.data : "";
    if (!ALLOWED_IMAGE_MIMES.has(mime)) {
      return { ok: false, error: "Only JPG, JPEG, PNG, and WEBP photographs are supported." };
    }
    const clean = data.trim().replace(/\s+/g, "");
    if (!clean || clean.length > MAX_IMAGE_BASE64_LEN || !/^[A-Za-z0-9+/=]+$/.test(clean)) {
      return { ok: false, error: "One or more uploaded photographs are invalid or too large." };
    }
    totalLen += clean.length;
    if (totalLen > MAX_TOTAL_IMAGE_BASE64_LEN) {
      return { ok: false, error: "Total uploaded image size is too large. Please upload fewer or smaller photos." };
    }
    images.push({ mime_type: mime, data: clean });
  }
  return { ok: true, images };
}
async function startServer() {
  const app = express();
  app.use(express.json({ limit: "16mb" }));
  const aiRateLimit = createRateLimiter({ windowMs: 6e4, maxRequests: 30, label: "AI" });
  const jobPollRateLimit = createRateLimiter({ windowMs: 6e4, maxRequests: 180, label: "job status" });
  const healthRateLimit = createRateLimiter({ windowMs: 6e4, maxRequests: 6, label: "AI health check" });
  app.get("/api/health", async (req, res) => {
    const shouldVerify = req.query.verify === "1" || req.query.verify === "true";
    const health = shouldVerify ? await verifyGeminiConnectivity(false) : getGeminiStatusSnapshot();
    res.json({
      status: "ok",
      ...health
    });
  });
  app.post("/api/ai-health", healthRateLimit, async (req, res) => {
    const force = Boolean(req.body?.force);
    const health = await verifyGeminiConnectivity(force);
    res.status(health.aiVerified ? 200 : health.keyConfigured ? 502 : 503).json({
      status: health.aiVerified ? "ok" : "unavailable",
      ...health
    });
  });
  app.post("/api/ai-design", aiRateLimit, async (req, res) => {
    const { prompt, scene, history } = req.body ?? {};
    if (typeof prompt !== "string" || prompt.trim().length === 0) {
      res.status(400).json({ error: "Please enter a design instruction." });
      return;
    }
    if (prompt.trim().length > 800) {
      res.status(400).json({ error: "Please keep your design request under 800 characters." });
      return;
    }
    if (!scene || !scene.dimensions || !Array.isArray(scene.items)) {
      res.status(400).json({ error: "Current 3D room state is missing or invalid." });
      return;
    }
    const ctx = getGeminiContext();
    if (!ctx) {
      res.status(503).json({
        error: getMissingKeyMessage("The AI Design Copilot"),
        code: "missing_key"
      });
      return;
    }
    const cleanHistory = Array.isArray(history) ? history.filter(
      (item) => Boolean(item) && typeof item === "object" && (item.role === "user" || item.role === "assistant") && typeof item.content === "string" && item.content.trim().length > 0
    ).slice(-8).map((item) => ({
      role: item.role,
      content: item.content.trim().slice(0, 400)
    })) : [];
    const sceneDigest = {
      name: scene.name,
      roomType: scene.roomType,
      dimensions: scene.dimensions,
      openings: scene.openings,
      surfaces: scene.surfaces,
      lighting: scene.lighting,
      items: scene.items.map((item) => ({
        id: item.id,
        assetId: item.assetId,
        name: item.name,
        category: item.category,
        x: Number(item.position.x.toFixed(2)),
        z: Number(item.position.z.toFixed(2)),
        width: item.dimensions.width,
        depth: item.dimensions.depth,
        rotationY: Number(item.rotationY.toFixed(2)),
        scale: item.scale,
        color: item.color,
        priceInr: usdToInr(item.customPriceUsd ?? item.priceUsd),
        ...item.customPriceInr !== void 0 ? { customPriceInr: item.customPriceInr } : {},
        ...item.locked ? { locked: true } : {},
        ...item.hidden ? { hidden: true } : {}
      }))
    };
    const inputParts = [
      `Current 3D room state:
${JSON.stringify(sceneDigest)}`,
      cleanHistory.length > 0 ? `Recent design conversation:
${cleanHistory.map((h) => `${h.role === "user" ? "User" : "Copilot"}: ${h.content}`).join("\n")}` : "",
      `Latest user request:
${prompt.trim()}`
    ].filter(Boolean);
    const callModel = (model, maxRetries, perModelTimeoutMs) => runGeminiWithRetry(
      ({ signal }) => ctx.ai.interactions.create(
        {
          model,
          system_instruction: DESIGN_SYSTEM_INSTRUCTION,
          input: inputParts.join("\n\n"),
          store: false,
          generation_config: { thinking_level: "minimal" },
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: RESPONSE_SCHEMA
          }
        },
        {
          retries: { strategy: "none" },
          timeout_ms: perModelTimeoutMs,
          signal
        }
      ),
      { maxRetries, timeoutMs: perModelTimeoutMs, modelName: model }
    );
    try {
      let interactionResult;
      try {
        interactionResult = await callModel(DEFAULT_GEMINI_MODEL, 0, 18e3);
      } catch (primaryErr) {
        const classifiedPrimary = classifyGeminiError(primaryErr, DEFAULT_GEMINI_MODEL);
        if (String(FAST_ANALYSIS_MODEL) !== String(DEFAULT_GEMINI_MODEL) && (classifiedPrimary.code === "rate_limited" || classifiedPrimary.code === "model_not_found" || classifiedPrimary.code === "timeout" || classifiedPrimary.code === "upstream_error")) {
          interactionResult = await callModel(FAST_ANALYSIS_MODEL, 1, 25e3);
        } else {
          throw primaryErr;
        }
      }
      recordGeminiSuccess(ctx.keyHash, ctx.keySource);
      const rawText = interactionResult.value.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: "AI Copilot returned an empty response. Please try again.",
          code: "invalid_response"
        });
        return;
      }
      const parsed = JSON.parse(rawText);
      const validCommands = [];
      if (Array.isArray(parsed.commands)) {
        for (const candidate of parsed.commands) {
          const validated = validateDesignCommand(candidate);
          if (validated) validCommands.push(validated);
        }
      }
      res.json({
        message: typeof parsed.message === "string" && parsed.message.trim() ? parsed.message.trim() : validCommands.length > 0 ? "Prepared validated updates for your 3D room." : "No valid 3D scene changes were generated for that instruction. Please try phrasing it more specifically.",
        budgetNote: typeof parsed.budgetNote === "string" ? parsed.budgetNote : void 0,
        commands: validCommands,
        appliedCommandCount: validCommands.length,
        rejectedCount: Array.isArray(parsed.commands) ? parsed.commands.length - validCommands.length : 0
      });
    } catch (err) {
      const classified = classifyGeminiError(err, DEFAULT_GEMINI_MODEL);
      recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
      if (classified.code === "upstream_error") {
        console.error("AI design error:", scrubSecrets(err instanceof Error ? err.message : classified.code));
      }
      res.status(classified.httpStatus).json({
        error: classified.message,
        code: classified.code,
        upstreamStatus: classified.upstreamStatus
      });
    }
  });
  app.post("/api/copilot/chat", aiRateLimit, async (req, res) => {
    try {
      const result = await runCopilotChatTurn(req.body ?? {});
      res.json(result);
    } catch (err) {
      const mapped = handleCopilotError(err, "chat");
      res.status(mapped.httpStatus).json({
        error: mapped.message,
        code: mapped.code,
        upstreamStatus: mapped.upstreamStatus
      });
    }
  });
  app.post("/api/copilot/plan", aiRateLimit, async (req, res) => {
    try {
      const result = await runCopilotGeneratePlan(req.body ?? {});
      res.json(result);
    } catch (err) {
      const mapped = handleCopilotError(err, "plan");
      res.status(mapped.httpStatus).json({
        error: mapped.message,
        code: mapped.code,
        upstreamStatus: mapped.upstreamStatus
      });
    }
  });
  const readJobToken = (req) => {
    const raw = req.headers["x-job-token"];
    return typeof raw === "string" && raw.trim() ? raw.trim() : void 0;
  };
  app.post("/api/photo-jobs/analyze", aiRateLimit, (req, res) => {
    const body = req.body ?? {};
    const validated = validateImagePayload(body.images);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    if (!getGeminiContext()) {
      res.status(503).json({
        error: getMissingKeyMessage("Photo-to-3D vision analysis"),
        code: "missing_key"
      });
      return;
    }
    const optionalDimensions = body.optionalDimensions && typeof body.optionalDimensions === "object" ? {
      width: Number(body.optionalDimensions.width) || void 0,
      length: Number(body.optionalDimensions.length) || void 0,
      height: Number(body.optionalDimensions.height) || void 0
    } : void 0;
    const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 600) : "";
    const clientRequestKey = typeof body.clientRequestKey === "string" ? body.clientRequestKey.trim() : void 0;
    const created = createAnalyzeJob(
      { images: validated.images, optionalDimensions, notes },
      clientRequestKey
    );
    res.status(created.deduplicated ? 200 : 202).json({
      jobId: created.jobId,
      ownerToken: created.ownerToken,
      job: created.job,
      deduplicated: created.deduplicated
    });
  });
  app.post("/api/photo-jobs/generate", aiRateLimit, (req, res) => {
    const body = req.body ?? {};
    if (!body.analysis || !body.analysis.dimensions || !Array.isArray(body.analysis.openings)) {
      res.status(400).json({ error: "Verified room analysis is required before generating the 3D scene." });
      return;
    }
    if (!getGeminiContext()) {
      res.status(503).json({
        error: getMissingKeyMessage("Photo-to-3D scene generation"),
        code: "missing_key"
      });
      return;
    }
    const requirements = body.requirements ?? {
      instructions: "",
      roomType: "auto",
      style: "Modern Luxury",
      preferredColors: "",
      furniturePreferences: "",
      materialPreferences: "",
      preserveItems: "",
      removeItems: ""
    };
    const clientRequestKey = typeof body.clientRequestKey === "string" ? body.clientRequestKey.trim() : void 0;
    const created = createGenerateJob(
      { analysis: body.analysis, requirements },
      clientRequestKey
    );
    res.status(created.deduplicated ? 200 : 202).json({
      jobId: created.jobId,
      ownerToken: created.ownerToken,
      job: created.job,
      deduplicated: created.deduplicated
    });
  });
  app.get("/api/photo-jobs/:jobId", jobPollRateLimit, (req, res) => {
    const result = getJobSnapshotForOwner(req.params.jobId, readJobToken(req));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ job: result.job });
  });
  app.post("/api/photo-jobs/:jobId/cancel", jobPollRateLimit, (req, res) => {
    const result = cancelJobForOwner(req.params.jobId, readJobToken(req));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ job: result.job });
  });
  app.post("/api/photo-jobs/:jobId/retry", aiRateLimit, (req, res) => {
    const ownerToken = readJobToken(req);
    const result = retryJobForOwner(req.params.jobId, ownerToken);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(202).json({
      jobId: result.job.jobId,
      ownerToken,
      job: result.job
    });
  });
  app.post("/api/photo-analyze", aiRateLimit, async (req, res) => {
    const body = req.body ?? {};
    const validated = validateImagePayload(body.images);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const ctx = getGeminiContext();
    if (!ctx) {
      res.status(503).json({
        error: getMissingKeyMessage("Photo-to-3D vision analysis"),
        code: "missing_key"
      });
      return;
    }
    const userDims = body.optionalDimensions && typeof body.optionalDimensions === "object" ? {
      width: Number(body.optionalDimensions.width) || void 0,
      length: Number(body.optionalDimensions.length) || void 0,
      height: Number(body.optionalDimensions.height) || void 0
    } : void 0;
    const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 600) : "";
    try {
      const { analysis, geminiMs, cacheHit, modelUsed } = await executeFastPhotoAnalysis({
        images: validated.images,
        optionalDimensions: userDims,
        notes
      });
      res.json({ analysis, timings: { geminiMs, cacheHit, modelUsed } });
    } catch (err) {
      const classified = classifyGeminiError(err);
      recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
      if (classified.code === "upstream_error") {
        console.error("Photo analysis error:", scrubSecrets(err instanceof Error ? err.message : classified.code));
      }
      res.status(classified.httpStatus).json({
        error: classified.message,
        code: classified.code,
        ...classified.upstreamStatus !== void 0 ? { upstreamStatus: classified.upstreamStatus } : {}
      });
    }
  });
  app.post("/api/photo-generate-scene", aiRateLimit, async (req, res) => {
    const body = req.body ?? {};
    if (!body.analysis || !body.analysis.dimensions || !Array.isArray(body.analysis.openings)) {
      res.status(400).json({ error: "Verified room analysis is required before generating the 3D scene." });
      return;
    }
    const ctx = getGeminiContext();
    if (!ctx) {
      res.status(503).json({
        error: getMissingKeyMessage("Photo-to-3D scene generation"),
        code: "missing_key"
      });
      return;
    }
    const reqInfo = body.requirements ?? {
      instructions: "",
      roomType: "auto",
      style: "Modern Luxury",
      preferredColors: "",
      furniturePreferences: "",
      materialPreferences: "",
      preserveItems: "",
      removeItems: ""
    };
    try {
      const { result, geminiMs, assemblyMs, cacheHit, modelUsed } = await executeFastPhotoSceneGen({
        analysis: body.analysis,
        requirements: reqInfo
      });
      res.json({ ...result, timings: { geminiMs, assemblyMs, cacheHit, modelUsed } });
    } catch (err) {
      const classified = classifyGeminiError(err);
      recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
      if (classified.code === "upstream_error") {
        console.error("Photo generate scene error:", scrubSecrets(err instanceof Error ? err.message : classified.code));
      }
      res.status(classified.httpStatus).json({
        error: classified.message,
        code: classified.code,
        ...classified.upstreamStatus !== void 0 ? { upstreamStatus: classified.upstreamStatus } : {}
      });
    }
  });
  const MOODBOARD_INSTRUCTION = `You are the senior interior design director inside GRUHABUDDY.
Create a coordinated architectural moodboard as JSON matching the schema.
Always prioritize exact IDs from the GRUHABUDDY library below whenever possible:
- Wall finishes (wallFinishId): ${VALID_WALLS3}
- Floor materials (floorMaterialId): ${VALID_FLOORS3}
- Lighting presets (suggestedLightingPreset): ${VALID_LIGHTS3}
- 3D Assets (assetId):
${VALID_ASSETS_SUMMARY}
Include 8 to 9 coordinated elements spanning: wall, flooring, furniture (2 items), lighting, fabric, material, and decor (2 items).
Keep descriptions crisp, warm, and practical. Respect the user's style, preferred colours, room type, and target budget.`;
  const MOODBOARD_SCHEMA = {
    type: "object",
    properties: {
      title: { type: "string" },
      summary: { type: "string" },
      suggestedLightingPreset: {
        type: "string",
        enum: [
          "morning_daylight",
          "afternoon_sunlight",
          "golden_hour",
          "evening_warm",
          "night_time",
          "studio_neutral"
        ]
      },
      recommendations: { type: "array", items: { type: "string" } },
      elements: {
        type: "array",
        items: {
          type: "object",
          properties: {
            kind: {
              type: "string",
              enum: ["wall", "flooring", "furniture", "lighting", "fabric", "material", "decor"]
            },
            label: { type: "string" },
            title: { type: "string" },
            description: { type: "string" },
            colorHex: { type: "string" },
            secondaryHex: { type: "string" },
            assetId: { type: "string" },
            floorMaterialId: { type: "string" },
            wallFinishId: { type: "string" },
            variantId: { type: "string" },
            materialType: {
              type: "string",
              enum: ["default", "fabric", "linen", "velvet", "suede", "leather", "wood", "brushed_metal", "metal", "glass", "marble", "granite", "stone", "concrete", "ceramic", "tiles", "painted"]
            },
            estimatedPriceUsd: { type: "number" }
          },
          required: ["kind", "label", "title", "description", "colorHex"]
        }
      }
    },
    required: ["title", "summary", "suggestedLightingPreset", "recommendations", "elements"]
  };
  app.post("/api/moodboard", aiRateLimit, async (req, res) => {
    const body = req.body ?? {};
    const validRooms = /* @__PURE__ */ new Set([
      "living",
      "bedroom",
      "kitchen",
      "dining",
      "bathroom",
      "office",
      "study",
      "studio"
    ]);
    const style = typeof body.style === "string" && body.style.trim() ? body.style.trim().slice(0, 60) : "Modern Luxury";
    const roomType = typeof body.roomType === "string" && validRooms.has(body.roomType) ? body.roomType : "living";
    const preferredColors = Array.isArray(body.preferredColors) ? body.preferredColors.filter((c) => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c.trim())).slice(0, 6) : [];
    const budgetUsd = typeof body.budgetUsd === "number" && Number.isFinite(body.budgetUsd) && body.budgetUsd > 0 ? Math.min(5e5, Math.round(body.budgetUsd)) : void 0;
    const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 400) : "";
    const ctx = getGeminiContext();
    if (!ctx) {
      res.status(503).json({
        error: getMissingKeyMessage("AI moodboard generation"),
        code: "missing_key"
      });
      return;
    }
    try {
      const interaction = await ctx.ai.interactions.create({
        model: DEFAULT_GEMINI_MODEL,
        system_instruction: MOODBOARD_INSTRUCTION,
        input: `Generate a moodboard for:
- Style: ${style}
- Room type: ${roomType}
- Preferred colours: ${preferredColors.length > 0 ? preferredColors.join(", ") : "Designer choice"}
- Target budget (USD): ${budgetUsd ? `$${budgetUsd}` : "Flexible"}
- Notes: ${notes || "None"}`,
        store: false,
        generation_config: { thinking_level: "low" },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: MOODBOARD_SCHEMA
        }
      });
      recordGeminiSuccess(ctx.keyHash, ctx.keySource);
      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: "Moodboard generator returned an empty response. Please try again." });
        return;
      }
      const parsed = JSON.parse(rawText);
      const moodboard = sanitizeMoodboard(parsed, { style, roomType, preferredColors, budgetUsd, notes });
      res.json({ moodboard });
    } catch (err) {
      const classified = classifyGeminiError(err);
      recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
      if (classified.code === "upstream_error") {
        console.error("Moodboard error:", scrubSecrets(err instanceof Error ? err.message : classified.code));
      }
      res.status(classified.httpStatus).json({
        error: classified.message,
        code: classified.code
      });
    }
  });
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.resolve(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`GRUHABUDDY server running on http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
