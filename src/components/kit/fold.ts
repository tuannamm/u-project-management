/** Lower case without accents, so "bao hiem" finds "Bảo hiểm" (đ counts as d). */
export const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
