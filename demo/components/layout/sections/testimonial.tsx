"use client";

import { reviewList } from "@/@data/reviews";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent, CardDescription, CardTitle } from "@/components/ui/card";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious
} from "@/components/ui/carousel";
import { Quote, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import SectionContainer from "@/components/layout/section-container";
import SectionHeader from "@/components/layout/section-header";
import { RevealGroup, RevealItem } from "@/components/ui/extras/reveal";

export const TestimonialSection = () => {
  return (
    <SectionContainer id="testimonials">
      <SectionHeader
        subTitle="Testimonials"
        title="Loved by Teams Worldwide"
        description="Don't just take our word for it. See what our customers have to say about their experience."
      />
      <RevealGroup>
        <Carousel
          opts={{
            align: "start"
          }}
          className="relative w-full">
          <CarouselContent className="py-1">
            {reviewList.map((review) => (
              <CarouselItem key={review.name} className="md:basis-1/2 lg:basis-1/3">
                <RevealItem className="h-full">
                  <Card className="bg-muted hover:border-primary/30 relative h-full transition-colors">
                    <Quote className="text-primary/15 absolute top-6 right-6 size-8 fill-current" />
                    <CardContent className="flex h-full flex-col gap-4">
                      <div className="flex gap-1" aria-label={`Rated ${review.rating} out of 5`}>
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={cn(
                              "size-4",
                              i < Math.round(review.rating)
                                ? "fill-primary text-primary"
                                : "fill-muted-foreground/20 text-muted-foreground/20"
                            )}
                          />
                        ))}
                      </div>
                      <p className="flex-1 leading-relaxed">&ldquo;{review.comment}&rdquo;</p>
                      <div className="flex flex-row items-center gap-4 border-t pt-4">
                        <Avatar className="ring-primary/20 size-11 ring-2">
                          <AvatarImage src={review.image} alt={review.name} />
                          <AvatarFallback>
                            {review.name
                              .split(" ")
                              .map((n) => n[0])
                              .join("")}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex flex-col space-y-1">
                          <CardTitle>{review.name}</CardTitle>
                          <CardDescription>{review.userName}</CardDescription>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </RevealItem>
              </CarouselItem>
            ))}
          </CarouselContent>
          <div className="mt-8 flex justify-center gap-2">
            <CarouselPrevious className="static size-10 translate-x-0 translate-y-0" />
            <CarouselNext className="static size-10 translate-x-0 translate-y-0" />
          </div>
        </Carousel>
      </RevealGroup>
    </SectionContainer>
  );
};
