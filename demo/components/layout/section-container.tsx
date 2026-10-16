import React from "react";
import { cn } from "@/lib/utils";

interface Props {
  children: React.ReactNode;
  id?: string;
  className?: string;
}

export default function SectionContainer({ children, id, className }: Props) {
  return (
    <section id={id} className={cn("scroll-mt-28 pb-24 sm:pb-32 lg:pb-44", className)}>
      <div className="container">{children}</div>
    </section>
  );
}
