"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import gsap from "gsap";

const PRIMARY = [
  { href: "/", label: "Overview" },
  { href: "/timetable", label: "Today" },
  { href: "/focus", label: "Focus" },
  { href: "/health", label: "Health" },
];

const SECONDARY = [
  { href: "/buidl", label: "Buidl" },
  { href: "/heatmap", label: "Heatmap" },
  { href: "/report", label: "Report" },
  { href: "/checkin", label: "Check-in" },
];

const ALL = [...PRIMARY, ...SECONDARY];

const MARKER_TRANSITION = { type: "spring", stiffness: 420, damping: 34 } as const;

export function Nav() {
  const pathname = usePathname();

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  // Only the running pomodoro session gets the dark, grained rail; the focus
  // index stays on the normal light chrome.
  const pomodoro = pathname.startsWith("/focus/");
  const theme = pomodoro ? "rail-focus" : "";
  const firstRun = useRef(true);

  // GSAP crossfades the rail when you walk into the pomodoro room: the tint
  // fades to warm charcoal while the grain layer comes up underneath the links.
  useEffect(() => {
    const navs = document.querySelectorAll<HTMLElement>("nav");
    const instant =
      firstRun.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    firstRun.current = false;

    navs.forEach((nav) => {
      const texture = nav.querySelector<HTMLElement>(".rail-texture");
      const tint = pomodoro ? "rgba(27, 18, 16, 0.32)" : "rgba(255, 253, 248, 0.30)";

      if (instant) {
        gsap.set(nav, { backgroundColor: tint });
        if (texture) gsap.set(texture, { opacity: pomodoro ? 1 : 0 });
        return;
      }

      gsap.to(nav, {
        backgroundColor: tint,
        duration: 0.55,
        ease: "power2.out",
        overwrite: "auto",
      });
      if (texture) {
        gsap.to(texture, {
          opacity: pomodoro ? 1 : 0,
          duration: 0.7,
          ease: "power2.out",
          overwrite: "auto",
        });
      }
    });
  }, [pomodoro]);

  return (
    <>
      <nav
        className={`relative isolate sticky top-4 my-4 mr-4 hidden h-[calc(100dvh-2rem)] w-44 shrink-0 flex-col gap-0.5 overflow-hidden rounded-[14px] border border-line bg-panel/30 px-4 py-6 shadow-[0_16px_40px_rgba(60,48,30,0.18),inset_0_1px_0_rgba(255,255,255,0.5)] backdrop-blur-xl md:flex ${theme}`}
      >
        <span aria-hidden className="rail-texture" />
        <div className="mb-5 pr-3 text-right">
          <div className="font-brand text-base font-semibold tracking-[0.28em] text-fg">ARISE</div>
          <div className="label mt-1">system</div>
        </div>

        {PRIMARY.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`relative rounded-[8px] border px-3 py-2 text-right text-[14.5px] font-semibold transition-colors duration-300 ${
                active
                  ? "border-line text-fg"
                  : "border-transparent text-muted hover:text-fg"
              }`}
            >
              {active ? (
                <motion.span
                  layoutId="rail-active"
                  className="absolute inset-0 rounded-[8px] border border-line bg-panel/75 shadow-sm"
                  transition={MARKER_TRANSITION}
                />
              ) : null}
              <span className="relative">{item.label}</span>
            </Link>
          );
        })}

        <div className="my-3 h-px bg-line/70" />

        {SECONDARY.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`relative rounded-[8px] border px-3 py-2 text-right text-[13.5px] font-semibold transition-colors duration-300 ${
                active
                  ? "border-line text-fg"
                  : "border-transparent text-muted/80 hover:text-fg"
              }`}
            >
              {active ? (
                <motion.span
                  layoutId="rail-active"
                  className="absolute inset-0 rounded-[8px] border border-line bg-panel/75 shadow-sm"
                  transition={MARKER_TRANSITION}
                />
              ) : null}
              <span className="relative">{item.label}</span>
            </Link>
          );
        })}

        <div className="mt-auto pt-4">
          <span className="relative block w-full overflow-hidden rounded-[12px] border border-line/80 bg-panel/35 shadow-[0_10px_26px_rgba(60,48,30,0.18),inset_0_1px_0_rgba(255,255,255,0.45)]">
            <Image
              src="/stamps/working.gif"
              alt="Animated illustration of a man working at a computer at night, with a lamp, city window and sleeping cat"
              width={280}
              height={233}
              unoptimized
              className="block h-auto w-full"
            />
          </span>
        </div>
      </nav>

      <nav
        className={`fixed inset-x-0 bottom-0 z-40 isolate flex overflow-x-auto border-t border-line bg-panel/30 backdrop-blur-xl md:hidden ${theme}`}
      >
        <span aria-hidden className="rail-texture" />
        {ALL.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`min-w-[64px] flex-1 shrink-0 border-b-2 px-1 py-2 text-center text-[10px] transition-colors duration-300 ${
                active ? "border-system text-fg" : "border-transparent text-muted"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
