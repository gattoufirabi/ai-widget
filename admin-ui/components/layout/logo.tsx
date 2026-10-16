import { SparklesIcon } from "lucide-react";

export default function Logo() {
  return (
    <span className="bg-primary text-primary-foreground me-1 flex size-8 shrink-0 items-center justify-center rounded-md transition-all group-data-collapsible:size-6 group-data-[collapsible=icon]:size-8">
      <SparklesIcon className="size-4" aria-hidden="true" />
    </span>
  );
}
