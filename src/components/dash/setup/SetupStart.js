"use client";

import { Button } from "@/components/ui/controls";
import { useSetup } from "@/components/dash/setup/useSetup";

export default function SetupStart({ flow, variant = "primary", size = "md", children, className = "" }) {
  const { start } = useSetup(flow);
  return (
    <Button variant={variant} size={size} onClick={start} className={className}>
      {children}
    </Button>
  );
}
