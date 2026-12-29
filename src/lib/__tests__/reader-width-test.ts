import { DEFAULT_READER_WIDTH, READER_WIDTHS, clampReaderWidth, columnLayout } from '../reader-width';

const steps = READER_WIDTHS.map((_, i) => i);

it('keeps the original page at the default step', () => {
  expect(columnLayout(DEFAULT_READER_WIDTH)).toEqual({ margin: 24, maxWidth: 680 });
});

it('uses the web steps, in proportion, for the max-width', () => {
  expect(READER_WIDTHS.map((w) => w.rem)).toEqual([40, 48, 56, 64, 80]);
  expect(steps.map((s) => columnLayout(s).maxWidth)).toEqual([567, 680, 793, 907, 1133]);
});

it('makes each step visibly wider on a 390pt phone', () => {
  const text = steps.map((s) => {
    const { margin, maxWidth } = columnLayout(s);
    return Math.min(390, maxWidth) - 2 * margin;
  });
  for (let i = 1; i < text.length; i++) expect(text[i] - text[i - 1]).toBeGreaterThanOrEqual(12);
});

it('clamps stored values and falls back to the default', () => {
  expect(clampReaderWidth(-3)).toBe(0);
  expect(clampReaderWidth(99)).toBe(READER_WIDTHS.length - 1);
  expect(clampReaderWidth(1.6)).toBe(2);
  for (const bad of [undefined, null, '2', NaN]) expect(clampReaderWidth(bad)).toBe(DEFAULT_READER_WIDTH);
});
