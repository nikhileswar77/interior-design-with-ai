import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignItemToWall,
  applyCommand,
  applyCommands,
  buildSceneBudgetJson,
  calculatePlotPlan,
  clampItemToRoom,
  computeBudgetBreakdown,
  computeBudgetBreakdownInr,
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
import { buildBudgetSummaryJson, formatInr, usdToInr } from './currency';
import { computeCopilotPlanBudget, getAffordableAlternativesForPlanItem } from './copilot';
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

test('formatInr uses Indian number formatting with ₹ symbol', () => {
  assert.equal(formatInr(150000), '₹1,50,000');
  assert.equal(formatInr(50000), '₹50,000');
  assert.equal(formatInr(1234567), '₹12,34,567');
  assert.equal(formatInr(-5000), '-₹5,000');
});

test('buildBudgetSummaryJson matches exact requested INR JSON schema and calculates totals accurately', () => {
  const within = buildBudgetSummaryJson(
    [{ item: 'Study table', quantity: 1, price_inr: 4500 }],
    50000
  );
  assert.deepEqual(within, {
    currency: 'INR',
    currency_symbol: '₹',
    user_budget_inr: 50000,
    recommendations: [
      {
        item: 'Study table',
        quantity: 1,
        price_inr: 4500,
        price_type: 'estimated',
      },
    ],
    total_cost_inr: 4500,
    remaining_budget_inr: 45500,
    budget_status: 'within_budget',
  });

  const exceeded = buildBudgetSummaryJson(
    [
      { item: 'Sofa', quantity: 2, price_inr: 35000 },
      { item: 'Coffee table', quantity: 1, price_inr: 15000 },
    ],
    50000
  );
  assert.equal(exceeded.total_cost_inr, 85000);
  assert.equal(exceeded.remaining_budget_inr, -35000);
  assert.equal(exceeded.budget_status, 'budget_exceeded');
});

test('computeBudgetBreakdownInr recalculates on add, duplicate, remove, customPriceInr, and suggests alternatives', () => {
  const empty = makeBaseScene();
  const baseBudget = computeBudgetBreakdownInr(empty, 150000, false);
  assert.equal(baseBudget.currency, 'INR');
  assert.equal(baseBudget.currencySymbol, '₹');
  assert.equal(baseBudget.furnitureInr, 0);

  const withSofa = applyCommand(empty, { type: 'add_item', assetId: 'asset_sofa_l' });
  const afterAdd = computeBudgetBreakdownInr(withSofa, 150000, false);
  assert.ok(afterAdd.furnitureInr > 0);
  assert.equal(afterAdd.totalInr, afterAdd.furnitureInr + afterAdd.flooringInr + afterAdd.wallFinishInr + afterAdd.lightingInr);
  assert.equal(afterAdd.overBudget, true);
  assert.equal(afterAdd.budgetStatus, 'budget_exceeded');
  assert.ok(afterAdd.alternatives.length > 0);
  for (let i = 1; i < afterAdd.alternatives.length; i++) {
    assert.ok(afterAdd.alternatives[i - 1].savingsInr >= afterAdd.alternatives[i].savingsInr);
  }

  const sofaId = withSofa.items[0].id;
  const dupRes = duplicateSceneItem(withSofa, sofaId);
  const afterDup = computeBudgetBreakdownInr(dupRes.scene, 1500000, false);
  assert.equal(afterDup.budgetStatus, 'within_budget');
  assert.equal(afterDup.remainingInr, 1500000 - afterDup.totalInr);
  const sofaLine = afterDup.lineItems.find((li) => li.item.toLowerCase().includes('sofa'));
  assert.ok(sofaLine);
  assert.equal(sofaLine.quantity, 2);
  assert.equal(sofaLine.totalPriceInr, sofaLine.unitPriceInr * 2);

  const json = buildSceneBudgetJson(afterDup);
  assert.equal(json.currency, 'INR');
  assert.equal(json.currency_symbol, '₹');
  assert.equal(json.total_cost_inr, afterDup.totalInr);
  assert.equal(json.remaining_budget_inr, afterDup.remainingInr);

  const customScene: SceneDocument = {
    ...withSofa,
    items: withSofa.items.map((it) => ({ ...it, customPriceInr: 42000 })),
  };
  const customBudget = computeBudgetBreakdownInr(customScene, 1000000, false);
  assert.equal(customBudget.furnitureInr, 42000);

  const afterRemove = computeBudgetBreakdownInr(
    applyCommand(withSofa, { type: 'remove_item', itemId: sofaId }),
    1000000,
    false
  );
  assert.equal(afterRemove.furnitureInr, 0);
  assert.equal(afterRemove.totalInr, baseBudget.totalInr);
});

test('computeCopilotPlanBudget computes deterministic INR totals and finds cheaper alternatives', () => {
  const sofaPriceInr = usdToInr(3850);
  const planItems = [
    {
      id: 'pf_1',
      assetId: 'asset_sofa_l',
      name: 'L-Shaped Modular Sofa',
      category: 'sofas' as const,
      quantity: 2,
      estimatedPriceUsd: 3850,
      estimatedPriceInr: sofaPriceInr,
      placementNote: 'Primary seating along north wall',
    },
  ];
  const calc = computeCopilotPlanBudget(planItems, 200000);
  assert.equal(calc.estimatedTotalInr, sofaPriceInr * 2);
  assert.equal(calc.remainingBudgetInr, 200000 - sofaPriceInr * 2);
  assert.equal(calc.budgetStatus, 'budget_exceeded');
  assert.equal(calc.budgetJson.currency, 'INR');
  assert.equal(calc.budgetJson.currency_symbol, '₹');
  assert.equal(calc.budgetJson.total_cost_inr, sofaPriceInr * 2);

  const alts = getAffordableAlternativesForPlanItem(planItems[0]);
  assert.ok(alts.length > 0);
  assert.ok(alts[0].priceInr < sofaPriceInr);
  assert.equal(alts[0].savingsInr, sofaPriceInr - alts[0].priceInr);
});
