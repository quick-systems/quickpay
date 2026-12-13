import Link from "next/link";

import IncomeWarning from "@/components/admin/IncomeWarning";
import { buttonClass } from "@/components/ui/styles";
import { currentQuarter } from "@/lib/income";
import { loadIncome } from "@/lib/income-data";

// The current quarter's limit warning for the admin home; silent below 80% or when Stripe does not answer.
export default async function IncomeAlert() {
  let summary;
  try {
    ({ summary } = await loadIncome({ quarter: currentQuarter() }));
  } catch (error) {
    console.error("income alert could not be read:", error?.code ?? error?.message ?? error);
    return null;
  }
  return (
    <IncomeWarning
      summary={summary}
      action={
        <Link href="/admin/income" className={buttonClass("secondary", "sm")}>
          Open income
        </Link>
      }
    />
  );
}
