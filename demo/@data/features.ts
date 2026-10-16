interface FeaturesProps {
  icon: string;
  title: string;
  description: string;
}

// DEMO CONTENT: fictional Acme data.
export const featureList: FeaturesProps[] = [
  {
    icon: "TabletSmartphone",
    title: "Office Tools Training",
    description:
      "Spreadsheets, documents and collaboration tools, from beginner to advanced level.",
  },
  {
    icon: "BadgeCheck",
    title: "Certified Trainers",
    description:
      "All our trainers are certified and have at least five years of field experience.",
  },
  {
    icon: "Goal",
    title: "Cybersecurity Awareness",
    description:
      "A half-day workshop teaching your teams to recognize phishing and protect company data.",
  },
  {
    icon: "PictureInPicture",
    title: "Project Management",
    description:
      "Plan, track and deliver projects with modern methods and tools.",
  },
  {
    icon: "MousePointerClick",
    title: "Custom Programs",
    description:
      "Training programs tailored to your sector and your teams' level, built with you.",
  },
  {
    icon: "Lock",
    title: "Data Protection",
    description:
      "Understand your obligations and good practices for handling personal data.",
  },
];
