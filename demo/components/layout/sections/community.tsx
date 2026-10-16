import DiscordIcon from "@/components/icons/discord-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import SectionContainer from "@/components/layout/section-container";
import { ArrowUpRight } from "lucide-react";
import { Reveal } from "@/components/ui/extras/reveal";

export function CommunitySection() {
  return (
    <SectionContainer>
      <Reveal>
        <Card className="relative overflow-hidden py-12 md:py-16">
          <div className="bg-dots pointer-events-none absolute inset-0 mask-radial-from-0% mask-radial-to-70%" />
          <div className="bg-primary/20 pointer-events-none absolute -top-24 left-1/2 h-48 w-2/3 -translate-x-1/2 rounded-full blur-3xl" />
          <CardHeader className="relative">
            <CardTitle className="flex flex-col items-center gap-6 text-center text-4xl md:text-6xl">
              <span className="flex size-20 items-center justify-center rounded-2xl bg-[#5865f2]/10 text-[#5865f2] ring-8 ring-[#5865f2]/5">
                <DiscordIcon width={44} height={44} />
              </span>
              <div>
                Ready to join this <span className="text-gradient pe-1 italic">Community?</span>
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground relative mx-auto max-w-screen-sm text-center text-lg md:text-xl">
            <p>
              Join our vibrant Discord community! Connect, share, and grow with like-minded
              enthusiasts.
            </p>
          </CardContent>
          <CardFooter className="relative justify-center">
            <Button size="lg" className="btn-bezel" asChild>
              <a href="https://discord.com/" target="_blank" rel="noopener noreferrer">
                Click to dive in!
                <ArrowUpRight />
              </a>
            </Button>
          </CardFooter>
        </Card>
      </Reveal>
    </SectionContainer>
  );
}
