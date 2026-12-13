export function serialiseGoal(goal, progress) {
  return {
    id: goal.id,
    title: goal.title,
    targetAmount: Number(goal.targetAmount),
    currency: goal.currency,
    deadline: goal.deadline ? new Date(goal.deadline).toISOString() : null,
    startsAt: new Date(goal.startsAt).toISOString(),
    buttonIds: [...(goal.buttonIds ?? [])],
    guildProductIds: [...(goal.guildProductIds ?? [])],
    overlayToken: goal.overlayToken,
    createdAt: new Date(goal.createdAt).toISOString(),
    progress,
  };
}
