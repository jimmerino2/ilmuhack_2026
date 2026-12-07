import type { ReactNode } from "react";
import type { LessonCategory } from "@/types";

type IconProps = { size?: number; color?: string; strokeWidth?: number };

function Stroke({
  size = 24,
  color = "currentColor",
  strokeWidth = 2,
  children,
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      {children}
    </svg>
  );
}

export const HandIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M7 11V6a2 2 0 0 1 4 0v5" />
    <path d="M11 10V4a2 2 0 0 1 4 0v6" />
    <path d="M15 10V6a2 2 0 0 1 4 0v8a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-3l-2.5-4a2 2 0 0 1 3.4-2L7 14" />
  </Stroke>
);
export const KnifeIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M4 20L16 8l3 3-9 9z" />
    <path d="M16 8l2-2a2.1 2.1 0 0 1 3 3l-2 2" />
  </Stroke>
);
export const BottleIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M9 3h6v4H9z" />
    <path d="M8 7h8l1 14H7z" />
    <path d="M10 12h4" />
  </Stroke>
);
export const TagIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M3 12V4h8l10 10-8 8z" />
    <circle cx="7.5" cy="8.5" r="1.5" />
  </Stroke>
);
export const ServeIcon = (p: IconProps) => (
  <Stroke {...p}>
    <circle cx="8" cy="8" r="3" />
    <path d="M3 20a5 5 0 0 1 10 0" />
    <path d="M15 9h6M18 6l3 3-3 3" />
  </Stroke>
);
export const DotsIcon = (p: IconProps) => (
  <Stroke {...p}>
    <circle cx="6" cy="12" r="1.5" />
    <circle cx="12" cy="12" r="1.5" />
    <circle cx="18" cy="12" r="1.5" />
  </Stroke>
);
export const BowlIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M3 11h18a9 9 0 0 1-18 0z" />
    <path d="M8 7c0-1 1-1 1-2M12 7c0-1 1-1 1-2M16 7c0-1 1-1 1-2" />
  </Stroke>
);
export const CheckIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Stroke>
);
export const ClockIcon = (p: IconProps) => (
  <Stroke {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Stroke>
);
export const CloseIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Stroke>
);
export const PencilIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z" />
    <path d="M14.5 6.5l3 3" />
  </Stroke>
);
export const TrashIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M4 7h16M9 7V4h6v3" />
    <path d="M6 7l1 13h10l1-13" />
    <path d="M10 11v5M14 11v5" />
  </Stroke>
);
export const EyeIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </Stroke>
);
export const QuestionIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M8.5 8.5a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.2-1.5 2.3" />
    <path d="M12 18.5h.01" />
  </Stroke>
);
export const SunIcon = (p: IconProps) => (
  <Stroke {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19" />
  </Stroke>
);
export const MoonIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />
  </Stroke>
);
export const LoopIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M20 11a8 8 0 0 0-14.5-4.5L4 8" />
    <path d="M4 3v5h5" />
    <path d="M4 13a8 8 0 0 0 14.5 4.5L20 16" />
    <path d="M20 21v-5h-5" />
  </Stroke>
);
export const PlusIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M12 5v14M5 12h14" />
  </Stroke>
);
export const ChevronDown = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M6 9l6 6 6-6" />
  </Stroke>
);
export const ChevronRight = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M9 5l7 7-7 7" />
  </Stroke>
);
export const BackIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M15 5l-7 7 7 7" />
  </Stroke>
);
export const PrevDayIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M13 8l-4 4 4 4M9 12h7" />
  </Stroke>
);
export const NextDayIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M11 8l4 4-4 4M15 12H8" />
  </Stroke>
);
export const PlayIcon = ({ size = 14, color = "#3B2A22" }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true">
    <path d="M8 5v14l11-7z" />
  </svg>
);
export const PauseIcon = ({ size = 14, color = "#3B2A22" }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true">
    <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
  </svg>
);
export const MicIcon = (p: IconProps) => (
  <Stroke {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0" />
    <path d="M12 18v3" />
  </Stroke>
);

// Nav
export const HomeIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M4 11l8-7 8 7v9H4z" />
  </Stroke>
);
export const ChatIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M4 5h16v11H9l-5 4z" />
    <path d="M8 9h8M8 12h5" />
  </Stroke>
);
export const PeopleIcon = (p: IconProps) => (
  <Stroke {...p}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
    <circle cx="17" cy="9" r="2.5" />
    <path d="M17 14.5a5 5 0 0 1 4.5 5" />
  </Stroke>
);
export const StallIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M4 9l2-5h12l2 5" />
    <path d="M4 9h16v11H4z" />
    <path d="M9 20v-6h6v6" />
  </Stroke>
);

export function FlagIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M6.5 4.8c3-1.7 5.5 1.5 8.5 0s3.8-.9 3.8-.9v9s-.8-.6-3.8.9-5.5-1.7-8.5 0z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M5.5 21V3.5" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function FlameIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path
        d="M12 2c1 3.5 4.5 5.5 4.5 10a4.5 4.5 0 0 1-9 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5.5.5-8.5z"
        fill="#E8692A"
      />
      <path d="M12 13c.8 1.3 2 2 2 3.5a2 2 0 0 1-4 0c0-1 .6-1.8 2-3.5z" fill="#FFC23D" />
    </svg>
  );
}

// ---------- design mappings ----------

type IconComp = (p: IconProps) => ReactNode;

export const CATEGORY_STYLE: Record<LessonCategory, { color: string; Icon: IconComp; label: string }> = {
  hygiene: { color: "#2E6B45", Icon: HandIcon, label: "Hygiene" },
  prep: { color: "#1D5BB8", Icon: KnifeIcon, label: "Food prep" },
  cleaning: { color: "#6B4391", Icon: BottleIcon, label: "Cleaning" },
  pricing: { color: "#B88400", Icon: TagIcon, label: "Pricing" }, // mustard: ≥3:1 with the white icon
  serving: { color: "#B0352A", Icon: ServeIcon, label: "Serving" },
  other: { color: "#5C4A3E", Icon: DotsIcon, label: "Other" },
};

export function CategoryTile({
  category,
  size = 32,
  radius = 10,
  iconSize = 20,
}: {
  category: LessonCategory;
  size?: number;
  radius?: number;
  iconSize?: number;
}) {
  const { color, Icon } = CATEGORY_STYLE[category] ?? CATEGORY_STYLE.other;
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: color,
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon size={iconSize} color="#FFFFFF" />
    </span>
  );
}
