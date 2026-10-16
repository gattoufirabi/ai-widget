import Link from "next/link";
import { MessageCircleQuestion } from "lucide-react";

import { FAQList } from "@/@data/faq";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import SectionHeader from "../section-header";
import SectionContainer from "../section-container";
import { RevealGroup, RevealItem } from "@/components/ui/extras/reveal";

export const FAQSection = () => {
  return (
    <SectionContainer id="faq">
      <div className="grid gap-10 lg:grid-cols-[2fr_3fr] lg:gap-16">
        <div>
          <SectionHeader
            className="max-w-full text-center lg:sticky lg:top-32 lg:text-start"
            subTitle="FAQS"
            title="Common Questions"
            description={
              <>
                Can&apos;t find the answer you&apos;re looking for? Our team is happy to help.
                <span className="mt-6 flex justify-center lg:justify-start">
                  <Button variant="outline" asChild>
                    <Link href="/contact">
                      <MessageCircleQuestion />
                      Contact support
                    </Link>
                  </Button>
                </span>
              </>
            }
          />
        </div>

        <RevealGroup>
          <Accordion
            type="single"
            collapsible
            defaultValue={FAQList[0].value}
            className="space-y-3">
            {FAQList.map(({ question, answer, value }) => (
              <RevealItem key={value} y={16}>
                <AccordionItem
                  value={value}
                  className="bg-muted data-[state=open]:bg-background data-[state=open]:border-primary/30 rounded-xl border px-5 transition-colors last:border-b">
                  <AccordionTrigger className="items-center text-left text-lg font-normal hover:no-underline md:text-xl">
                    {question}
                  </AccordionTrigger>
                  {/* forceMount keeps closed answers in the HTML (hidden), so crawlers and
                      in-page search can read them. */}
                  <AccordionContent
                    forceMount
                    className="text-muted-foreground text-base leading-relaxed">
                    {answer}
                  </AccordionContent>
                </AccordionItem>
              </RevealItem>
            ))}
          </Accordion>
        </RevealGroup>
      </div>
    </SectionContainer>
  );
};
