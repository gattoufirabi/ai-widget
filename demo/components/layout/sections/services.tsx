"use client";

import React from "react";

import { Badge } from "@/components/ui/badge";
import { ProService, serviceList } from "@/@data/services";
import { CardTitle } from "@/components/ui/card";
import { CardHover, CardsHover } from "@/components/ui/extras/cards-hover";
import Icon from "@/components/icon";
import SectionContainer from "@/components/layout/section-container";
import SectionHeader from "@/components/layout/section-header";
import { RevealGroup, RevealItem } from "@/components/ui/extras/reveal";

export const ServicesSection = () => {
  const [value, setValue] = React.useState<string | null>(null);

  return (
    <SectionContainer id="solutions">
      <SectionHeader
        subTitle="Services"
        title="What Acme Does for You"
        description="Consulting, training, support and equipment: everything small and medium-sized
          businesses need to work better with digital tools."
      />
      <RevealGroup>
        <CardsHover
          className="grid w-full gap-4 sm:grid-cols-2 lg:grid-cols-3"
          value={value}
          onValueChange={setValue}>
          {serviceList.map(({ icon, title, description, pro }) => (
            <RevealItem key={title}>
              <CardHover
                value={title}
                className="data-[active=true]:border-primary/30 flex items-start gap-5">
                <div className="icon-bubble mt-1 size-10">
                  <Icon name={icon} className="size-5" />
                </div>
                <div className="flex flex-col gap-3">
                  <CardTitle className="text-2xl">
                    {title}
                    {pro === ProService.YES && (
                      <Badge className="bg-primary/15 text-primary ms-2 rounded-full px-2 align-[0.3em] font-sans text-[10px] tracking-wider">
                        PRO
                      </Badge>
                    )}
                  </CardTitle>
                  <p className="text-muted-foreground leading-relaxed">{description}</p>
                </div>
              </CardHover>
            </RevealItem>
          ))}
        </CardsHover>
      </RevealGroup>
    </SectionContainer>
  );
};
