import type { ReactNode } from "react";

const base = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const icon = (children: ReactNode) => <svg {...base} aria-hidden="true">{children}</svg>;

export const IconMagnet = () => icon(<path d="M6 3v9a6 6 0 0 0 12 0V3h-4v9a2 2 0 0 1-4 0V3zM6 8h4M14 8h4" />);
export const IconVolume = () => icon(<path d="M5 20V12M10 20V6M15 20v-7M20 20V9" />);
export const IconLog = () => icon(<path d="M4 20C11 20 15 14 20 4M4 20h16M4 4v16" />);
export const IconFit = () => icon(<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />);
export const IconLatest = () => icon(<path d="M5 5l7 7-7 7M13 5l7 7-7 7" />);
export const IconCamera = () => icon(<><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>);
export const IconReplay = () => icon(<><path d="M4 12a8 8 0 1 0 3-6.2" /><path d="M4 4v5h5" /><path d="M10.5 9.5v5l4-2.5z" /></>);
export const IconPlay = () => icon(<path d="M7 5l12 7-12 7z" />);
export const IconPause = () => icon(<path d="M8 5v14M16 5v14" />);
export const IconStepBack = () => icon(<path d="M17 5v14M14 5L6 12l8 7z" />);
export const IconStepFwd = () => icon(<path d="M7 5v14M10 5l8 7-8 7z" />);
export const IconClose = () => icon(<path d="M6 6l12 12M18 6L6 18" />);
export const IconChevron = ({ up = false }: { up?: boolean }) => icon(<path d={up ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />);

export const LayoutIcon = ({ id }: { id: string }) => {
  const r = (x: number, y: number, w: number, h: number) => <rect key={`${x}${y}`} x={x} y={y} width={w} height={h} rx="1.5" />;
  const shapes: Record<string, ReactNode[]> = {
    "1": [r(3, 4, 18, 16)],
    "2h": [r(3, 4, 8.5, 16), r(12.5, 4, 8.5, 16)],
    "2v": [r(3, 4, 18, 7.5), r(3, 12.5, 18, 7.5)],
    "4": [r(3, 4, 8.5, 7.5), r(12.5, 4, 8.5, 7.5), r(3, 12.5, 8.5, 7.5), r(12.5, 12.5, 8.5, 7.5)],
  };
  return icon(<>{shapes[id]}</>);
};
