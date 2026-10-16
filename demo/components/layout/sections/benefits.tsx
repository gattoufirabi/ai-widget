import { benefitList } from "@/@data/benefits";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import Icon from "@/components/icon";
import SectionContainer from "../section-container";
import SectionHeader from "../section-header";
import { RevealGroup, RevealItem } from "@/components/ui/extras/reveal";

export const BenefitsSection = () => {
  return (
    <SectionContainer id="benefits">
      <div className="grid lg:grid-cols-2 lg:gap-24">
        <div>
          <SectionHeader
            className="sticky max-w-full text-center lg:top-[22rem] lg:text-start"
            subTitle="Benefits"
            title="What Do We Bring to You?"
            description="All the innovative solutions you need to grow your business are
              here! We add value to your business with our features that
              simplify your workflow, increase efficiency and strengthen your
              decisions."
          />
        </div>

        <RevealGroup className="flex w-full flex-col gap-4 lg:gap-[14rem]">
          {benefitList.map(({ icon, title, description }, index) => (
            <RevealItem key={title} className="lg:sticky" style={{ top: `${20 + index + 2}rem` }}>
              <Card className="group/number bg-background hover:border-primary/40 gap-4 transition-colors">
                <CardHeader className="gap-0">
                  <div className="mb-6 flex items-start justify-between">
                    <div className="icon-bubble size-10">
                      <Icon name={icon} className="size-5" />
                    </div>
                    <span className="text-muted-foreground group-hover/number:text-primary text-sm font-medium tabular-nums transition-colors">
                      0{index + 1} / 0{benefitList.length}
                    </span>
                  </div>
                  <CardTitle className="text-2xl">{title}</CardTitle>
                </CardHeader>
                <CardContent className="text-muted-foreground leading-relaxed">
                  {description}
                </CardContent>
              </Card>
            </RevealItem>
          ))}
        </RevealGroup>
      </div>
    </SectionContainer>
  );
};
