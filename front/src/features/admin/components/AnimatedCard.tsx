"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";

type AnimatedCardProps = {
  children: ReactNode;
  icon: ReactNode;
  title: string;
};

function AnimatedCard({ title, icon, children }: AnimatedCardProps) {
  return (
    <motion.div
      whileHover={{ y: -4 }}
      className="bg-white rounded-4xl p-8 shadow-xl space-y-6"
    >
      <div className="flex items-center gap-2 font-semibold">
        {icon}
        {title}
      </div>
      {children}
    </motion.div>
  );
}

export default AnimatedCard;
