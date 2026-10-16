interface FAQProps {
  question: string;
  answer: string;
  value: string;
}

// DEMO CONTENT: fictional Acme data, consistent with the sample PDFs in data/pdfs/samples/.
export const FAQList: FAQProps[] = [
  {
    question: "How do I request a quote?",
    answer:
      "Fill in the contact form on our Contact page and choose \"Quote request\" as the subject. Our sales team replies within 2 business days.",
    value: "item-1",
  },
  {
    question: "Can I change my support plan later?",
    answer:
      "Yes. You can move between the Basic, Pro and Enterprise plans at any time from your customer area.",
    value: "item-2",
  },
  {
    question: "Where are your training sessions held?",
    answer:
      "Training sessions take place at our Exampleville training center or on your premises for groups of 6 or more.",
    value: "item-3",
  },
  {
    question: "How do I open a support ticket?",
    answer:
      "Existing customers open tickets from their customer area. Pro customers can also call the support line.",
    value: "item-4",
  },
  {
    question: "Do you work with organizations outside Exampleville?",
    answer:
      "Yes. Consulting and support are available remotely everywhere; on-site visits are planned case by case.",
    value: "item-5",
  },
  {
    question: "What payment methods do you accept?",
    answer:
      "Bank transfer and card. Invoices are payable within 30 days, as described in our terms and conditions.",
    value: "item-6",
  },
];
