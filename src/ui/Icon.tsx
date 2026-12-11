import { iconPath } from './icons';

interface IconProps {
  name: string;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

/** A decorative stroke icon. Give the surrounding control its own label. */
export function Icon({ name, size = 20, color = 'currentColor', strokeWidth = 1.8 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      stroke-width={strokeWidth}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={iconPath(name)} />
    </svg>
  );
}
