import { ContactSection } from "@/components/layout/sections/contact";
import { FAQSection } from "@/components/layout/sections/faq";
import { FooterSection } from "@/components/layout/sections/footer";

export const metadata = {
  title: "Contact & quotes | Acme (demo)",
  description: "Contact Acme, request a quote or find our opening hours."
};

export default function ContactPage() {
  return (
    <>
      <ContactSection />
      <FAQSection />
      <FooterSection />
    </>
  );
}
