import type { AppStage } from "@/lib/generated/prisma/client";

/**
 * Interview readiness for an SDE-1 offer.
 * cohort 40 · projects 35 · applications 25.
 * Every input is derived from stored rows — nothing here is hand-entered.
 */
export const READINESS_TARGET = {
  cohortDays: 60,
  projectsSubmitted: 2,
  applications: 30,
} as const;

const PARTS = [
  { key: "cohort", label: "Cohort days", weight: 40, target: READINESS_TARGET.cohortDays },
  { key: "projects", label: "Hackathons shipped", weight: 35, target: READINESS_TARGET.projectsSubmitted },
  { key: "applications", label: "Applications sent", weight: 25, target: READINESS_TARGET.applications },
] as const;

export type ReadinessKey = (typeof PARTS)[number]["key"];

export type ReadinessInput = Record<ReadinessKey, number>;

export type ReadinessPart = {
  key: ReadinessKey;
  label: string;
  value: number;
  target: number;
  ratio: number;
  weight: number;
  points: number;
};

export function readiness(input: ReadinessInput): { score: number; parts: ReadinessPart[] } {
  const parts = PARTS.map((p) => {
    const value = Math.max(0, Math.round(input[p.key]));
    const ratio = Math.min(1, value / p.target);
    return {
      key: p.key,
      label: p.label,
      value,
      target: p.target,
      ratio,
      weight: p.weight,
      points: Math.round(ratio * p.weight),
    };
  });
  const score = parts.reduce((sum, p) => sum + p.points, 0);
  return { score, parts };
}

export function readinessBand(score: number): { label: string; color: string } {
  if (score >= 80) return { label: "OFFER RANGE", color: "#2f7d4f" };
  if (score >= 60) return { label: "INTERVIEW READY", color: "#2f6f9f" };
  if (score >= 35) return { label: "BUILDING", color: "#a76f18" };
  return { label: "FOUNDATION", color: "#a83a35" };
}

export const STAGE_ORDER: AppStage[] = ["APPLIED", "OA", "INTERVIEW", "OFFER", "REJECTED"];

export const STAGE_META: Record<AppStage, { label: string; color: string }> = {
  APPLIED: { label: "APPLIED", color: "#8a8474" },
  OA: { label: "OA", color: "#2f6f9f" },
  INTERVIEW: { label: "INTERVIEW", color: "#6f5aa8" },
  OFFER: { label: "OFFER", color: "#2f7d4f" },
  REJECTED: { label: "REJECTED", color: "#a83a35" },
};

export const XP_APPLICATION = 40;
export const XP_STAGE_ADVANCE = 120;

/** Stages that pay stage-advance XP, in order. */
export const ADVANCE_STAGES: AppStage[] = ["OA", "INTERVIEW", "OFFER"];
