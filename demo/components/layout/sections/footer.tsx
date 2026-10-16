import Link from "next/link";
import { DribbbleIcon, FacebookIcon, LinkedinIcon, Twitter } from "lucide-react";

import { Button } from "@/components/ui/button";
import Logo from "@/components/layout/logo";
import { Reveal } from "@/components/ui/extras/reveal";

const footerLinks = [
  { title: "Contact", links: ["Github", "Twitter", "Instagram"] },
  { title: "Platforms", links: ["iOS", "Android", "Web"] },
  { title: "Help", links: ["Contact Us", "FAQ", "Feedback"] },
  { title: "Socials", links: ["Twitch", "Discord", "Dribbble"] }
];

const socials = [
  { label: "Facebook", icon: FacebookIcon },
  { label: "Twitter", icon: Twitter },
  { label: "Dribbble", icon: DribbbleIcon },
  { label: "LinkedIn", icon: LinkedinIcon }
];

export const FooterSection = () => {
  return (
    <footer id="footer" className="container space-y-4 pb-4 lg:pb-8">
      <Reveal className="bg-muted relative overflow-hidden rounded-2xl border p-8 md:p-10">
        <div className="bg-primary/10 pointer-events-none absolute -bottom-24 -left-24 size-72 rounded-full blur-3xl" />
        <div className="relative grid grid-cols-2 gap-x-12 gap-y-8 md:grid-cols-4 xl:grid-cols-6">
          <div className="col-span-full space-y-4 xl:col-span-2">
            <Logo />
            <p className="text-muted-foreground max-w-sm text-sm leading-relaxed">
              Meet our AI-powered SaaS solution to lighten your workload, increase efficiency and
              make more accurate decisions.
            </p>
          </div>

          {footerLinks.map(({ title, links }) => (
            <div key={title} className="flex flex-col gap-2">
              <h3 className="mb-1 font-sans text-sm font-semibold">{title}</h3>
              {links.map((link) => (
                <div key={link}>
                  <Link
                    href="#"
                    className="text-muted-foreground hover:text-foreground text-sm transition-colors">
                    {link}
                  </Link>
                </div>
              ))}
            </div>
          ))}
        </div>
      </Reveal>
      <div className="flex flex-col items-center justify-between gap-4 px-2 sm:flex-row!">
        <div className="text-muted-foreground flex items-center justify-center gap-1 text-sm sm:justify-start">
          <span>&copy; {new Date().getFullYear()}</span>
          <span>|</span>
          <Button variant="link" className="h-auto p-0" asChild>
            <Link target="_blank" href="https://shadcnuikit.com/">
              Shadcn UI Kit
            </Link>
          </Button>
          .
        </div>
        <div className="flex items-center justify-center gap-1">
          {socials.map(({ label, icon: SocialIcon }) => (
            <Button
              key={label}
              size="icon"
              variant="ghost"
              className="text-muted-foreground hover:text-primary"
              asChild>
              <Link href="#" aria-label={label}>
                <SocialIcon />
              </Link>
            </Button>
          ))}
        </div>
      </div>
    </footer>
  );
};
