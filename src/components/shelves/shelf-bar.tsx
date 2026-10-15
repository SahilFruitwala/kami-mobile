import { ProgressBar } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';

/** Shelf progress (0–100): bamboo while underway, accent once complete. */
export function ShelfBar({ pct }: { pct: number }) {
  const theme = useTheme();
  return <ProgressBar value={pct / 100} height={4} color={pct >= 100 ? theme.accent : theme.success} />;
}
