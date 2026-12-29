import { jsPDF } from 'jspdf';
import {
  CEILING_FINISHES,
  FLOOR_MATERIALS,
  LIGHTING_PRESETS,
  WALL_PALETTE,
} from './catalog';
import {
  formatInrNumber,
  getBudgetStatusLabel,
  getItemUnitPriceInr,
  hasCustomItemPrice,
} from './currency';
import { PBR_MATERIAL_PRESETS } from '../three/pbrMaterials';
import { formatArea, formatDimension } from './sceneLogic';
import {
  getBuildingSlabThickness,
  getFloorElevations,
  getStaircaseSlabOpening,
  isMultiFloor,
  syncActiveFloorIntoBuilding,
  validateStaircase,
} from './building';
import type {
  BudgetBreakdown,
  BuildingFloor,
  MeasurementUnit,
  MoodboardDocument,
  SceneDocument,
  StaircaseConfig,
} from '../types/scene';

export interface PdfReportInput {
  scene: SceneDocument;
  budget: BudgetBreakdown;
  unit: MeasurementUnit;
  heroRenderUrl: string;
  additionalViews: { label: string; dataUrl: string }[];
  originalPhotoUrl?: string | null;
  moodboard?: MoodboardDocument | null;
  qualityLabel: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : 'DED6C8';
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function drawFooter(doc: jsPDF, pageNum: number, totalPages: number, projectName: string) {
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  doc.setDrawColor(224, 218, 208);
  doc.setLineWidth(0.3);
  doc.line(16, ph - 14, pw - 16, ph - 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(120, 114, 105);
  doc.text(`GRUHABUDDY  ·  ${projectName}`, 16, ph - 9);
  doc.text(`Page ${pageNum} of ${totalPages}`, pw - 16, ph - 9, { align: 'right' });
}

function drawSectionHeading(doc: jsPDF, eyebrow: string, title: string, y: number): number {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(138, 113, 82);
  doc.text(eyebrow.toUpperCase(), 16, y);
  doc.setFont('times', 'normal');
  doc.setFontSize(19);
  doc.setTextColor(28, 27, 25);
  doc.text(title, 16, y + 7);
  doc.setDrawColor(224, 218, 208);
  doc.setLineWidth(0.35);
  doc.line(16, y + 10, doc.internal.pageSize.getWidth() - 16, y + 10);
  return y + 16;
}

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' {
  return dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')
    ? 'JPEG'
    : 'PNG';
}

function drawVectorFloorPlan(
  doc: jsPDF,
  scene: SceneDocument,
  unit: MeasurementUnit,
  x: number,
  y: number,
  boxW: number,
  boxH: number
) {
  const { width, length } = scene.dimensions;
  const pad = 16;
  const drawW = boxW - pad * 2;
  const drawH = boxH - pad * 2;
  const scale = Math.min(drawW / width, drawH / length);
  const planW = width * scale;
  const planL = length * scale;
  const ox = x + (boxW - planW) / 2;
  const oy = y + (boxH - planL) / 2;

  // Background sheet
  doc.setFillColor(246, 244, 240);
  doc.setDrawColor(224, 218, 208);
  doc.setLineWidth(0.3);
  doc.rect(x, y, boxW, boxH, 'FD');

  // Subtle meter grid
  doc.setDrawColor(232, 227, 218);
  doc.setLineWidth(0.15);
  for (let gx = 1; gx < width; gx++) {
    doc.line(ox + gx * scale, oy, ox + gx * scale, oy + planL);
  }
  for (let gz = 1; gz < length; gz++) {
    doc.line(ox, oy + gz * scale, ox + planW, oy + gz * scale);
  }

  // Room outer walls
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(28, 27, 25);
  doc.setLineWidth(0.8);
  doc.rect(ox, oy, planW, planL, 'FD');

  // Openings (windows & doors)
  for (const op of scene.openings) {
    const isWin = op.type === 'window';
    doc.setDrawColor(isWin ? 90 : 138, isWin ? 120 : 113, isWin ? 145 : 82);
    doc.setLineWidth(isWin ? 1.5 : 1.1);
    const half = op.width / 2;
    if (op.wall === 'north') {
      const sx = ox + (width / 2 + op.offset - half) * scale;
      const ex = ox + (width / 2 + op.offset + half) * scale;
      doc.line(sx, oy, ex, oy);
    } else if (op.wall === 'south') {
      const sx = ox + (width / 2 + op.offset - half) * scale;
      const ex = ox + (width / 2 + op.offset + half) * scale;
      doc.line(sx, oy + planL, ex, oy + planL);
    } else if (op.wall === 'west') {
      const sz = oy + (length / 2 + op.offset - half) * scale;
      const ez = oy + (length / 2 + op.offset + half) * scale;
      doc.line(ox, sz, ox, ez);
    } else {
      const sz = oy + (length / 2 + op.offset - half) * scale;
      const ez = oy + (length / 2 + op.offset + half) * scale;
      doc.line(ox + planW, sz, ox + planW, ez);
    }
  }

  // Visible furniture footprints
  const visibleItems = scene.items.filter((i) => !i.hidden && !i.ceilingMounted);
  for (const item of visibleItems) {
    const cos = Math.abs(Math.cos(item.rotationY));
    const sin = Math.abs(Math.sin(item.rotationY));
    const effW = (item.dimensions.width * cos + item.dimensions.depth * sin) * item.scale * scale;
    const effD = (item.dimensions.width * sin + item.dimensions.depth * cos) * item.scale * scale;
    const cx = ox + (width / 2 + item.position.x) * scale;
    const cz = oy + (length / 2 + item.position.z) * scale;
    const [r, g, b] = hexToRgb(item.color);
    doc.setFillColor(Math.min(248, r + 40), Math.min(246, g + 40), Math.min(242, b + 40));
    doc.setDrawColor(95, 91, 83);
    doc.setLineWidth(0.25);
    doc.rect(cx - effW / 2, cz - effD / 2, effW, effD, 'FD');

    if (effW > 11 && effD > 5) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(40, 38, 35);
      const shortName = item.name.length > 14 ? `${item.name.slice(0, 12)}…` : item.name;
      doc.text(shortName, cx, cz + 1.2, { align: 'center' });
    }
  }

