import { BenefitsSection } from "@/components/layout/sections/benefits";
import { FooterSection } from "@/components/layout/sections/footer";
import { TeamSection } from "@/components/layout/sections/team";
import { TestimonialSection } from "@/components/layout/sections/testimonial";

export const metadata = {
  title: "About us | Acme (demo)",
  description: "Acme was founded in 2009 and employs 45 people in consulting, training and support."
};

export default function AboutPage() {
  return (
    <>
      <section className="container mx-auto max-w-3xl space-y-4 pt-24" id="history">
        <h1 className="text-4xl md:text-5xl">About Acme</h1>
        <p className="text-muted-foreground text-lg">
          Acme was founded in 2009 to help small and medium-sized businesses make the most of
          digital tools. Our headquarters are located at 12 Example Street, Exampleville.
        </p>
        <p className="text-muted-foreground text-lg">
          Today our 45 employees work across three departments (Consulting, Training and Support)
          and serve more than 600 client companies.
        </p>
      </section>
      <TeamSection />
      <BenefitsSection />
      <TestimonialSection />
      <FooterSection />
    </>
  );
}
