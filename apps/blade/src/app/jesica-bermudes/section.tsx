import type { ReactNode } from "react";

import { cn } from "@forge/ui";

export function Section({
  id,
  labelledBy,
  className,
  decor,
  children,
}: {
  id?: string;
  labelledBy: string;
  className?: string;
  decor?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={cn("relative", className)}
    >
      {decor}
      <div className="max-w-266 relative mx-auto px-8">{children}</div>
    </section>
  );
}
