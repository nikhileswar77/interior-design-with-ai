import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignItemToWall,
  applyCommand,
  applyCommands,
  calculatePlotPlan,
  clampItemToRoom,
  computeBudgetBreakdown,
  createCustomRoomScene,
  createHistory,
  detectItemCollisions,
  duplicateSceneItem,
  estimateSceneBudget,
  findOpenPlacementSpot,
  formatDimension,
  getWallClearances,
  pushHistory,
  redoHistory,
  snapValue,
  undoHistory,
  validateDesignCommand,
} from './sceneLogic';
import type { SceneDocument } from '../types/scene';

function makeBaseScene(): SceneDocument {
  return createCustomRoomScene({
    name: 'Test Living',
    roomType: 'living',
    width: 6,
    length: 5,
    height: 3,
    windowCount: 1,
    doorCount: 1,
    wallFinish: 'limewash_ivory',
    floorMaterial: 'european_oak',
  });
}

test('validateDesignCommand accepts valid wall, floor, and lighting edits and rejects malformed input', () => {
  const validWall = validateDesignCommand({ type: 'set_wall_color', color: '#D3C5B0', finish: 'muted_sand' });
  assert.deepEqual(validWall, { type: 'set_wall_color', color: '#D3C5B0', finish: 'muted_sand' });

  const invalidHex = validateDesignCommand({ type: 'set_wall_color', color: 'not-a-color' });
  assert.equal(invalidHex, null);

  const invalidFloor = validateDesignCommand({ type: 'set_floor_material', material: 'lava_stone' });
  assert.equal(invalidFloor, null);

  const clampedLight = validateDesignCommand({ type: 'set_lighting', brightness: 99, exposure: 0.1 });
  assert.deepEqual(clampedLight, { type: 'set_lighting', brightness: 1.6, exposure: 0.75 });
});

test('applyCommand updates wall colour, flooring, and adds furniture clamped inside room boundaries', () => {
  const base = makeBaseScene();
  const res = applyCommands(base, [
    { type: 'set_wall_color', color: '#D3C5B0', finish: 'muted_sand' },
    { type: 'set_floor_material', material: 'honed_travertine' },
    { type: 'add_item', assetId: 'asset_sofa_l', x: 100, z: -100 },
  ]);

  assert.equal(res.scene.surfaces.wallColor, '#D3C5B0');
  assert.equal(res.scene.surfaces.floorMaterial, 'honed_travertine');
  assert.equal(res.scene.items.length, 1);

  const sofa = res.scene.items[0];
  assert.ok(sofa.position.x <= base.dimensions.width / 2);
  assert.ok(sofa.position.z >= -base.dimensions.length / 2);
  assert.equal(res.summaries.length, 3);
});

test('duplicateSceneItem and remove_item mutate scene cleanly', () => {
  const added = applyCommand(makeBaseScene(), { type: 'add_item', assetId: 'asset_armchair_boucle', x: 0, z: 0 });
  const originalId = added.items[0].id;
  const dup = duplicateSceneItem(added, originalId);
  assert.equal(dup.scene.items.length, 2);
  assert.ok(dup.newId);

  const removed = applyCommand(dup.scene, { type: 'remove_item', itemId: originalId });
  assert.equal(removed.items.length, 1);
  assert.equal(removed.items[0].id, dup.newId);
});

test('clampItemToRoom keeps floor furniture grounded at y=0 and prevents wall clipping', () => {
  const base = makeBaseScene();
  const added = applyCommand(base, { type: 'add_item', assetId: 'asset_coffee_travertine', x: 0, z: 0 });
  const clamped = clampItemToRoom(
    { ...added.items[0], position: { x: 10, y: 2.5, z: -10 } },
    base.dimensions
  );
  assert.equal(clamped.position.y, 0);
  assert.ok(clamped.position.x < base.dimensions.width / 2);
  assert.ok(clamped.position.z > -base.dimensions.length / 2);
});

test('history undo and redo preserve scene snapshots accurately', () => {
  const s0 = makeBaseScene();
  const s1 = applyCommand(s0, { type: 'set_wall_color', color: '#45433E' });
  const s2 = applyCommand(s1, { type: 'set_floor_material', material: 'smoked_walnut' });

  let h = createHistory(s0);
  h = pushHistory(h, s1);
  h = pushHistory(h, s2);

  h = undoHistory(h);
  assert.equal(h.present.surfaces.floorMaterial, 'european_oak');
  assert.equal(h.present.surfaces.wallColor, '#45433E');

  h = undoHistory(h);
  assert.equal(h.present.surfaces.wallColor, s0.surfaces.wallColor);

  h = redoHistory(h);
  assert.equal(h.present.surfaces.wallColor, '#45433E');
});