  // Staircase footprints / slab openings for this floor using exact rotated corners
  const drawStairFootprints = (stairs: StaircaseConfig[], currentFloorId?: string) => {
    for (const st of stairs) {
      const isOrigin = !currentFloorId || st.fromFloorId === currentFloorId;
      const isArrival = Boolean(currentFloorId && st.toFloorId === currentFloorId);
      if (!isOrigin && !isArrival) continue;
      const op = getStaircaseSlabOpening(st);
      const pts = op.corners.map((p) => ({
        x: ox + (width / 2 + p.x) * scale,
        y: oy + (length / 2 + p.z) * scale,
      }));
      const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
      const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;

      doc.setFillColor(isArrival ? 236 : 244, isArrival ? 232 : 238, isArrival ? 224 : 226);
      doc.setDrawColor(isArrival ? 138 : 86, isArrival ? 113 : 90, isArrival ? 82 : 66);
      doc.setLineWidth(0.5);
      // Draw exact quad polygon
      const deltas: Array<[number, number]> = [];
      for (let i = 1; i < pts.length; i++) {
        deltas.push([pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y]);
      }
      doc.lines(deltas, pts[0].x, pts[0].y, [1, 1], 'FD', true);

      if (isOrigin) {
        doc.setDrawColor(160, 152, 138);
        doc.setLineWidth(0.2);
        const lines = 5;
        for (let li = 1; li < lines; li++) {
          const t = li / lines;
          const ax = pts[0].x + (pts[3].x - pts[0].x) * t;
          const ay = pts[0].y + (pts[3].y - pts[0].y) * t;
          const bx = pts[1].x + (pts[2].x - pts[1].x) * t;
          const by = pts[1].y + (pts[2].y - pts[1].y) * t;
          doc.line(ax, ay, bx, by);
        }
      } else {
        // Diagonal X for void cutout opening
        doc.setDrawColor(138, 113, 82);
        doc.setLineWidth(0.2);
        doc.line(pts[0].x, pts[0].y, pts[2].x, pts[2].y);
        doc.line(pts[1].x, pts[1].y, pts[3].x, pts[3].y);
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5);
      doc.setTextColor(86, 90, 66);
      doc.text(isArrival ? 'VOID' : 'UP', cx, cy + 1, { align: 'center' });
    }
  };
  if (scene.staircases?.length) {
    drawStairFootprints(scene.staircases, scene.activeFloorId);
  }

