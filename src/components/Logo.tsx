// NavTech mark in the current text colour.
import { LOGO_PATHS } from '../lib/logo';

export const Logo = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 305 175" fill="currentColor" className={className} role="img" aria-label="NavTech">{LOGO_PATHS.map((p) => <path key={p.slice(0, 12)} d={p} />)}</svg>
);
