// The fee receipts follow the college's printed ones; missing values, refunds and test payments are said plainly.
import { feeReceiptPdf } from '../src/utils/feeReceiptPdf.js';
import { amountInWords, examMonth, lastAttempt, patternYear } from '../src/utils/collegePrint.js';

const drawn = (pdf) => [...pdf.toString('latin1').matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((m) => m[1].replace(/\\([\\()])/g, '$1'));
const base = { receiptNumber: 'RCT-2026-27-000001', amountPaise: 1200000, paidAt: new Date('2026-06-15T13:36:00Z'), gateway: 'razorpay', status: 'paid', academicYear: '2026-27' };

test('the admission slip is printed twice, with N.A. for what is not known', () => {
  const lines = drawn(feeReceiptPdf({ ...base, purpose: 'admission', payerName: 'Riya Patil', divisionType: 'P.N.G.', level: 'Undergraduate', className: 'T.Y. B.Sc.' }));
  expect(lines.filter((l) => l === 'College/Student Copy')).toHaveLength(2);
  expect(lines).toEqual(expect.arrayContaining(['Razorpay Payment Gateway', 'RIYA PATIL', '15/06/2026 07:06 PM', 'Academic Year (2026-2027) - P.N.G. - U.G. - T.Y. B.Sc.', 'PAID', '12000.00/-', 'N.A.']));
  expect(lines.join(' ')).not.toMatch(/TEST PAYMENT|undefined|null/);
});

test('a refunded payment never prints PAID', () => {
  const refunded = { ...base, status: 'refunded', refundedPaise: 1200000 };
  const slip = drawn(feeReceiptPdf({ ...refunded, purpose: 'admission' }));
  expect(slip).toContain('REFUNDED');
  expect(slip).not.toContain('PAID');
  expect(drawn(feeReceiptPdf({ ...refunded, purpose: 'exam' })).join(' ')).toMatch(/REFUNDED: Rs\. 12,000\.00/);
});

test('amounts in words', () => {
  expect(amountInWords(246500)).toBe('Two Thousand Four Hundred Sixty Five');
  expect(amountInWords(10000000)).toBe('One Lakh');
  expect(amountInWords(1205180)).toBe('Twelve Thousand Fifty One And Eighty Paise');
});

test('exam month, pattern and last attempt', () => {
  expect(examMonth({ schedule: [{ date: '2026-04-16' }, { date: '2026-03-25' }, {}] })).toBe('Apr-2026');
  expect(examMonth({ schedule: [], examEndsAt: '2026-10-30' })).toBe('Oct-2026');
  expect(examMonth({})).toBeNull();
  expect(patternYear('2024-25', 1)).toBe(2024);
  expect(patternYear('2026-27', 2)).toBe(2025);
  expect(patternYear(undefined)).toBeNull();
  expect(lastAttempt('Apr-2026', 2024, 3)).toBe('Apr-2029');
});
