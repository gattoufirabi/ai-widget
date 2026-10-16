"use client";

import Image from "next/image";
import { ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/ui/extras/reveal";

export function PricingCtaSection() {
  return (
    <div className="pt-10 lg:pt-20">
      <Reveal className="from-muted to-primary/10 relative flex flex-col justify-between gap-4 overflow-hidden rounded-2xl border bg-gradient-to-br lg:flex-row! lg:gap-10">
        <div className="bg-dots pointer-events-none absolute inset-0 mask-r-from-0% mask-r-to-50%" />
        <Reveal
          delay={0.2}
          className="relative flex max-w-lg flex-col gap-6 py-4 ps-4 pe-4 md:py-10 md:ps-10 md:pe-0">
          <h2 className="text-3xl leading-tight md:text-4xl">Not sure which plan you need?</h2>
          <p className="text-muted-foreground md:text-lg">
            Book a free 30-minute meeting with a Acme consultant and get a recommendation for your
            business.
          </p>
          <div className="flex flex-col gap-4 sm:flex-row!">
            <Button variant="outline">Schedule a Demo</Button>
            <Button className="btn-bezel">
              Start Free Trial
              <ChevronRight />
            </Button>
          </div>
        </Reveal>
        <figure className="relative h-75 w-full lg:mt-10">
          <Image
            fill
            className="border-t object-cover object-left-top lg:rounded-tl-xl lg:border-l dark:hidden"
            src="/hero-image-light.png"
            alt="Cosmic dashboard preview"
            unoptimized
          />
          <Image
            fill
            className="hidden border-t object-cover object-left-top lg:rounded-tl-xl lg:border-l dark:block"
            src="/hero-image-dark.png"
            alt="Cosmic dashboard preview"
            unoptimized
          />
        </figure>
      </Reveal>
    </div>
  );
}
