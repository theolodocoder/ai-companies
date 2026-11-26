export const Logo = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
    <rect width="32" height="32" rx="8" fill="#22304a" />
    <g fill="#8fa8e8">
      <ellipse cx="16" cy="8" rx="3.2" ry="3.6" />
      <ellipse cx="12" cy="13.6" rx="3.2" ry="3.6" />
      <ellipse cx="20" cy="13.6" rx="3.2" ry="3.6" />
      <ellipse cx="16" cy="19.2" rx="3.2" ry="3.6" />
    </g>
    <rect x="15.1" y="21" width="1.8" height="8" rx=".9" fill="#b9c9a6" />
  </svg>
);
