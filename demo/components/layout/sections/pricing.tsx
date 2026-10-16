"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PricingCtaSection } from "@/components/layout/sections/cta";
import SectionContainer from "@/components/layout/section-container";
import SectionHeader from "@/components/layout/section-header";
import { AnimatedBackground } from "@/components/ui/extras/animated-background";
import { SlidingNumber } from "@/components/ui/extras/sliding-number";
import { Badge } from "@/components/ui/badge";
import { Reveal, RevealGroup, RevealItem } from "@/components/ui/extras/reveal";

type Period = {
  label: string;
  value: string;
  suffix: string;
};

const periods = [
  { label: "Monthly", value: "monthly", suffix: "month" },
  { label: "Annually", value: "annually", suffix: "year" }
];

export const PricingSection = () => {
  const [selectedPeriod, setSelectedPeriod] = useState<Period>(periods[0]);

  const discountRatio = 0.2;

  const prices = [
    {
      name: "Basic",
      price: {
        monthly: 49,
        annually: Math.round(49 * 12 * (1 - discountRatio))
      },
      description: "Technical support for small teams.",
      features: ["Email support", "Response within 2 business days", "Customer area access"],
      cta: "Request a quote"
    },
    {
      name: "Pro",
      price: {
        monthly: 149,
        annually: Math.round(149 * 12 * (1 - discountRatio))
      },
      description: "Fast support for growing businesses.",
      features: [
        "Email and phone support",
        "Response within 4 hours on business days",
        "Customer area access",
        "Quarterly review meeting"
      ],
      cta: "Request a quote",
      popular: true
    },
    {
      name: "Enterprise",
      price: {
        monthly: 399,
        annually: Math.round(399 * 12 * (1 - discountRatio))
      },
      description: "From 399 EUR per month, tailored to your organization.",
      features: [
        "Dedicated account manager",
        "24/7 support",
        "On-site interventions",
        "Custom training program"
      ],
      cta: "Contact sales"
    }
  ];

  return (
    <SectionContainer id="pricing">
      <SectionHeader
        subTitle="Pricing"
        title="Technical Support Plans"
        description="Choose the Acme support plan that fits your business. Prices in EUR, excluding VAT."
      />
      <div>
        <Reveal className="flex justify-center">
          <div className="bg-muted mb-10 flex justify-center rounded-xl border p-1">
            <AnimatedBackground
              defaultValue={selectedPeriod.value}
              className="bg-background ring-border rounded-lg ring-1"
              onValueChange={(value) =>
                setSelectedPeriod(periods.find((p) => p.value === value) as Period)
              }
              transition={{
                ease: "easeInOut",
                duration: 0.2
              }}>
              {periods.map((period, index) => {
                return (
                  <Button
                    key={index}
                    data-id={period.value}
                    variant="ghost"
                    className="hover:bg-transparent dark:hover:bg-transparent">
                    {period.label}
                    {period.value === "annually" && (
                      <Badge className="ms-1 rounded-full border-0 bg-green-600/10 text-green-600 dark:text-green-500">
                        Save {discountRatio * 100}%
                      </Badge>
                    )}
                  </Button>
                );
              })}
            </AnimatedBackground>
          </div>
        </Reveal>
        <RevealGroup stagger={0.12} className="grid items-center gap-6 lg:grid-cols-3 lg:gap-8">
          {prices.map((plan, i) => (
            <RevealItem key={i} className={cn("h-full", plan.popular && "lg:-my-4")}>
              <Card
                className={cn("relative h-full overflow-hidden transition-colors", {
                  "border-primary bg-background ring-primary/10 ring-4 lg:py-10": plan.popular,
                  "hover:border-primary/30": !plan.popular
                })}>
                {plan.popular && (
                  <>
                    <div className="from-primary/10 pointer-events-none absolute inset-x-0 top-0 h-40 bg-linear-to-b to-transparent" />
                    <div className="bg-primary text-primary-foreground absolute top-4 right-4 rounded-full px-3 py-1 text-xs font-medium">
                      Most Popular
                    </div>
                  </>
                )}
                <CardHeader className="relative">
                  <CardTitle className="text-2xl">{plan.name}</CardTitle>
                  <p className="text-muted-foreground text-sm">{plan.description}</p>
                </CardHeader>
                <CardContent className="relative flex h-full flex-col">
                  <div className="flex items-baseline">
                    {/* The animated digits are unreadable for screen readers and crawlers:
                        hide them from assistive tech and provide the price as text. */}
                    <span className="font-heading flex text-6xl" aria-hidden="true">
                      €
                      <SlidingNumber
                        value={
                          selectedPeriod.value === "monthly"
                            ? plan.price.monthly
                            : plan.price.annually
                        }
                      />
                    </span>
                    <span className="sr-only">
                      {selectedPeriod.value === "monthly" ? plan.price.monthly : plan.price.annually} EUR
                      per {selectedPeriod.suffix}
                    </span>
                    <span className="text-muted-foreground ml-1 text-sm" aria-hidden="true">
                      /{selectedPeriod.suffix}
                    </span>
                  </div>
                  <Button
                    className={cn("mt-6", plan.popular && "btn-bezel")}
                    size="lg"
                    variant={plan.popular ? "default" : "outline"}>
                    {plan.cta}
                  </Button>
                  <ul className="mt-6 flex-grow space-y-3 border-t pt-6">
                    {plan.features.map((feature, j) => (
                      <li key={j} className="flex items-center gap-3 text-sm">
                        <span className="bg-primary/15 text-primary flex size-5 shrink-0 items-center justify-center rounded-full">
                          <Check className="size-3" strokeWidth={3} />
                        </span>
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </RevealItem>
          ))}
        </RevealGroup>
        <PricingCtaSection />
      </div>
    </SectionContainer>
  );
};
