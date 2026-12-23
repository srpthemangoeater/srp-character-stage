/** Who is drawn over whom while someone who isn't in the stage state any more is still leaving. Pure. */

/**
 * Put everyone who is leaving back among the others, where the fewest pairs change places. What the
 * state says about their order was true for another cast, so it can't be compared with this one.
 * @param {string[]} present  who is on stage, back to front
 * @param {string[]} before   the order until now, leavers included
 * @returns {string[]} back to front
 */
export function withLeavers(present, before) {
  const was = new Map(before.map((id, i) => [id, i]));
  const order = [...present];
  for (const id of before) {
    if (order.includes(id)) continue;
    // 1 for each one who was in front of them; newcomers were nowhere
    const inFront = order.map((other) => (was.has(other) ? Math.sign(was.get(other) - was.get(id)) : 0));
    let changes = 0;
    let fewest = 0;
    let place = 0;
    inFront.forEach((side, i) => {
      changes += side;
      if (changes < fewest) [fewest, place] = [changes, i + 1];
    });
    order.splice(place, 0, id);
  }
  return order;
}
