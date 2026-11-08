import { isValidE164, maskPhone, normalizePhone, waIdToPhone } from './phone';

describe('phone utilities', () => {
  describe('normalizePhone', () => {
    it('keeps an already normalized E.164 number unchanged', () => {
      expect(normalizePhone('+14155550123')).toBe('+14155550123');
    });

    it('strips spaces, dots, parentheses, and dashes', () => {
      expect(normalizePhone('+1 (415) 555-0123')).toBe('+14155550123');
    });

    it('converts the international 00 prefix to a plus sign', () => {
      expect(normalizePhone('0044 20 7946 0958')).toBe('+442079460958');
    });

    it('adds a leading plus when the input has none', () => {
      expect(normalizePhone('14155550123')).toBe('+14155550123');
    });

    it('trims surrounding whitespace', () => {
      expect(normalizePhone('  +14155550123  ')).toBe('+14155550123');
    });
  });

  describe('isValidE164', () => {
    it.each(['+14155550123', '+442079460958', '+1234567'])('accepts %s', (value) => {
      expect(isValidE164(value)).toBe(true);
    });

    it.each(['14155550123', '+0123456789', '+12', 'not-a-phone', '+1234567890123456'])(
      'rejects %s',
      (value) => {
        expect(isValidE164(value)).toBe(false);
      },
    );
  });

  describe('maskPhone', () => {
    it('masks the middle of a long number', () => {
      expect(maskPhone('+14155550123')).toBe('+14••••123');
    });

    it('leaves short values untouched', () => {
      expect(maskPhone('+12345')).toBe('+12345');
    });
  });

  describe('waIdToPhone', () => {
    it('converts a WhatsApp wa_id to E.164', () => {
      expect(waIdToPhone('14155550123')).toBe('+14155550123');
    });

    it('strips non-digit characters', () => {
      expect(waIdToPhone('1-415-555-0123')).toBe('+14155550123');
    });
  });
});
