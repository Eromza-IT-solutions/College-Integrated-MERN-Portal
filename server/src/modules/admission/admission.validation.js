import { z } from 'zod';
import AppError from '../../utils/AppError.js';
import {
  ADDRESS_PROOF_TYPES,
  INSTALLMENT_RULES,
  APPLICATION_STATUS_VALUES,
  DIVISION_TYPES,
  DOCUMENT_TYPES_VALUES,
  FEES_CATEGORIES,
  INSTALLMENT_REQUEST_STATUS_VALUES,
  SUBJECT_CATEGORIES,
} from '../../utils/constants.js';

const objectId = (label) =>
  z
    .string({
      required_error: `${label} is required`,
      invalid_type_error: `${label} must be text`,
    })
    .regex(/^[a-f\d]{24}$/i, `${label} is not a valid id`);

const createBody = z
  .object({
    academicYearId: objectId('academicYearId'),
    programId: objectId('programId'),
    yearOfStudy: z.coerce.number().int().min(1).max(10).default(1),
  })
  .passthrough();

const formBody = z.object({}).passthrough();

// One status ("submitted") or several, comma separated ("submitted,waitlisted").
const statusList = z
  .string()
  .trim()
  .min(1)
  .transform((value) => [...new Set(value.split(',').map((part) => part.trim()).filter(Boolean))])
  .refine((list) => list.length > 0 && list.every((s) => APPLICATION_STATUS_VALUES.includes(s)), {
    message: `status must be one or more of: ${APPLICATION_STATUS_VALUES.join(', ')}`,
  });