test('calculatePlotPlan computes realistic areas and flags invalid setbacks', () => {
  const valid = calculatePlotPlan({
    plotWidth: 12,
    plotLength: 18,
    frontSetback: 3,
    sideSetback: 1.5,
    rearSetback: 2,
    floors: 2,
    bedrooms: 3,
    bathrooms: 3,
    includeStudy: true,
    includeDining: true,
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.plotAreaSqm, 216);
  assert.equal(valid.buildableWidth, 9);
  assert.equal(valid.buildableLength, 13);
  assert.equal(valid.groundFootprintSqm, 117);
  assert.equal(valid.totalBuiltUpSqm, 234);
  assert.ok(valid.allocations.length >= 8);

  const invalid = calculatePlotPlan({
    plotWidth: 6,
    plotLength: 8,
    frontSetback: 3,
    sideSetback: 2,
    rearSetback: 3,
    floors: 1,
    bedrooms: 2,
    bathrooms: 1,
    includeStudy: false,
    includeDining: false,
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.warning);
});

test('formatDimension and estimateSceneBudget work deterministically', () => {
  assert.equal(formatDimension(3.0, 'metric'), '3.00 m');
  assert.equal(formatDimension(3.048, 'imperial'), '10.0 ft');

  const scene = applyCommand(makeBaseScene(), { type: 'add_item', assetId: 'asset_sofa_3' });
  const breakdown = computeBudgetBreakdown(scene, 5000);
  const expectedFloor = 6 * 5 * 95;
  const expectedWalls = 2 * (6 + 5) * 3 * 18;
  assert.equal(breakdown.furnitureUsd, 2650);
  assert.equal(breakdown.flooringUsd, expectedFloor);
  assert.equal(breakdown.wallFinishUsd, expectedWalls);
  assert.equal(breakdown.totalUsd, 2650 + expectedFloor + expectedWalls);
  assert.equal(breakdown.overBudget, true);
  assert.equal(estimateSceneBudget(scene), breakdown.totalUsd);
});

test('snapValue aligns coordinates and angles to requested step', () => {
  assert.equal(snapValue(1.37, 0.25), 1.25);
  assert.equal(snapValue(1.39, 0.25), 1.5);
  assert.equal(snapValue(-0.63, 0.25), -0.75);
});

test('detectItemCollisions flags overlapping furniture and ignores rugs', () => {
  let scene = makeBaseScene();
  scene = applyCommand(scene, { type: 'add_item', assetId: 'asset_rug', x: 0, z: 0 });
  scene = applyCommand(scene, { type: 'add_item', assetId: 'asset_sofa_3', x: 0, z: 0 });
  assert.equal(detectItemCollisions(scene).pairs.length, 0);

  scene = applyCommand(scene, { type: 'add_item', assetId: 'asset_coffee_travertine', x: 0.1, z: 0.1 });
  const hits = detectItemCollisions(scene);
  assert.equal(hits.pairs.length, 1);
  assert.equal(hits.collidingIds.length, 2);

  // Hidden items must be ignored by collision detection
  const withHidden = {
    ...scene,
    items: scene.items.map((item, idx) => (idx === scene.items.length - 1 ? { ...item, hidden: true } : item)),
  };
  assert.equal(detectItemCollisions(withHidden).pairs.length, 0);
});

test('findOpenPlacementSpot avoids existing floor furniture', () => {
  let scene = makeBaseScene();
  scene = applyCommand(scene, { type: 'add_item', assetId: 'asset_sofa_3', x: 0, z: 0 });
  const spot = findOpenPlacementSpot(scene, 'asset_armchair_boucle');
  const distFromCenter = Math.hypot(spot.x, spot.z);
  assert.ok(distFromCenter > 0.5, `Expected non-overlapping spot away from (0,0), got (${spot.x}, ${spot.z})`);
});

test('alignItemToWall and getWallClearances compute accurate bounds and clearances', () => {
  const base = makeBaseScene();
  const added = applyCommand(base, { type: 'add_item', assetId: 'asset_coffee_travertine', x: 0, z: 0 });
  const table = added.items[0];

  const northAligned = alignItemToWall(table, base.dimensions, 'north');
  const nClear = getWallClearances(northAligned, base.dimensions);
  assert.ok(nClear.north <= 0.12 && nClear.north >= 0);
  assert.ok(nClear.south > 1.5);

  const westAligned = alignItemToWall(table, base.dimensions, 'west');
  const wClear = getWallClearances(westAligned, base.dimensions);
  assert.ok(wClear.west <= 0.12 && wClear.west >= 0);

  const centered = alignItemToWall(westAligned, base.dimensions, 'center');
  assert.equal(centered.position.x, 0);
  assert.equal(centered.position.z, 0);
});

test('computeBudgetBreakdown honors customPriceUsd and 12% installation toggle', () => {
  const base = applyCommand(makeBaseScene(), { type: 'add_item', assetId: 'asset_sofa_3' });
  const customScene: SceneDocument = {
    ...base,
    items: base.items.map((item) => ({ ...item, customPriceUsd: 3000 })),
  };
  const withoutInstall = computeBudgetBreakdown(customScene, undefined, false);
  const withInstall = computeBudgetBreakdown(customScene, undefined, true);
  assert.equal(withoutInstall.furnitureUsd, 3000);
  assert.equal(withoutInstall.installationUsd, 0);
  assert.equal(withInstall.installationUsd, Math.round(withoutInstall.totalUsd * 0.12));
  assert.equal(withInstall.totalUsd, withoutInstall.totalUsd + withInstall.installationUsd);
});

