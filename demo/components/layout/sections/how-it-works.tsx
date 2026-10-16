"use client";

import React from "react";
import { motion, useReducedMotion } from "motion/react";
import { Plug, Rocket, ScanSearch } from "lucide-react";

import SectionContainer from "@/components/layout/section-container";
import SectionHeader from "@/components/layout/section-header";
import { RevealGroup, RevealItem, VIEWPORT } from "@/components/ui/extras/reveal";

const steps = [
  {
    icon: Plug,
    title: "Connect your site",
    description: "Add one snippet or install our plugin. Cosmic is ready in under five minutes."
  },
  {
    icon: ScanSearch,
    title: "Let AI analyze",
    description: "Our models audit speed, SEO and user behavior to find what holds you back."
  },
  {
    icon: Rocket,
    title: "Watch it grow",
    description: "Improvements roll out automatically while you track the results live."
  }
];

const CONNECTOR_PATH = "M0,25 C60,5 140,45 200,25";

/** Dashed curve that draws itself in: a solid path animates inside a mask over the dashes. */
function Connector({ delay }: { delay: number }) {
  const reduced = useReducedMotion();
  const maskId = `connector-${React.useId().replace(/[^a-zA-Z0-9]/g, "")}`;

  return (
    <svg
      className="text-primary/40 absolute top-10 left-[calc(50%+3.5rem)] h-[50px] w-[calc(100%-7rem)] -translate-y-1/2"
      viewBox="0 0 200 50"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true">
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="50">
          <motion.path
            d={CONNECTOR_PATH}
            stroke="white"
            strokeWidth="4"
            initial={{ pathLength: reduced ? 1 : 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={VIEWPORT}
            transition={{ duration: 0.9, delay, ease: "easeInOut" }}
          />
        </mask>
      </defs>
      <path
        d={CONNECTOR_PATH}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="6 4"
        mask={`url(#${maskId})`}
      />
    </svg>
  );
}

export const HowItWorksSection = () => {
  return (
    <SectionContainer id="how-it-works">
      <SectionHeader
        subTitle="How it works"
        title="From setup to results in three steps"
        description="A smooth three-step process to put AI to work on your website, no developers required."
      />

      <div className="mx-auto max-w-5xl">
        {/* Mobile: vertical stacked steps */}
        <RevealGroup className="flex flex-col gap-0 md:hidden">
          {steps.map((step, index) => (
            <RevealItem key={step.title} className="flex gap-5">
              <div className="flex flex-col items-center">
                <div className="border-primary/40 bg-background flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-[1.5px] border-dashed">
                  <step.icon className="text-primary h-6 w-6" strokeWidth={1.5} />
                </div>
                {index < steps.length - 1 && (
                  <motion.div
                    className="border-primary/40 my-1 w-px flex-1 origin-top border-l-[1.5px] border-dashed"
                    initial={{ scaleY: 0 }}
                    whileInView={{ scaleY: 1 }}
                    viewport={VIEWPORT}
                    transition={{ duration: 0.8, delay: 0.3 + index * 0.3, ease: "easeInOut" }}
                  />
                )}
              </div>
              <div className="pt-2 pb-8">
                <h3 className="text-foreground mb-1.5 text-2xl">{step.title}</h3>
                <p className="text-muted-foreground leading-relaxed">{step.description}</p>
              </div>
            </RevealItem>
          ))}
        </RevealGroup>

        {/* Desktop: horizontal layout with curved connectors */}
        <RevealGroup stagger={0.15} className="hidden grid-cols-3 md:grid">
          {steps.map((step, index) => (
            <RevealItem
              key={step.title}
              className="relative flex flex-col items-center px-4 text-center">
              <div className="bg-background border-primary/40 relative z-10 mb-8 flex h-20 w-20 items-center justify-center rounded-full border-[1.5px] border-dashed">
                <step.icon className="text-primary h-7 w-7" strokeWidth={1.5} />
              </div>
              {index < steps.length - 1 && <Connector delay={0.5 + index * 0.6} />}
              <h3 className="text-foreground mb-2 text-2xl">{step.title}</h3>
              <p className="text-muted-foreground mx-auto max-w-[240px] leading-relaxed text-balance">
                {step.description}
              </p>
            </RevealItem>
          ))}
        </RevealGroup>
      </div>
    </SectionContainer>
  );
};
