import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function IconBase({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export function GitCommitIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="10" cy="10" r="3.25" />
      <path d="M2.5 10h4.25M13.25 10h4.25" />
    </IconBase>
  );
}

export function GitBranchIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="5.5" cy="4.75" r="2" />
      <circle cx="5.5" cy="15.25" r="2" />
      <circle cx="14.5" cy="7.25" r="2" />
      <path d="M5.5 6.75v6.5M5.5 12c0-2.5 9-1.25 9-2.75" />
    </IconBase>
  );
}

export function GitMergeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="5.5" cy="4.75" r="2" />
      <circle cx="5.5" cy="15.25" r="2" />
      <circle cx="14.5" cy="14" r="2" />
      <path d="M5.5 6.75v6.5M5.5 7c0 3.75 3.5 7 7 7" />
    </IconBase>
  );
}

export function FastForwardIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 5.5l5.5 4.5L4 14.5V5.5zM10.5 5.5L16 10l-5.5 4.5V5.5z" />
    </IconBase>
  );
}

export function RebaseIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="5" cy="14.5" r="1.75" />
      <circle cx="15" cy="5.5" r="1.75" />
      <path d="M5 12.75V7.5a2 2 0 0 1 2-2h6.25" />
      <path d="M11 3.25l2.5 2.25-2.5 2.25" />
    </IconBase>
  );
}

export function UndoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6.5 6.5H3.25V3.25" />
      <path d="M3.5 6.5A6.75 6.75 0 1 1 5.25 14.5" />
    </IconBase>
  );
}

export function RedoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M13.5 6.5h3.25V3.25" />
      <path d="M16.5 6.5A6.75 6.75 0 1 0 14.75 14.5" />
    </IconBase>
  );
}

export function ResetIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 10a6 6 0 1 0 1.75-4.25L4 7.5" />
      <path d="M4 3.5v4h4" />
    </IconBase>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="7" y="7" width="9.5" height="9.5" rx="1.75" />
      <path d="M13 7V4.75A1.25 1.25 0 0 0 11.75 3.5h-7A1.25 1.25 0 0 0 3.5 4.75v7A1.25 1.25 0 0 0 4.75 13H7" />
    </IconBase>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4.5 10.5l3.75 3.75L15.75 6.5" />
    </IconBase>
  );
}

export function WarningIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10 3.25L2.75 16.25h14.5L10 3.25z" />
      <path d="M10 8v3.75M10 14.25h.01" />
    </IconBase>
  );
}

export function SunIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="10" cy="10" r="3.25" />
      <path d="M10 2.25v1.5M10 16.25v1.5M2.25 10h1.5M16.25 10h1.5M4.5 4.5l1.1 1.1M14.4 14.4l1.1 1.1M15.5 4.5l-1.1 1.1M5.6 14.4l-1.1 1.1" />
    </IconBase>
  );
}

export function MoonIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M15.75 12.25A6.25 6.25 0 0 1 7.75 4.25a6.25 6.25 0 1 0 8 8z" />
    </IconBase>
  );
}

export function MonitorIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="2.75" y="3.5" width="14.5" height="10" rx="1.5" />
      <path d="M7 16.5h6M10 13.5v3" />
    </IconBase>
  );
}

export function EyeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M2.25 10S5 4.75 10 4.75 17.75 10 17.75 10 15 15.25 10 15.25 2.25 10 2.25 10z" />
      <circle cx="10" cy="10" r="2" />
    </IconBase>
  );
}

export function ZoomInIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="9" cy="9" r="5.25" />
      <path d="M9 6.75v4.5M6.75 9h4.5M13 13l4 4" />
    </IconBase>
  );
}

export function ZoomOutIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="9" cy="9" r="5.25" />
      <path d="M6.75 9h4.5M13 13l4 4" />
    </IconBase>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />
    </IconBase>
  );
}
