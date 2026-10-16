import { sponsors } from "@/@data/sponsors";
import Icon from "@/components/icon";
import { InfiniteSlider } from "@/components/ui/extras/infinite-slider";
import { Reveal } from "@/components/ui/extras/reveal";

export const SponsorsSection = () => {
  return (
    <section className="pb-20 lg:pb-36">
      <Reveal className="container">
        <p className="text-muted-foreground mb-8 text-center text-sm font-medium">
          Trusted by fast-growing teams at the world&apos;s best companies
        </p>
        <div className="mask-r-from-50% mask-r-to-90% mask-l-from-50% mask-l-to-90%">
          <InfiniteSlider gap={56} speedOnHover={40}>
            {sponsors.map(({ icon, name }) => (
              <div
                key={name}
                className="text-muted-foreground hover:text-foreground flex items-center text-xl font-semibold tracking-tight transition-colors md:text-2xl">
                <Icon name={icon} className="mr-3 size-6" />
                {name}
              </div>
            ))}
          </InfiniteSlider>
        </div>
      </Reveal>
    </section>
  );
};
