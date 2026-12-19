// Plain rules for paying the admission fee in installments. No database here, so they are easy to test.

/** Equal parts in whole rupees; the first part takes what is left over: 10,000.00 in 3 -> 3,334 + 3,333 + 3,333. */
function splitInstallments(totalPaise, count) {
  const part = Math.floor(totalPaise / count / 100) * 100;
  return Array.from({ length: count }, (_, i) => (i ? part : totalPaise - part * (count - 1)));
}

/** Admission fee still unpaid on an installment plan (paise). 0 without a plan: then the whole fee was paid at once. */
function installmentBalance(application) {
  const plan = application?.installmentPlan;
  return plan ? Math.max(0, application.feeAmountPaise - (plan.paidPaise || 0)) : 0;
}

/**
 * The full fee is needed for the exam form of the LAST semester of the year the student was admitted to (semester 2 for
 * F.Y., 4 for S.Y. ...) and any later one. Returns null when the student may go on, else the reason to show.
 */
function examFeeBlock(application, semester) {
  const balance = installmentBalance(application);
  if (!balance || semester < (application.yearOfStudy || 1) * 2) return null;
  return `₹${(balance / 100).toLocaleString('en-IN')} of your admission fee is still unpaid. Pay the remaining installments to fill the Semester ${semester} examination form.`;
}

export { splitInstallments, installmentBalance, examFeeBlock };
