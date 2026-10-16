import { FeaturesSection } from "@/components/layout/sections/features";
import { FooterSection } from "@/components/layout/sections/footer";
import { HowItWorksSection } from "@/components/layout/sections/how-it-works";
import { ServicesSection } from "@/components/layout/sections/services";

export const metadata = {
  title: "Our services | Acme (demo)",
  description: "Consulting, training, technical support and IT equipment for small and medium-sized businesses."
};

export default function ServicesPage() {
  return (
    <>
      <ServicesSection />
      <FeaturesSection />
      <HowItWorksSection />
      <FooterSection />
    </>
  );
}
