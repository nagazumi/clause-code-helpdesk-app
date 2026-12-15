import type { TicketStatus } from "@/generated/prisma/client";
import { cn } from "@/lib/utils";

// 受付 → 対応中 → 解決 の3段階。順番に進むものなので、番号付きのリストで表す
const STEPS = ["受付", "対応中", "解決"] as const;

function currentStep(status: TicketStatus): number {
  if (status === "NEW") return 0;
  if (status === "RESOLVED") return 2;
  return 1; // IN_PROGRESS / ON_HOLD
}

export function TicketProgress({ status }: { status: TicketStatus }) {
  const current = currentStep(status);
  return (
    <ol className="grid grid-cols-3 gap-1.5" aria-label="対応状況">
      {STEPS.map((label, index) => (
        <li
          key={label}
          aria-current={index === current ? "step" : undefined}
          className={cn(
            "border-t-4 pt-1 text-center text-xs",
            index <= current ? "border-primary" : "border-border",
            index === current ? "font-semibold text-foreground" : "text-muted-foreground",
          )}
        >
          {index === 1 && status === "ON_HOLD" ? "保留中" : label}
        </li>
      ))}
    </ol>
  );
}
