export const narrationKeys = {
  all: ['narration'] as const,
  article: (id: string) => [...narrationKeys.all, 'article', id] as const,
  allowance: () => [...narrationKeys.all, 'allowance'] as const,
};
