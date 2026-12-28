// Look-alike characters (0 O o, 1 I l) are left out.
export const PASSWORD_SETS = [
  "ABCDEFGHJKLMNPQRSTUVWXYZ",
  "abcdefghijkmnpqrstuvwxyz",
  "23456789",
  "!@#$%*-_=+?",
];
export const PASSWORD_LENGTH = 16;

// Unbiased integer in [0, max). Also works over plain HTTP.
function randomIndex(max) {
  const limit = 2 ** 32 - (2 ** 32 % max);
  const value = new Uint32Array(1);
  do crypto.getRandomValues(value);
  while (value[0] >= limit);
  return value[0] % max;
}
const pick = (set) => set[randomIndex(set.length)];

export function generatePassword(length = PASSWORD_LENGTH) {
  if (!Number.isInteger(length) || length < 12 || length > 72)
    throw new RangeError("Password length must be from 12 to 72.");
  const all = PASSWORD_SETS.join("");
  // One from every set, the rest from all of them, then shuffle.
  const chars = PASSWORD_SETS.map(pick);
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
