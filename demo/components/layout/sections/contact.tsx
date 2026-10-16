"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Building2, Clock, Mail, Phone, Send } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import SectionContainer from "@/components/layout/section-container";
import SectionHeader from "@/components/layout/section-header";
import { Reveal, RevealGroup, RevealItem } from "@/components/ui/extras/reveal";

const formSchema = z.object({
  firstName: z.string().trim().min(1, "Please enter your first name").max(20),
  lastName: z.string().trim().min(1, "Please enter your last name").max(20),
  email: z.string().email("Please enter a valid email"),
  subject: z.string().trim().min(1, "Please select a subject"),
  message: z.string().trim().min(2, "Please write a short message").max(255)
});

export const ContactSection = () => {
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      subject: "",
      message: ""
    }
  });

  function onSubmit(values: z.infer<typeof formSchema>) {
    const { firstName, lastName, email, subject, message } = values;
    const body = `Hello I am ${firstName} ${lastName}, my Email is ${email}.\n${message}`;
    window.location.href = `mailto:contact@acme.example?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  const contactInfo = [
    {
      icon: Building2,
      label: "Location",
      value: "12 Example Street, Exampleville"
    },
    { icon: Phone, label: "Call us", value: "+000 00 000 000", href: "tel:+00000000000" },
    {
      icon: Mail,
      label: "Email us",
      value: "contact@acme.example",
      href: "mailto:contact@acme.example"
    },
    {
      icon: Clock,
      label: "Business Hours",
      value: "Monday to Friday 8:30 - 17:30, Saturday 9:00 - 13:00"
    }
  ];

  return (
    <SectionContainer id="contact">
      <SectionHeader
        subTitle="Contact"
        title="Contact Acme"
        description="Questions, quote requests or support: send us a message and our team will reply
          within 2 business days."
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[2fr_3fr] lg:gap-8">
        <RevealGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 lg:grid-rows-4">
          {contactInfo.map(({ icon: InfoIcon, label, value, href }) => (
            <RevealItem
              key={label}
              className="bg-muted hover:border-primary/30 flex items-center gap-4 rounded-xl border p-5 transition-colors">
              <div className="icon-bubble size-10">
                <InfoIcon className="size-5" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-medium">{label}</div>
                {href ? (
                  <a
                    href={href}
                    className="text-muted-foreground hover:text-primary transition-colors">
                    {value}
                  </a>
                ) : (
                  <div className="text-muted-foreground">{value}</div>
                )}
              </div>
            </RevealItem>
          ))}
        </RevealGroup>

        <Reveal delay={0.15}>
          <Card className="bg-background h-full">
            <CardHeader>
              <CardTitle className="text-2xl">Send Message</CardTitle>
            </CardHeader>
            <CardContent>
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="grid w-full gap-6">
                  <div className="flex flex-col gap-6 md:flex-row!">
                    <FormField
                      control={form.control}
                      name="firstName"
                      render={({ field }) => (
                        <FormItem className="w-full gap-2">
                          <FormLabel>First name</FormLabel>
                          <FormControl>
                            <Input placeholder="Leopoldo" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="lastName"
                      render={({ field }) => (
                        <FormItem className="w-full gap-2">
                          <FormLabel>Last name</FormLabel>
                          <FormControl>
                            <Input placeholder="Miranda" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <FormField
                      control={form.control}
                      name="email"
                      render={({ field }) => (
                        <FormItem className="gap-2">
                          <FormLabel>Email</FormLabel>
                          <FormControl>
                            <Input type="email" placeholder="you@company.com" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <FormField
                      control={form.control}
                      name="subject"
                      render={({ field }) => (
                        <FormItem className="gap-2">
                          <FormLabel>Subject</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl>
                              <SelectTrigger className="w-full">
                                <SelectValue placeholder="Select a subject" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="Web Development">Web Development</SelectItem>
                              <SelectItem value="Mobile Development">Mobile Development</SelectItem>
                              <SelectItem value="Figma Design">Figma Design</SelectItem>
                              <SelectItem value="REST API">REST API</SelectItem>
                              <SelectItem value="FullStack Project">FullStack Project</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <FormField
                      control={form.control}
                      name="message"
                      render={({ field }) => (
                        <FormItem className="gap-2">
                          <FormLabel>Message</FormLabel>
                          <FormControl>
                            <Textarea
                              rows={5}
                              placeholder="Your message..."
                              className="resize-none"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <Button type="submit" size="lg" className="btn-bezel">
                    Send message
                    <Send />
                  </Button>
                </form>
              </Form>
            </CardContent>
          </Card>
        </Reveal>
      </div>
    </SectionContainer>
  );
};
