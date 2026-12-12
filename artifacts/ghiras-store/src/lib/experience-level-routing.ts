export const experienceLevels = [
  { title: 'مبتدئ', level: 'beginner', description: 'خطوات بسيطة لبداية زراعية موفقة.' },
  { title: 'هاوي', level: 'hobbyist', description: 'خيارات تلهم شغفك وتوسّع تجربتك.' },
  { title: 'محترف', level: 'professional', description: 'مستلزمات متقدمة لنمو مستمر.' },
] as const;

export type ExperienceLevel = (typeof experienceLevels)[number]['level'];

export function getExperienceLevelHref(level: ExperienceLevel) {
  return `/shop?level=${encodeURIComponent(level)}`;
}

export function getShopLevelFilter(search: string) {
  const value = new URLSearchParams(search).get('level') || '';
  const aliases: Record<string, ExperienceLevel> = {
    'مبتدئ': 'beginner',
    'هاوٍ': 'hobbyist',
    'محترف': 'professional',
  };

  return aliases[value] || value;
}
