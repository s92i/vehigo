"use client";

import { motion } from "motion/react";
import type { MouseEventHandler, ReactNode } from "react";

type TabButtonProps = {
  active: boolean;
  count: number;
  onClick: MouseEventHandler<HTMLButtonElement>;
  icon: ReactNode;
  children: ReactNode;
};

function TabButton({
  active,
  count,
  onClick,
  icon,
  children,
}: TabButtonProps) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={{ scale: 0.97 }}
      aria-pressed={active}
      className={`relative flex cursor-pointer items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold transition-all duration-200 select-none sm:px-5 ${active ? "bg-neutral-950 text-white shadow-lg shadow-black/20" : "text-gray-500 hover:bg-gray-100 hover:text-gray-800"}`}
    >
      <span
        className={`flex items-center ${active ? "text-white" : "text-gray-400"}`}
      >
        {icon}
      </span>
      <span className="hidden sm:inline">{children}</span>
      <span
        className={`min-w-[22px] h-5 px-1.5 text-[11px] font-bold rounded-full flex items-center justify-center transition-all ${active ? "bg-white text-black" : count > 0 ? "bg-red-500 text-white" : "bg-gray-200 text-gray-400"}`}
      >
        {count}
      </span>
    </motion.button>
  );
}

export default TabButton;
