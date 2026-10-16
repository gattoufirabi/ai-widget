"use client";

import React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight } from "lucide-react";

import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ChatGPT,
  Claude,
  Gemini,
  Grok,
  KlingAI,
  Lovable
} from "@/components/icons/integration-logos";
import SectionContainer from "@/components/layout/section-container";
import SectionHeader from "@/components/layout/section-header";
import { Reveal } from "@/components/ui/extras/reveal";

const APPS = [
  { name: "Lovable", logo: <Lovable /> },
  { name: "ChatGPT", logo: <ChatGPT /> },
  { name: "Gemini", logo: <Gemini /> },
  { name: "Grok", logo: <Grok /> },
  { name: "Claude", logo: <Claude /> },
  { name: "Kling AI", logo: <KlingAI /> }
] as const;

function IntegrationsColumn(props: {
  reverse?: boolean;
  className?: string;
  apps: readonly (typeof APPS)[number][];
  duration?: number;
}) {
  const reduced = useReducedMotion();
  const orderedApps = props.reverse ? [...props.apps].reverse() : props.apps;
  return (
    <div className={cn(props.reverse && "flex flex-col justify-end", props.className)}>
      <motion.div
        animate={reduced ? undefined : { translateY: props.reverse ? "50%" : "-50%" }}
        transition={{
          duration: props.duration ?? 30,
          repeat: Infinity,
          ease: "linear",
          repeatType: "loop"
        }}
        className={cn("flex flex-col gap-4 pb-4", props.reverse && "mb-35")}>
        {[
          ...new Array(2).fill(0).map((_, index) => (
            <React.Fragment key={index}>
              {orderedApps.map(({ name, logo }) => (
                <Card key={`${index}-${name}`} className="bg-muted w-40 shadow-none">
                  <CardContent className="flex flex-col items-center justify-center gap-3">
                    <div className="shrink-0 *:size-12 [&_svg]:size-12">{logo}</div>
                    <span className="font-semibold">{name}</span>
                  </CardContent>
                </Card>
              ))}
            </React.Fragment>
          ))
        ]}
      </motion.div>
    </div>
  );
}

export const IntegrationsSection = () => {
  return (
    <SectionContainer id="integrations">
      <div className="grid gap-12 lg:grid-cols-[1fr_1.2fr] lg:items-center">
        <div className="mx-auto flex max-w-2xl flex-col items-center justify-center lg:items-start">
          <SectionHeader
            className="mb-6 text-center lg:mb-8 lg:text-start"
            subTitle="Integrations"
            title="Works with the AI tools you already love"
            description="Bring your favorite models into Cosmic. Connect them in a click and let them power your content, insights and automations."
          />
          <Reveal delay={0.3}>
            <Button variant="outline" className="w-fit" asChild>
              <Link href="#">
                Browse All Apps
                <ArrowRight />
              </Link>
            </Button>
          </Reveal>
        </div>

        <Reveal
          delay={0.2}
          className="flex max-h-[440px] justify-center gap-4 overflow-hidden mask-[linear-gradient(to_bottom,transparent,black_25%,black_75%,transparent)]">
          <IntegrationsColumn apps={APPS} />
          <IntegrationsColumn apps={APPS} reverse />
        </Reveal>
      </div>
    </SectionContainer>
  );
};
