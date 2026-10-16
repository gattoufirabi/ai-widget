"use client";

import React from "react";
import { motion } from "motion/react";

import { cn } from "@/lib/utils";
import { useItemVariants, VIEWPORT } from "@/components/ui/extras/reveal";

interface Props {
  title: string | React.ReactNode;
  subTitle?: string;
  description?: string | React.ReactNode;
  className?: string;
}

export default function SectionHeader({ className, title, subTitle, description }: Props) {
  const item = useItemVariants(20);

  return (
    <motion.header
      className={cn("mx-auto mb-10 max-w-2xl text-center lg:mb-14", className)}
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.1 } } }}
      initial="hidden"
      whileInView="show"
      viewport={VIEWPORT}>
      {subTitle ? (
        <motion.div
          variants={item}
          className="mb-4 inline-flex items-center gap-2 text-xs font-semibold tracking-[0.14em] uppercase">
          <span className="bg-primary size-1.5 rounded-full" />
          <span className="text-gradient">{subTitle}</span>
        </motion.div>
      ) : null}
      <motion.h2
        variants={item}
        className="mb-4 text-4xl leading-[1.05] md:text-5xl lg:text-[3.5rem]">
        {title}
      </motion.h2>
      {description ? (
        <motion.p
          variants={item}
          className="text-muted-foreground text-base leading-relaxed md:text-lg">
          {description}
        </motion.p>
      ) : null}
    </motion.header>
  );
}