const listQuery = z
  .object({
    status: statusList.optional(),
    academicYearId: objectId('academicYearId').optional(),
    programId: objectId('programId').optional(),
    mobile: z.string().trim().regex(/^\d{10}$/, 'mobile must be 10 digits').optional(),
    // Application number, student name or e-mail. Matched as plain text, never as a pattern.
    search: z.string().trim().max(100).optional(),
    // Review state of the documents: pending (still to check), verified (approved), rejected (a document was rejected).
    documentStatus: z.enum(['pending', 'verified', 'rejected']).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

const statsQuery = z
  .object({
    academicYearId: objectId('academicYearId').optional(),
  })
  .strict();

// A new admission fee of one class, with the subjects to add to that class first (none when it already has subjects).
const feeStructureBody = z
  .object({
    academicYearId: objectId('academicYearId'),
    programId: objectId('programId'),
    yearOfStudy: z.number().int().min(1).max(10),
    divisionType: z.enum(DIVISION_TYPES),
    feesCategory: z.enum(FEES_CATEGORIES),
    amountPaise: z.number({ required_error: 'The fee amount is required' }).int().min(0).max(1_000_000_000),
    subjects: z
      .array(
        z
          .object({
            code: z.string().trim().min(1, 'The subject code is required').max(30).transform((v) => v.toUpperCase()),
            name: z.string().trim().min(2, 'The subject name is required').max(160),
            semester: z.number().int().min(1).max(12),
            category: z.enum(SUBJECT_CATEGORIES),
          })
          .strict()
      )
      .max(30)
      .default([]),
    // The subjects of this class ticked for the fee (GET /admissions/fees/subjects).
    subjectIds: z.array(objectId('subjectIds')).max(150).default([]),
  })
  .strict()
  .refine((b) => b.amountPaise > 0 || b.feesCategory === 'PM J&K SCH.', {
    path: ['amountPaise'],
    message: 'Enter a fee amount greater than zero', // only the PM J&K scholarship pays no fee
  })
  .refine((b) => b.subjects.every((s) => Math.ceil(s.semester / 2) === b.yearOfStudy), {
    path: ['subjects'],
    message: 'Each subject must be in a semester of the chosen year',
  });

// The details the document list depends on, while the form is still being filled in.
const documentRulesQuery = z
  .object({
    casteCategory: z.string().trim().max(40).optional(),
    feesCategory: z.string().trim().max(40).optional(),
    hasGap: z.enum(['true', 'false']).optional(),
  })
  .strict();

const subjectsQuery = z
  .object({
    programId: objectId('programId'),
    yearOfStudy: z.coerce.number().int().min(1).max(10).default(1),
  })
  .strict();

const subjectPicks = z.record(z.string(), z.array(objectId('subjectId')));

const uploadBody = z
  .object({
    type: z.enum(DOCUMENT_TYPES_VALUES, {
      errorMap: () => ({
        message: `type must be one of: ${DOCUMENT_TYPES_VALUES.join(', ')}`,
      }),
    }),
    width: z.coerce.number().int().min(1).optional(),
    height: z.coerce.number().int().min(1).optional(),
    // Local Address Proof only (required for it; checked in the service).
    proofType: z
      .enum(ADDRESS_PROOF_TYPES, {
        errorMap: () => ({ message: `proofType must be one of: ${ADDRESS_PROOF_TYPES.join(', ')}` }),
      })
      .optional(),
  })
  .strict();

const decisionBody = z
  .object({
    approve: z.boolean({
      required_error: 'approve is required',
      invalid_type_error: 'approve must be true or false',
    }),
    note: z.string().trim().max(500).optional(),
  })
  .strict()
  .superRefine((body, ctx) => {
    if (!body.approve && !body.note) {
      ctx.addIssue({
        code: 'custom',
        path: ['note'],
        message: 'Say why the document was rejected',
      });
    }
  });

const waitlistBody = z
  .object({
    note: z.string().trim().max(500).optional(),
  })
  .strict();

const noteBody = (what) =>
  z
    .object({
      note: z
        .string({ required_error: `note is required` })
        .trim()
        .min(1, `Say why the form is being ${what}`)
        .max(500),
    })
    .strict();

const cancelBody = z
  .object({
    reason: z
      .string({ required_error: 'reason is required' })
      .trim()
      .min(1, 'Say why the admission is being cancelled')
      .max(500),
  })
  .strict();

// A request to pay the admission fee in installments, written by the applicant like an email.
const installmentRequestBody = z
  .object({
    applicationId: objectId('applicationId'),
    installments: z.number({ required_error: 'Choose the number of installments', invalid_type_error: 'installments must be a number' })
      .int().min(INSTALLMENT_RULES.min).max(INSTALLMENT_RULES.max),
    subject: z.string({ required_error: 'subject is required' }).trim().min(3, 'Write a subject').max(150)
      .regex(/^[^\r\n]*$/, 'The subject must be one line'),
    message: z.string({ required_error: 'message is required' }).trim().min(20, 'Write your request (at least 20 letters)').max(2000),
  })
  .strict();

const installmentDecisionBody = z
  .object({ approve: z.boolean(), note: z.string().trim().max(500).optional() })
  .strict()
  .superRefine((body, ctx) => {
    if (!body.approve && !body.note) ctx.addIssue({ code: 'custom', path: ['note'], message: 'Say why the request is rejected' });
  });

const installmentQuery = z.object({
  status: z.enum(INSTALLMENT_REQUEST_STATUS_VALUES).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const idParam = objectId('id');

function parse(schema, input) {
  const result = schema.safeParse(input === undefined ? {} : input);
  if (result.success) return result.data;
  const errors = result.error.issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    message: issue.message,
  }));
  throw new AppError('Invalid request', 400, errors, 'VALIDATION_ERROR');
}

export {
  createBody,
  formBody,
  listQuery,
  statsQuery,
  feeStructureBody,
  subjectsQuery,
  documentRulesQuery,
  subjectPicks,
  uploadBody,
  decisionBody,
  waitlistBody,
  noteBody,
  cancelBody,
  installmentRequestBody,
  installmentDecisionBody,
  installmentQuery,
  idParam,
  parse,
};
