const WEIGHTS = Object.freeze({ movedAffected: 10, movedUnaffected: 35, dayChange: 4, slotChange: 2, roomChange: 1, studentGap: 3 });

export function scoreScenario(originalEntries, candidateEntries, affectedIds, catalog) {
  const original = new Map(originalEntries.map(entry => [entry.id, entry]));
  const affected = new Set(affectedIds);
  const changes = [];
  let cost = 0;

  for (const next of candidateEntries) {
    const before = original.get(next.id);
    if (!before) continue;
    const changed = before.day !== next.day || before.slotId !== next.slotId ||
      before.roomId !== next.roomId || before.facultyId !== next.facultyId;
    if (!changed) continue;

    const reasons = [];
    let itemCost = affected.has(next.id) ? WEIGHTS.movedAffected : WEIGHTS.movedUnaffected;
    if (before.day !== next.day) { itemCost += WEIGHTS.dayChange; reasons.push("day changed"); }
    if (before.slotId !== next.slotId) { itemCost += WEIGHTS.slotChange; reasons.push("time slot changed"); }
    if (before.roomId !== next.roomId) { itemCost += WEIGHTS.roomChange; reasons.push("room changed"); }
    if (before.facultyId !== next.facultyId) reasons.push("faculty changed");
    changes.push({ entryId: next.id, affectedByScenario: affected.has(next.id), reasons, cost: itemCost });
    cost += itemCost;
  }

  const gaps = countSectionGaps(candidateEntries, catalog.slots);
  const gapPenalty = gaps * WEIGHTS.studentGap;
  return {
    totalCost: cost + gapPenalty,
    changeCost: cost,
    gapPenalty,
    gapCount: gaps,
    weights: WEIGHTS,
    changes
  };
}

export function countSectionGaps(entries, slots) {
  const slotOrder = new Map(slots.filter(slot => !slot.isBreak).map(slot => [slot.id, slot.order]));
  const groups = new Map();
  for (const entry of entries) {
    const key = `${entry.sectionId}|${entry.day}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(slotOrder.get(entry.slotId));
  }
  let gaps = 0;
  for (const orders of groups.values()) {
    const valid = orders.filter(Number.isFinite).sort((a, b) => a - b);
    for (let i = 1; i < valid.length; i++) gaps += Math.max(0, valid[i] - valid[i - 1] - 1);
  }
  return gaps;
}
