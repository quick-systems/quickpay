import { PlanLimitError, featureCheck } from "@/lib/plan-features";
import { newProChanges, readGoalLook } from "@/lib/overlay-settings";

// The custom overlay look (layout, custom colors, message templates, sounds, goal labels) is the Pro "branding"
// feature. Saving is checked here, on the server. What a seller stored before a downgrade is kept and may be
// saved again unchanged or reset; only setting something new is refused.

function refusal(seller) {
  const check = featureCheck(seller, "branding");
  if (check.allowed) return null;
  const plan = check.upgrade?.name ?? "Pro";
  return new PlanLimitError(`Custom overlay looks come with the ${plan} plan. Reset them to the default look, or upgrade.`, {
    code: "plan_feature",
    upgrade: check.upgrade,
  });
}

/** A PlanLimitError when saving these overlay settings needs a plan the seller does not have, otherwise null. */
export function overlaySaveRefusal(seller, next, current) {
  return newProChanges(next, current).length ? refusal(seller) : null;
}

/** The same for a goal's look: null (no look) and the look already stored are always allowed. */
export function goalLookRefusal(seller, next, current) {
  if (!next) return null;
  if (JSON.stringify(next) === JSON.stringify(readGoalLook(current))) return null;
  return refusal(seller);
}
