"use client";

import * as React from "react";
import { HTMLMotionProps, motion, useReducedMotion, Variants } from "motion/react";

const EASE = [0.22, 1, 0.36, 1] as const;

// Trigger a little before the element is fully in view so it never animates off-screen
const VIEWPORT = { once: true, margin: "0px 0px -12% 0px" } as const;

function useItemVariants(y: number, delay = 0): Variants {
  const reduced = useReducedMotion();
  return {
    hidden: reduced ? { opacity: 0 } : { opacity: 0, y, filter: "blur(6px)" },
    show: {
      opacity: 1,
      y: 0,
      filter: "blur(0px)",
      transition: { duration: reduced ? 0.3 : 0.7, ease: EASE, delay }
    }
  };
}

interface RevealProps extends HTMLMotionProps<"div"> {
  delay?: number;
  y?: number;
}

/** Fades and lifts a single block into place the first time it scrolls into view. */
function Reveal({ delay = 0, y = 24, ...props }: RevealProps) {
  const variants = useItemVariants(y, delay);
  return (
    <motion.div
      variants={variants}
      initial="hidden"
      whileInView="show"
      viewport={VIEWPORT}
      {...props}
    />
  );
}

interface RevealGroupProps extends HTMLMotionProps<"div"> {
  stagger?: number;
  delay?: number;
}

/** Staggers every nested RevealItem once the group scrolls into view. */
function RevealGroup({ stagger = 0.08, delay = 0, ...props }: RevealGroupProps) {
  return (
    <motion.div
      variants={{
        hidden: {},
        show: { transition: { staggerChildren: stagger, delayChildren: delay } }
      }}
      initial="hidden"
      whileInView="show"
      viewport={VIEWPORT}
      {...props}
    />
  );
}

interface RevealItemProps extends HTMLMotionProps<"div"> {
  y?: number;
}

function RevealItem({ y = 24, ...props }: RevealItemProps) {
  const variants = useItemVariants(y);
  return <motion.div variants={variants} {...props} />;
}

export { Reveal, RevealGroup, RevealItem, useItemVariants, VIEWPORT };
