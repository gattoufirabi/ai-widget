"use client";

import React from "react";

import { featureList } from "@/@data/features";
import { CardTitle } from "@/components/ui/card";
import Icon from "@/components/icon";
import { CardHover, CardsHover } from "@/components/ui/extras/cards-hover";
import SectionContainer from "@/components/layout/section-container";
import SectionHeader from "@/components/layout/section-header";
import { RevealGroup, RevealItem } from "@/components/ui/extras/reveal";

const stats = [
  { value: "99.9%", label: "Uptime SLA" },
  { value: "3.2x", label: "Faster page loads" },
  { value: "+48%", label: "Organic traffic" },
  { value: "24/7", label: "AI monitoring" }
];

export const FeaturesSection = () => {
  const [value, setValue] = React.useState<string | null>(null);

  return (
    <SectionContainer id="features">
      <SectionHeader
        subTitle="Training catalog"
        title="Training Topics"
        description="Our most requested training sessions. Every program can be adapted to your teams."
      />
      <RevealGroup>
        <CardsHover
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          value={value}
          onValueChange={setValue}>
          {featureList.map((card) => (
            <RevealItem key={card.icon}>
              <CardHover
                value={card.icon}
                className="data-[active=true]:border-primary/30 flex flex-col items-start gap-6">
                <div className="icon-bubble size-10">
                  <Icon name={card.icon} className="size-5" />
                </div>
                <div className="space-y-3">
                  <CardTitle className="text-2xl">{card.title}</CardTitle>
                  <p className="text-muted-foreground leading-relaxed font-normal">
                    {card.description}
                  </p>
                </div>
              </CardHover>
            </RevealItem>
          ))}
        </CardsHover>
      </RevealGroup>

      <RevealGroup>
        <dl className="bg-border mt-10 grid grid-cols-2 gap-px overflow-hidden rounded-xl border md:grid-cols-4 lg:mt-16">
          {stats.map(({ value, label }) => (
            <RevealItem
              key={label}
              y={16}
              className="bg-muted flex flex-col items-center gap-1 p-6 text-center lg:p-8">
              <dt className="text-muted-foreground order-2 text-sm">{label}</dt>
              <dd className="text-gradient font-heading order-1 pe-1 text-4xl lg:text-5xl">
                {value}
              </dd>
            </RevealItem>
          ))}
        </dl>
      </RevealGroup>
    </SectionContainer>
  );
};