  // Dimension callouts
  doc.setDrawColor(138, 113, 82);
  doc.setLineWidth(0.3);
  doc.line(ox, oy - 5, ox + planW, oy - 5);
  doc.line(ox - 5, oy, ox - 5, oy + planL);
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(95, 91, 83);
  doc.text(formatDimension(width, unit), ox + planW / 2, oy - 7, { align: 'center' });
  doc.text(formatDimension(length, unit), ox - 7, oy + planL / 2, {
    align: 'center',
    angle: 90,
  });

  // Cardinal legend
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(138, 113, 82);
  doc.text('N', ox + planW / 2, oy + 4, { align: 'center' });
  doc.text('S', ox + planW / 2, oy + planL - 2, { align: 'center' });
  doc.text('W', ox + 2.5, oy + planL / 2 + 1);
  doc.text('E', ox + planW - 4.5, oy + planL / 2 + 1);

  // Legend line
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(95, 91, 83);
  doc.text(
    `Scale fit · Window lines (blue) · Door openings (bronze) · Height: ${formatDimension(scene.dimensions.height, unit)}`,
    x + boxW / 2,
    y + boxH - 4,
    { align: 'center' }
  );
}

/**
 * Generates and downloads a real multi-page architectural PDF design report.
 */
export function generateDesignReportPdf(input: PdfReportInput): string {
  const { budget, unit, heroRenderUrl, additionalViews, originalPhotoUrl, moodboard, qualityLabel } = input;
  const scene = syncActiveFloorIntoBuilding(input.scene);
  const multiFloor = isMultiFloor(scene);
  const elevations = multiFloor ? getFloorElevations(scene) : [];
  const totalBuildingH =
    multiFloor && elevations.length > 0
      ? elevations[elevations.length - 1].topY
      : scene.dimensions.height;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pw = doc.internal.pageSize.getWidth();
  const contentW = pw - 32;
  const areaSqm = scene.dimensions.width * scene.dimensions.length;
  const generatedDate = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const visibleItems = scene.items.filter((i) => !i.hidden);
  const ROWS_PER_FIRST_PAGE = 22;
  const ROWS_PER_CONT_PAGE = 28;
  const extraSchedPages =
    visibleItems.length > ROWS_PER_FIRST_PAGE
      ? Math.ceil((visibleItems.length - ROWS_PER_FIRST_PAGE) / ROWS_PER_CONT_PAGE)
      : 0;
  const totalPages = 4 + extraSchedPages + (multiFloor ? 1 : 0);

  const floorLabel =
    FLOOR_MATERIALS.find((f) => f.id === scene.surfaces.floorMaterial)?.name ??
    scene.surfaces.floorMaterial;
  const wallLabel =
    WALL_PALETTE.find((w) => w.id === scene.surfaces.wallFinish)?.name ??
    scene.surfaces.wallFinish;
  const ceilingLabel =
    CEILING_FINISHES.find((c) => c.id === scene.surfaces.ceilingFinish)?.name ??
    scene.surfaces.ceilingFinish;
  const presetInfo =
    LIGHTING_PRESETS.find((l) => l.id === scene.lighting.preset) ?? LIGHTING_PRESETS[0];

  // =========================================================================
  // PAGE 1: COVER & HERO 3D RENDER
  // =========================================================================
  doc.setFillColor(246, 244, 240);
  doc.rect(0, 0, pw, 54, 'F');
  doc.setDrawColor(138, 113, 82);
  doc.setLineWidth(0.7);
  doc.line(16, 54, pw - 16, 54);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(138, 113, 82);
  doc.text('GRUHABUDDY  ·  ARCHITECTURAL INTERIOR DESIGN REPORT', 16, 19);

  doc.setFont('times', 'normal');
  doc.setFontSize(28);
  doc.setTextColor(28, 27, 25);
  doc.text(scene.name.slice(0, 42), 16, 33);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(95, 91, 83);
  const styleText = scene.designStyle ?? moodboard?.style ?? 'Custom Architectural';
  const storeyTag = multiFloor ? `  ·  ${elevations.length} STOREYS (${formatDimension(totalBuildingH, unit)})` : '';
  doc.text(
    `${scene.roomType.toUpperCase()}  ·  ${styleText.toUpperCase()}  ·  ${formatArea(areaSqm, unit)}${storeyTag}`,
    16,
    43
  );
  doc.text(`${generatedDate}  ·  ${qualityLabel}`, pw - 16, 43, { align: 'right' });

  // Hero Render
  try {
    doc.setDrawColor(224, 218, 208);
    doc.rect(16, 62, contentW, 102);
    doc.addImage(heroRenderUrl, detectImageFormat(heroRenderUrl), 16, 62, contentW, 102, undefined, 'FAST');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(95, 91, 83);
    doc.text(
      `Hero View — Live 3D Render (Real-time WebGL PBR, ${qualityLabel} pass, ACES Filmic tone mapping)`,
      16,
      168.5
    );
  } catch {
    // skip if image could not embed
  }

  // Original photo inset or executive summary strip
  if (originalPhotoUrl) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(138, 113, 82);
    doc.text('ORIGINAL ROOM PHOTOGRAPH (SOURCE REFERENCE)', 16, 179);
    try {
      doc.setDrawColor(224, 218, 208);
      doc.rect(16, 182, 86, 54);
      doc.addImage(
        originalPhotoUrl,
        detectImageFormat(originalPhotoUrl),
        16,
        182,
        86,
        54,
        undefined,
        'FAST'
      );
    } catch {
      // ignore invalid dataUrl
    }

    // Key Spec card beside photo
    doc.setFillColor(249, 247, 243);
    doc.setDrawColor(224, 218, 208);
    doc.rect(108, 182, contentW - 92, 54, 'FD');
    const sx = 114;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(138, 113, 82);
    doc.text('PROJECT SNAPSHOT', sx, 190);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(28, 27, 25);
    doc.text(`Dimensions: ${formatDimension(scene.dimensions.width, unit)} × ${formatDimension(scene.dimensions.length, unit)} × ${formatDimension(scene.dimensions.height, unit)}`, sx, 199);
    doc.text(`Floor area: ${formatArea(areaSqm, unit)}`, sx, 206);
    doc.text(`Placed items: ${scene.items.filter((i) => !i.hidden).length} editable 3D assets`, sx, 213);
    doc.text(`Estimated budget: INR ${formatInrNumber(budget.totalInr)}*`, sx, 220);
    doc.text(`Lighting: ${presetInfo.name}`, sx, 227);
  } else {
    // 4-tile executive summary grid
    const tileW = (contentW - 9) / 4;
    const tiles = [
      { lbl: 'DIMENSIONS', val: `${formatDimension(scene.dimensions.width, unit)} × ${formatDimension(scene.dimensions.length, unit)}` },
      { lbl: 'CEILING HEIGHT', val: formatDimension(scene.dimensions.height, unit) },
      { lbl: 'LIGHTING PRESET', val: presetInfo.name },
      { lbl: 'EST. BUDGET (INR)*', val: `INR ${formatInrNumber(budget.totalInr)}` },
    ];
    tiles.forEach((t, idx) => {
      const tx = 16 + idx * (tileW + 3);
      doc.setFillColor(249, 247, 243);
      doc.setDrawColor(224, 218, 208);
      doc.rect(tx, 180, tileW, 24, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(138, 113, 82);
      doc.text(t.lbl, tx + 4, 188);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(28, 27, 25);
      doc.text(t.val, tx + 4, 196.5);
    });
  }

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(120, 114, 105);
  doc.text(
    '* Prices marked "Estimated" and unverified measurements should be confirmed on site prior to procurement or construction.',
    16,
    270
  );
  drawFooter(doc, 1, totalPages, scene.name);

  // =========================================================================
  // PAGE 2: ADDITIONAL CAMERA VIEWS & FLOOR PLAN
  // =========================================================================
  doc.addPage();
  let y = drawSectionHeading(doc, 'Spatial Documentation', 'Additional Views & Floor Plan', 20);

  const viewW = (contentW - 6) / 2;
  const viewH = 58;
  additionalViews.slice(0, 2).forEach((v, idx) => {
    const vx = 16 + idx * (viewW + 6);
    try {
      doc.setDrawColor(224, 218, 208);
      doc.rect(vx, y, viewW, viewH);
      doc.addImage(v.dataUrl, detectImageFormat(v.dataUrl), vx, y, viewW, viewH, undefined, 'FAST');
    } catch {
      // ignore
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(95, 91, 83);
    doc.text(`${v.label} (WebGL 3D Render)`, vx, y + viewH + 4.5);
  });

  y += viewH + 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(138, 113, 82);
  doc.text('SCALED FLOOR PLAN & OPENINGS', 16, y);
  drawVectorFloorPlan(doc, scene, unit, 16, y + 4, contentW, 134);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(95, 91, 83);
  doc.text(
    `Note: ${scene.openings.length} architectural opening(s) plotted. Dimensions reflect the current editable 3D scene (${unit === 'imperial' ? 'feet' : 'meters'}). Confirm measurements on site if sourced from photographs.`,
    16,
    y + 144
  );
  drawFooter(doc, 2, totalPages, scene.name);

  // =========================================================================
  // PAGE 3: MATERIALS, COLOUR PALETTE, LIGHTING & RECOMMENDATIONS
  // =========================================================================
  doc.addPage();
  y = drawSectionHeading(doc, 'Finish Specifications', 'Materials, Palette & Lighting', 20);

  // Surface Summary Boxes
  const surfSpecs = [
    { lbl: 'Primary Wall', val: `${wallLabel} (${scene.surfaces.wallColor.toUpperCase()})` },
    { lbl: 'Flooring', val: `${floorLabel} (Tint ${scene.surfaces.floorColorTint.toUpperCase()})` },
    { lbl: 'Ceiling', val: `${ceilingLabel} (${scene.surfaces.ceilingColor.toUpperCase()})` },
    { lbl: 'Design Style', val: scene.designStyle ?? moodboard?.style ?? 'Custom Architectural' },
  ];
  const swBoxW = (contentW - 6) / 2;
  surfSpecs.forEach((s, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const bx = 16 + col * (swBoxW + 6);
    const by = y + row * 19;
    doc.setFillColor(249, 247, 243);
    doc.setDrawColor(224, 218, 208);
    doc.rect(bx, by, swBoxW, 15, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(138, 113, 82);
    doc.text(s.lbl.toUpperCase(), bx + 4, by + 5.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(28, 27, 25);
    doc.text(s.val, bx + 4, by + 11.5);
  });

  y += 46;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(138, 113, 82);
  doc.text('COLOUR PALETTE SWATCHES', 16, y);
  y += 5;

  const palette: { label: string; hex: string }[] = [
    { label: 'Main Wall', hex: scene.surfaces.wallColor },
    { label: 'Ceiling', hex: scene.surfaces.ceilingColor },
  ];
  if (scene.surfaces.floorColorTint) {
    palette.push({ label: 'Floor Tint', hex: scene.surfaces.floorColorTint });
  }
  const seen = new Set(palette.map((p) => p.hex.toUpperCase()));
  for (const item of scene.items.filter((i) => !i.hidden)) {
    const h = item.color.toUpperCase();
    if (!seen.has(h) && palette.length < 8) {
      seen.add(h);
      palette.push({ label: item.name.slice(0, 14), hex: h });
    }
  }
  const chipW = (contentW - 14) / 4;
  palette.slice(0, 8).forEach((p, idx) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const cx = 16 + col * (chipW + 4.6);
    const cy = y + row * 24;
    const [r, g, b] = hexToRgb(p.hex);
    doc.setFillColor(r, g, b);
    doc.setDrawColor(190, 184, 174);
    doc.rect(cx, cy, chipW, 12, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(28, 27, 25);
    doc.text(p.label, cx, cy + 16);
    doc.setFont('courier', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(95, 91, 83);
    doc.text(p.hex.toUpperCase(), cx, cy + 20);
  });

  y += 56;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(138, 113, 82);
  doc.text('LIGHTING SIMULATOR CONFIGURATION', 16, y);
  y += 5;

  const lightRows: [string, string][] = [
    ['Lighting Preset', presetInfo.name],
    ['Sun Direction / Elevation', `${Math.round(scene.lighting.sunAzimuth ?? presetInfo.sunAzimuth)}° azimuth  /  ${Math.round(scene.lighting.sunElevation ?? presetInfo.sunElevation)}° elevation`],
    ['Sunlight Intensity', `${(scene.lighting.sunIntensity ?? presetInfo.sunIntensity).toFixed(2)}×`],
    ['Ambient Fill Intensity', `${(scene.lighting.ambientIntensity ?? presetInfo.ambientIntensity).toFixed(2)}×`],
    ['Ceiling / Pendant Lights', `${(scene.lighting.ceilingLightIntensity ?? presetInfo.ceilingLightIntensity).toFixed(2)}×  /  ${(scene.lighting.pendantLightIntensity ?? presetInfo.pendantLightIntensity).toFixed(2)}×`],
    ['Spotlight Intensity', `${(scene.lighting.spotLightIntensity ?? presetInfo.spotLightIntensity).toFixed(2)}×`],
    ['Artificial Colour Temp.', `${Math.round(scene.lighting.artificialColorTemp ?? presetInfo.artificialColorTemp)} K`],
    ['White Balance Shift', `${(scene.lighting.whiteBalance ?? 0) === 0 ? 'Neutral (0)' : (scene.lighting.whiteBalance ?? 0) > 0 ? `Warm (+${Math.round((scene.lighting.whiteBalance ?? 0) * 100)}%)` : `Cool (${Math.round((scene.lighting.whiteBalance ?? 0) * 100)}%)`}`],
    ['Exposure / Render Mode', `${scene.lighting.exposure.toFixed(2)} EV  ·  ${(scene.lighting.qualityMode ?? 'high') === 'high' ? 'High Quality' : 'Draft'}`],
  ];

  lightRows.forEach(([k, v], idx) => {
    const ry = y + idx * 8.2;
    if (idx % 2 === 0) {
      doc.setFillColor(249, 247, 243);
      doc.rect(16, ry, contentW, 8.2, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(95, 91, 83);
    doc.text(k, 19, ry + 5.5);
    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(28, 27, 25);
    doc.text(v, pw - 19, ry + 5.5, { align: 'right' });
  });

  y += lightRows.length * 8.2 + 12;
  const recs = scene.recommendations?.length ? scene.recommendations : moodboard?.recommendations ?? [];
  if (recs.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(138, 113, 82);
    doc.text('DESIGN STYLE & RECOMMENDATIONS', 16, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(28, 27, 25);
    recs.slice(0, 5).forEach((rec) => {
      const lines = doc.splitTextToSize(`•  ${rec}`, contentW - 4);
      doc.text(lines, 16, y);
      y += lines.length * 4.6 + 2;
    });
  }
  drawFooter(doc, 3, totalPages, scene.name);

  // =========================================================================
  // PAGE 4: FURNITURE SCHEDULE & ESTIMATED BUDGET
  // =========================================================================
  doc.addPage();
  y = drawSectionHeading(doc, 'Schedule & Costing', 'Furniture Schedule & Budget', 20);

  // Table header helper for paginated furniture schedules
  const drawFurnitureHeader = (headerY: number): number => {
    doc.setFillColor(28, 27, 25);
    doc.rect(16, headerY, contentW, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(246, 244, 240);
    doc.text('PIECE', 19, headerY + 5.3);
    doc.text('FINISH', 78, headerY + 5.3);
    doc.text('DIMENSIONS (W×D×H)', 110, headerY + 5.3);
    doc.text('SOURCE', 152, headerY + 5.3);
    doc.text('EST. INR', pw - 19, headerY + 5.3, { align: 'right' });
    return headerY + 8;
  };

  y = drawFurnitureHeader(y);
  let schedPageNum = 4;
  let rowOnPage = 0;
  let rowLimit = ROWS_PER_FIRST_PAGE;

  visibleItems.forEach((item, idx) => {
    if (rowOnPage >= rowLimit) {
      drawFooter(doc, schedPageNum, totalPages, scene.name);
      schedPageNum += 1;
      doc.addPage();
      y = drawSectionHeading(doc, 'Schedule & Costing (Continued)', 'Furniture Schedule', 20);
      y = drawFurnitureHeader(y);
      rowOnPage = 0;
      rowLimit = ROWS_PER_CONT_PAGE;
    }

    const rowY = y + rowOnPage * 7.8;
    if (idx % 2 === 1) {
      doc.setFillColor(249, 247, 243);
      doc.rect(16, rowY, contentW, 7.8, 'F');
    }
    const hasCustom = hasCustomItemPrice(item);
    const priceInr = getItemUnitPriceInr(item);
    const dims = `${formatDimension(item.dimensions.width * item.scale, unit)} × ${formatDimension(item.dimensions.depth * item.scale, unit)} × ${formatDimension(item.dimensions.height * item.scale, unit)}`;
    const matType = item.materialOverride?.materialType;
    const finishLabel =
      matType && matType !== 'default'
        ? PBR_MATERIAL_PRESETS[matType]?.label ?? matType
        : item.category;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(28, 27, 25);
    doc.text(item.name.slice(0, 28), 19, rowY + 5.2);
    doc.text(finishLabel.slice(0, 14), 78, rowY + 5.2);
    doc.setFont('courier', 'normal');
    doc.setFontSize(6.5);
    doc.text(dims, 110, rowY + 5.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(hasCustom ? 74 : 138, hasCustom ? 90 : 113, hasCustom ? 63 : 82);
    doc.text(hasCustom ? 'User-entered' : 'Estimated', 152, rowY + 5.2);
    doc.setFont('courier', 'normal');
    doc.setTextColor(28, 27, 25);
    doc.text(`INR ${formatInrNumber(priceInr)}`, pw - 19, rowY + 5.2, { align: 'right' });
    rowOnPage += 1;
  });

  y += rowOnPage * 7.8 + 8;
  // Ensure summary box fits cleanly above disclaimer
  if (y > 192) {
    drawFooter(doc, schedPageNum, totalPages, scene.name);
    schedPageNum += 1;
    doc.addPage();
    y = drawSectionHeading(doc, 'Schedule & Costing', 'Estimated Budget Summary', 20);
  }

  // Budget Summary Box (INR)
  const sumW = 104;
  const sumX = pw - 16 - sumW;
  const sumRows: [string, string][] = [
    ['Furniture & Decor', `INR ${formatInrNumber(budget.furnitureInr)}`],
    ['Lighting Fixtures', `INR ${formatInrNumber(budget.lightingInr)}`],
    [`Flooring (${formatArea(areaSqm, unit)})`, `INR ${formatInrNumber(budget.flooringInr)}`],
    ['Wall Finishes', `INR ${formatInrNumber(budget.wallFinishInr)}`],
  ];
  if (budget.installationInr > 0) {
    sumRows.push(['Installation (12% est.)', `INR ${formatInrNumber(budget.installationInr)}`]);
  }
  if (budget.targetBudgetInr !== undefined) {
    sumRows.push(['Max Budget', `INR ${formatInrNumber(budget.targetBudgetInr)}`]);
    sumRows.push([
      `Status: ${getBudgetStatusLabel(budget.budgetStatus)}`,
      budget.remainingInr !== undefined
        ? `${budget.overBudget ? '-' : ''}INR ${formatInrNumber(Math.abs(budget.remainingInr))}`
        : '',
    ]);
  }
  const boxH = sumRows.length * 7.5 + 22;
  doc.setFillColor(246, 244, 240);
  doc.setDrawColor(224, 218, 208);
  doc.rect(sumX, y, sumW, boxH, 'FD');

  sumRows.forEach(([k, v], i) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(95, 91, 83);
    doc.text(k, sumX + 5, y + 8 + i * 7.5);
    doc.setFont('courier', 'normal');
    doc.setTextColor(28, 27, 25);
    doc.text(v, sumX + sumW - 5, y + 8 + i * 7.5, { align: 'right' });
  });

  const totY = y + sumRows.length * 7.5 + 9;
  doc.setDrawColor(200, 193, 180);
  doc.line(sumX + 5, totY - 3, sumX + sumW - 5, totY - 3);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(28, 27, 25);
  doc.text('Total Estimated', sumX + 5, totY + 3);
  doc.setFont('courier', 'bold');
  doc.text(`INR ${formatInrNumber(budget.totalInr)}`, sumX + sumW - 5, totY + 3, { align: 'right' });

  // Disclaimer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(95, 91, 83);
  const disclaimer =
    'Disclaimer: 3D images were generated using real-time WebGL PBR rasterization with ACES Filmic tone mapping (not offline ray tracing). Prices marked "Estimated" are indicative estimates in Indian Rupees (INR) calculated application-side and do not represent verified market or vendor quotes. Confirm all dimensions and clearances on site before fabrication or ordering.';
  doc.text(doc.splitTextToSize(disclaimer, contentW), 16, 254);

  drawFooter(doc, schedPageNum, totalPages, scene.name);

  // =========================================================================
  // PAGE 5 (MULTI-STOREY ONLY): FLOOR PLANS & STAIRCASE SCHEDULE
  // =========================================================================
  if (multiFloor && elevations.length > 0) {
    doc.addPage();
    let by = drawSectionHeading(
      doc,
      'Multi-Storey Documentation',
      'Building Levels & Staircase Schedule',
      20
    );

    const slab = getBuildingSlabThickness(scene);
    const maxDrawFloors = Math.min(4, elevations.length);
    const planW = (contentW - 6) / 2;
    const planH = elevations.length <= 2 ? 96 : 70;

    for (let i = 0; i < maxDrawFloors; i++) {
      const entry = elevations[i];
      const floor: BuildingFloor = entry.floor;
      const col = i % 2;
      const row = Math.floor(i / 2);
      const px = 16 + col * (planW + 6);
      const py = by + row * (planH + 14);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(28, 27, 25);
      doc.text(`L${floor.levelIndex} · ${floor.name}`, px, py);
      doc.setFont('courier', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(138, 113, 82);
      doc.text(
        `EL +${entry.baseY.toFixed(2)}m · F2F ${entry.floorToFloorHeight.toFixed(2)}m`,
        px + planW,
        py,
        { align: 'right' }
      );

      const floorDoc: SceneDocument = {
        ...scene,
        activeFloorId: floor.id,
        dimensions: floor.dimensions,
        openings: floor.openings,
        surfaces: floor.surfaces,
        items: floor.items,
      };
      drawVectorFloorPlan(doc, floorDoc, unit, px, py + 2.5, planW, planH);
    }

    const rowsUsed = Math.ceil(maxDrawFloors / 2);
    by += rowsUsed * (planH + 14) + 6;

    // Staircase Schedule Table
    const stairs = scene.staircases ?? [];
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(138, 113, 82);
    doc.text('STAIRCASE SCHEDULE', 16, by);
    by += 4;

    if (stairs.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(95, 91, 83);
      doc.text('No staircases placed in this building.', 16, by + 6);
    } else {
      doc.setFillColor(28, 27, 25);
      doc.rect(16, by, contentW, 7.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(246, 244, 240);
      doc.text('STAIR', 18.5, by + 5);
      doc.text('TYPE', 60, by + 5);
      doc.text('RISE', 82, by + 5);
      doc.text('STEPS (R×T)', 98, by + 5);
      doc.text('WIDTH', 126, by + 5);
      doc.text('MATERIAL / RAIL', 142, by + 5);
      doc.text('CHECK', pw - 18.5, by + 5, { align: 'right' });
      by += 7.5;

      stairs.slice(0, 6).forEach((st, idx) => {
        const ff = scene.floors?.find((f) => f.id === st.fromFloorId);
        const tf = scene.floors?.find((f) => f.id === st.toFloorId);
        const val = validateStaircase(st, ff, tf, slab);
        const ry = by + idx * 7.2;
        if (idx % 2 === 1) {
          doc.setFillColor(249, 247, 243);
          doc.rect(16, ry, contentW, 7.2, 'F');
        }
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(28, 27, 25);
        doc.text(st.name.slice(0, 22), 18.5, ry + 4.8);
        doc.text(st.type.replace('_', '-'), 60, ry + 4.8);
        doc.setFont('courier', 'normal');
        doc.text(`${st.totalHeight.toFixed(2)}m`, 82, ry + 4.8);
        doc.text(`${st.stepCount} (${(val.riserHeight * 100).toFixed(0)}×${(st.stepDepth * 100).toFixed(0)}cm)`, 98, ry + 4.8);
        doc.text(`${st.width.toFixed(2)}m`, 126, ry + 4.8);
        doc.setFont('helvetica', 'normal');
        doc.text(`${st.material} / ${st.railingStyle}`, 142, ry + 4.8);
        doc.setTextColor(val.valid ? 62 : 168, val.valid ? 79 : 84, val.valid ? 51 : 24);
        doc.text(val.valid ? 'OK' : `${val.warnings.length} warn`, pw - 18.5, ry + 4.8, { align: 'right' });
      });
    }

    // Conceptual Design Disclaimer
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(95, 91, 83);
    const bldgDisclaimer =
      'Conceptual Design Notice: These multi-storey layouts, floor slabs, staircase dimensions, and opening cutouts are conceptual planning studies generated for visualization and spatial exploration only. They are NOT certified structural, architectural, or construction drawings. Verify loads, slab framing, stair clearances, handrails, and local building codes with a licensed architect or structural engineer before construction.';
    doc.text(doc.splitTextToSize(bldgDisclaimer, contentW), 16, 258);

    drawFooter(doc, doc.getNumberOfPages(), doc.getNumberOfPages(), scene.name);
  }

  // Keep footer page totals consistent if an extra budget summary page was created
  const actualTotal = doc.getNumberOfPages();
  if (actualTotal !== totalPages) {
    for (let p = 1; p <= actualTotal; p++) {
      doc.setPage(p);
      const ph = doc.internal.pageSize.getHeight();
      doc.setFillColor(255, 255, 255);
      doc.rect(pw - 52, ph - 13, 38, 6, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(120, 114, 105);
      doc.text(`Page ${p} of ${actualTotal}`, pw - 16, ph - 9, { align: 'right' });
    }
  }

  const slug =
    scene.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'gruhabuddy-room';
  const fileName = `${slug}-design-report.pdf`;
  doc.save(fileName);
  return fileName;
}
