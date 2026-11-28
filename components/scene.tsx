"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

// Next keeps the previous route's DOM around (hidden) for back navigation, so
// `html:has(.scene-focus)` keeps matching after you leave a pomodoro session and
// pins the focus painting on every other page. Key the scene off the real route
// instead, and the background swaps the moment you change sections.
export function Scene() {
  const scene = usePathname().startsWith("/focus/") ? "focus" : "home";

  useEffect(() => {
    document.documentElement.dataset.scene = scene;
  }, [scene]);

  return null;
}
