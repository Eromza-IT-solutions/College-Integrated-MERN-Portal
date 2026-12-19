import asyncHandler from '../../utils/asyncHandler.js';
import { ok, paged } from './admission.helpers.js';
import { idParam, installmentDecisionBody, installmentQuery, installmentRequestBody, parse } from './admission.validation.js';
import { decideRequest, listRequests, myInstallments, requestInstallments } from './installments.service.js';

// GET /api/v1/admissions/installments/me
const mine = asyncHandler(async (req, res) => ok(req, res, await myInstallments(req)));

// POST /api/v1/admissions/installments/requests   { applicationId, installments, subject, message }
const request = asyncHandler(async (req, res) => ok(req, res, await requestInstallments(req, parse(installmentRequestBody, req.body)), 201));

// GET /api/v1/admissions/installments/requests?status=&page=&limit=
const list = asyncHandler(async (req, res) => {
  const result = await listRequests(req, parse(installmentQuery, req.query));
  ok(req, res, result.rows, 200, { ...paged(result), counts: result.counts });
});

// POST /api/v1/admissions/installments/requests/:id/decision   { approve, note? }
const decide = asyncHandler(async (req, res) => {
  ok(req, res, await decideRequest(req, parse(idParam, req.params.id), parse(installmentDecisionBody, req.body)));
});

export { mine, request, list, decide };
