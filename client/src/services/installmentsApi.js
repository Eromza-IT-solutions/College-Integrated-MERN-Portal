import http from "./http";

// Paying the admission fee in installments. The server checks every rule and works out every amount.

/** The signed-in applicant's / student's admission fee: plan, what is paid, latest request. null when there is none. */
export const fetchMyInstallments = async () => (await http.get("/admissions/installments/me")).data.data;

export const requestInstallments = async (body) => (await http.post("/admissions/installments/requests", body)).data.data;

/** Admission Admin: { items, meta } with meta.counts per status. */
export async function fetchInstallmentRequests(params = {}) {
  const { data } = await http.get("/admissions/installments/requests", { params });
  return { items: data.data, meta: data.meta || {} };
}

export const decideInstallmentRequest = async (id, { approve, note }) =>
  (await http.post(`/admissions/installments/requests/${id}/decision`, { approve, ...(note ? { note } : {}) })).data.data;
