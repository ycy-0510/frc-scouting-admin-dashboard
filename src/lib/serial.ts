import { randomInt } from 'node:crypto';

// A-Z without I, L, O and Q, which are easily confused with 1, 0 or each other.
export const SERIAL_LETTERS = 'ABCDEFGHJKMNPRSTUVWXYZ';

// Four random letters followed by the team number, e.g. ABCD8020.
export function generateSerial(teamNumber: number | string, previous?: string): string {
  let serial: string;
  do {
    const letters = Array.from({ length: 4 }, () => SERIAL_LETTERS[randomInt(SERIAL_LETTERS.length)]);
    serial = `${letters.join('')}${teamNumber}`;
  } while (serial === previous);
  return serial;
}
