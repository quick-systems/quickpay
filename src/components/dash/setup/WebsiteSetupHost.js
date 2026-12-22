"use client";

import DiscountSetup from "@/components/dash/setup/DiscountSetup";
import EmbedSetup from "@/components/dash/setup/EmbedSetup";
import ProductPageSetup from "@/components/dash/setup/ProductPageSetup";
import { useSetup } from "@/components/dash/setup/useSetup";

// Opens the website setup flows from ?setup=page, ?setup=embed or, on one website, ?setup=discount.
export default function WebsiteSetupHost({ places, ownerName, origin, stripeReady, defaultCurrency, website = null }) {
  const page = useSetup("page");
  const embed = useSetup("embed");
  const discount = useSetup("discount");
  const embedOpen = embed.open && !page.open && !(website?.linkOnly ?? false);
  const discountOpen = discount.open && website && !page.open && !embedOpen;
  const current = website ? places.websites.find((item) => item.id === website.id) : null;

  return (
    <>
      {page.open && (
        <ProductPageSetup
          places={places}
          ownerName={ownerName}
          origin={origin}
          stripeReady={stripeReady}
          defaultCurrency={defaultCurrency}
          websiteId={website?.id ?? null}
          onClose={page.close}
        />
      )}
      {embedOpen && (
        <EmbedSetup places={places} origin={origin} stripeReady={stripeReady} defaultCurrency={defaultCurrency} websiteId={website?.id ?? null} onClose={embed.close} />
      )}
      {discountOpen && (
        <DiscountSetup
          place={{ kind: "website", id: website.id, name: current?.label ?? website.label, currency: current?.currency ?? defaultCurrency, buttons: current?.buttons ?? [], promotions: places.promotions }}
          onClose={discount.close}
        />
      )}
    </>
  );
}
