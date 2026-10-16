import React from "react";
import Image from "next/image";
import Link from "next/link";

import { teamList } from "@/@data/teams";
import GithubIcon from "@/components/icons/github-icon";
import LinkedInIcon from "@/components/icons/linkedin-icon";
import XIcon from "@/components/icons/x-icon";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardFooter,
  CardDescription
} from "@/components/ui/card";
import SectionContainer from "@/components/layout/section-container";
import SectionHeader from "@/components/layout/section-header";
import { Badge } from "@/components/ui/badge";
import { RevealGroup, RevealItem } from "@/components/ui/extras/reveal";

export function TeamSection() {
  const socialIcon = (socialName: string) => {
    switch (socialName) {
      case "LinkedIn":
        return <LinkedInIcon />;
      case "Github":
        return <GithubIcon />;
      case "X":
        return <XIcon />;
    }
  };

  return (
    <SectionContainer id="team">
      <SectionHeader
        subTitle="Team"
        title="Meet the Acme Team"
        description="45 people across three departments: Consulting, Training and Support."
      />
      <RevealGroup className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
        {teamList.map(({ imageUrl, firstName, lastName, positions, socialNetworks }, index) => (
          <RevealItem key={index} className="h-full">
            <Card className="bg-muted group/hoverimg hover:border-primary/30 flex h-full flex-col gap-4 overflow-hidden pt-0 pb-4 transition-colors sm:gap-6 sm:pb-6">
              <figure className="relative overflow-hidden">
                <Image
                  src={imageUrl}
                  width={300}
                  height={300}
                  className="aspect-square w-full object-cover saturate-0 transition-all duration-500 ease-out group-hover/hoverimg:scale-[1.05] group-hover/hoverimg:saturate-100"
                  alt={`${firstName} ${lastName}`}
                  unoptimized
                />
                <div className="from-muted pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-linear-to-t to-transparent" />
              </figure>
              <CardHeader className="gap-1 px-4 sm:px-6">
                <CardTitle className="text-xl sm:text-2xl">
                  {firstName}
                  <span className="text-primary ml-1">{lastName}</span>
                </CardTitle>
                <CardDescription className="text-xs leading-relaxed sm:text-sm">
                  {positions.join(" · ")}
                </CardDescription>
              </CardHeader>

              <CardFooter className="mt-auto gap-2 px-4 sm:px-6">
                {socialNetworks.map(({ name, url }, index) => (
                  <Link
                    key={index}
                    href={url}
                    target="_blank"
                    aria-label={`${firstName} on ${name}`}
                    className="bg-background hover:border-primary/40 hover:text-primary flex size-9 items-center justify-center rounded-lg border transition-colors [&_svg]:size-4">
                    {socialIcon(name)}
                  </Link>
                ))}
              </CardFooter>
            </Card>
          </RevealItem>
        ))}
      </RevealGroup>
    </SectionContainer>
  );
}
