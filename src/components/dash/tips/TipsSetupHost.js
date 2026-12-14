"use client";

import TipsSetup from "@/components/dash/setup/TipsSetup";
import GoalSetup from "@/components/dash/setup/GoalSetup";
import { useSetup } from "@/components/dash/setup/useSetup";

export default function TipsSetupHost({ places, products, ownerName, alertToken, origin, stripeReady, defaultCurrency }) {
  const tips = useSetup("tips");
  const goal = useSetup("goal");
  const tipProducts = [
    ...products.buttons.map((product) => ({ ...product, kind: "website" })),
    ...products.guildProducts.map((product) => ({ ...product, kind: "discord" })),
  ].filter((product) => product.tip);
  const nothingToLink = products.buttons.length + products.guildProducts.length === 0;
  const showTips = tips.open || (goal.open && nothingToLink);

  return (
    <>
      {showTips && (
        <TipsSetup
          places={places}
          ownerName={ownerName}
          alertToken={alertToken}
          origin={origin}
          stripeReady={stripeReady}
          tipProducts={tipProducts}
          defaultCurrency={defaultCurrency}
          onClose={tips.open ? tips.close : goal.close}
        />
      )}
      {goal.open && !showTips && <GoalSetup products={products} origin={origin} onClose={goal.close} />}
    </>
  );
}
