import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import SectionContainer from "@/components/layout/section-container";
import SectionHeader from "@/components/layout/section-header";
import { Reveal } from "@/components/ui/extras/reveal";

export function NewsletterSection() {
  return (
    <SectionContainer>
      <Reveal className="from-muted to-primary/10 relative overflow-hidden rounded-2xl border bg-linear-to-br px-6 py-14 lg:py-20">
        <div className="bg-dots pointer-events-none absolute inset-0 mask-radial-from-0% mask-radial-to-70%" />
        <div className="relative">
          <SectionHeader
            className="mb-8 lg:mb-10"
            title={
              <>
                Join Our Daily <span className="text-gradient pe-1 italic">Newsletter</span>
              </>
            }
            description="Subscribe to receive the latest updates, insights, and exclusive
            offers directly to your inbox."
          />
          <form className="mx-auto flex w-full max-w-md flex-col gap-3 sm:flex-row sm:gap-2">
            <Input
              type="email"
              required
              placeholder="you@company.com"
              className="bg-background h-11 flex-1"
              aria-label="Email address"
            />
            <Button type="submit" size="lg" className="btn-bezel h-11">
              Subscribe
            </Button>
          </form>
          <p className="text-muted-foreground mt-4 text-center text-sm">
            No spam. Unsubscribe at any time.
          </p>
        </div>
      </Reveal>
    </SectionContainer>
  );
}
