export enum ProService {
  YES = 1,
  NO = 0,
}

interface ServiceProps {
  icon: string;
  title: string;
  pro: ProService;
  description: string;
}

// DEMO CONTENT: fictional Acme data, consistent with the sample PDFs in data/pdfs/samples/.
export const serviceList: ServiceProps[] = [
  {
    icon: "MessagesSquare",
    title: "Digital Transformation Consulting",
    description:
      "Our consultants analyze your processes and build a digitalization roadmap. The first 30-minute meeting is free.",
    pro: 0,
  },
  {
    icon: "Globe",
    title: "Professional Training",
    description:
      "One- or two-day training sessions in groups of up to 12 participants, with a certificate of completion.",
    pro: 0,
  },
  {
    icon: "LifeBuoy",
    title: "Technical Support",
    description:
      "Support plans from 49 EUR per month, with email and phone support and guaranteed response times.",
    pro: 0,
  },
  {
    icon: "Share2",
    title: "IT Equipment Supply",
    description:
      "We supply and configure computers, networks and printers, delivered within 5 business days.",
    pro: 0,
  },
  {
    icon: "TrendingUp",
    title: "Process Audit",
    description:
      "A complete audit of your tools and workflows, with a written report and prioritized recommendations.",
    pro: 1,
  },
  {
    icon: "Mail",
    title: "Dedicated Account Manager",
    description:
      "Enterprise customers get a dedicated account manager and 24/7 support.",
    pro: 1,
  },
];
