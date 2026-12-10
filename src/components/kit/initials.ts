const firstLetter = (word: string) => word.match(/\p{L}/u)?.[0] ?? '';

/** "Nguyễn Thị Thuận" -> "NT": first letter of the first and last word. */
export function initials(name: string): string {
  const letters = name.normalize('NFC').split(/\s+/).map(firstLetter).filter(Boolean);
  const pick = letters.length > 1 ? letters[0] + letters[letters.length - 1] : letters[0] ?? '';
  return pick.toLocaleUpperCase('vi');
}
