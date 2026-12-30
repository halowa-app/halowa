import test from 'node:test';
import assert from 'node:assert/strict';
import { haloCode, compactCode, inviteLink, parseHaloCode } from '../miniapp/haloId.js';

const IDS = [1, 2, 9000, 9001, 123456789, 987654321, 7_123_456_789, 2 ** 40 - 1, 2 ** 40, 2 ** 52, Number.MAX_SAFE_INTEGER];

test('every ID round-trips through its code', () => {
  for (const id of IDS) {
    const code = haloCode(id);
    assert.match(code, /^[0-9A-HJKMNP-TV-Z]{3}(-[0-9A-HJKMNP-TV-Z]{1,3})+$/);
    assert.equal(parseHaloCode(code), id, `${id} → ${code}`);
  }
});

test('Telegram-sized IDs give short codes and neighbours look unrelated', () => {
  assert.equal(haloCode(123456789).length, 11); // 9 characters and two dashes
  assert.equal(haloCode(2 ** 40).length, 15); // 12 characters and three dashes
  const a = compactCode(9000);
  const b = compactCode(9001);
  assert.ok([...a].filter((char, i) => char !== b[i]).length >= 4, `${a} / ${b}`);
});

test('codes are read the way people type them', () => {
  const id = 123456789;
  const code = haloCode(id);
  for (const typed of [code.toLowerCase(), code.replace(/-/g, ''), ` ${code.replace(/-/g, ' ')} `, code.replace(/0/g, 'O').replace(/1/g, 'l')]) {
    assert.equal(parseHaloCode(typed), id, typed);
  }
  assert.equal(parseHaloCode(inviteLink(id)), id);
  assert.equal(parseHaloCode(`https://t.me/halowa_bot?startapp=add-${compactCode(id)}`), id);
  assert.equal(parseHaloCode(`https://app.example/?add=${compactCode(id)}`), id);
});

test('a single typo or a swap of two neighbours is refused', () => {
  const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  for (const id of [9000, 123456789, 7_123_456_789]) {
    const code = compactCode(id);
    for (let i = 0; i < code.length; i += 1) {
      for (const char of ALPHABET) {
        if (char === code[i]) continue;
        assert.equal(parseHaloCode(code.slice(0, i) + char + code.slice(i + 1)), null, `typo at ${i}`);
      }
      if (i + 1 < code.length && code[i] !== code[i + 1]) {
        assert.equal(parseHaloCode(code.slice(0, i) + code[i + 1] + code[i] + code.slice(i + 2)), null, `swap at ${i}`);
      }
    }
  }
});

test('other input is refused', () => {
  for (const value of ['', '9000', '123456789', 'hello', 'ABC-DEF', null, undefined, 'https://t.me/halowa_bot?start=hello']) {
    assert.equal(parseHaloCode(value), null, String(value));
  }
});
