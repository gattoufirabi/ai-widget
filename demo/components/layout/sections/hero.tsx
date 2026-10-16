import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CheckIcon, ChevronRight, Star } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { BackgroundBeamsWithCollision } from "@/components/ui/extras/background-beams-with-collision";
import { Reveal, RevealGroup, RevealItem } from "@/components/ui/extras/reveal";

const avatars = [
  "https://i.pravatar.cc/96?img=30",
  "https://i.pravatar.cc/96?img=48",
  "https://i.pravatar.cc/96?img=49",
  "https://i.pravatar.cc/96?img=17"
];

export const HeroSection = () => {
  return (
    <section className="relative container w-full">
      {/* dotted backdrop */}
      <div className="bg-dots pointer-events-none absolute inset-x-0 -top-24 -z-10 h-[38rem] mask-radial-from-10% mask-radial-to-70% mask-radial-at-top" />

      <div className="mx-auto grid place-items-center py-16 pb-8 md:py-28 md:pb-14">
        <BackgroundBeamsWithCollision>
          <RevealGroup stagger={0.1} className="space-y-8 pb-8 text-center lg:pb-20">
            <RevealItem>
              <Link
                href="#features"
                className="group bg-muted/80 hover:border-primary/40 inline-flex items-center gap-2 rounded-full border py-1 ps-1 pe-3 text-sm backdrop-blur-sm transition-colors">
                <Badge className="rounded-full px-2.5">New</Badge>
                <span>Demo site: fictional content</span>
                <ArrowRight className="text-muted-foreground size-3.5 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </RevealItem>

            <RevealItem>
              <h1 className="mx-auto max-w-4xl text-5xl leading-[1] md:text-7xl lg:text-[5.5rem]">
                Consulting, training and{" "}
                <span className="text-gradient pe-2 italic">support</span>
              </h1>
            </RevealItem>

            <RevealItem>
              <p className="text-muted-foreground mx-auto max-w-(--breakpoint-sm) text-lg leading-relaxed md:text-xl">
                Since 2009, Acme helps small and medium-sized businesses digitalize their processes
                with expert consulting, hands-on training and reliable technical support.
              </p>
            </RevealItem>

            <RevealItem className="mt-8 flex flex-col justify-center gap-4 md:flex-row!">
              <Button className="btn-bezel h-12 px-10 text-base" asChild>
                <Link href="/contact">
                  Request a quote
                  <ChevronRight />
                </Link>
              </Button>
              <Button variant="outline" className="h-12 px-10 text-base" asChild>
                <Link href="/services">Our services</Link>
              </Button>
            </RevealItem>

            <RevealItem className="text-muted-foreground flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm md:gap-x-6">
              {["Free first meeting", "Certified trainers", "Reply within 2 days"].map((item) => (
                <div key={item} className="flex items-center gap-1.5">
                  <CheckIcon className="text-primary size-4" />
                  <span>{item}</span>
                </div>
              ))}
            </RevealItem>

            {/* social proof */}
            <RevealItem className="flex flex-col items-center justify-center gap-3 sm:flex-row">
              <div className="flex -space-x-3">
                {avatars.map((src, i) => (
                  <Avatar key={src} className="ring-background size-9 ring-2">
                    <AvatarImage src={src} alt={`Customer ${i + 1}`} />
                    <AvatarFallback>C{i + 1}</AvatarFallback>
                  </Avatar>
                ))}
              </div>
              <div className="text-center sm:text-start">
                <div className="flex justify-center gap-0.5 sm:justify-start">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} className="fill-primary text-primary size-3.5" />
                  ))}
                </div>
                <p className="text-muted-foreground text-sm">
                  Loved by <span className="text-foreground font-semibold">2,000+</span> teams
                </p>
              </div>
            </RevealItem>
          </RevealGroup>
        </BackgroundBeamsWithCollision>

        <Reveal delay={0.5} y={48} className="group relative w-full">
          {/* blur effect */}
          <div className="bg-primary/35 absolute top-2 left-1/2 mx-auto h-24 w-[80%] -translate-x-1/2 transform rounded-full blur-3xl lg:-top-6 lg:h-64" />

          <div className="bg-background/40 relative rounded-2xl border mask-b-from-30% mask-b-to-95% p-1.5 backdrop-blur-sm md:p-2">
            <Image
              width={1332}
              height={813}
              className="w-full rounded-xl border dark:hidden"
              src="/hero-image-light.png"
              alt="Cosmic dashboard preview"
              priority
              unoptimized
            />
            <Image
              width={1331}
              height={810}
              className="hidden w-full rounded-xl border dark:block"
              src="/hero-image-dark.png"
              alt="Cosmic dashboard preview"
              priority
              unoptimized
            />
          </div>
        </Reveal>
      </div>
    </section>
  );
};
