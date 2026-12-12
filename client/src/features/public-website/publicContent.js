import { fetchPublicContent } from "../../services/websiteApi";
import http from "../../services/http";

// The public API returns at most 50 items at a time. The college has more courses,
// faculty and department events than that, so read every page of published content.
export async function fetchAllPublic(type) {
  const first = await fetchPublicContent(type, { page: 1, limit: 50 });
  const items = [...(first?.items ?? [])];
  const total = Number(first?.total ?? items.length);

  for (let page = 2; items.length < total && page <= 20; page += 1) {
    const next = await fetchPublicContent(type, { page, limit: 50 });
    const batch = next?.items ?? [];
    if (!batch.length) break;
    items.push(...batch);
  }

  return items;
}

// Public contact details (IGNOU cell, admission hours, WhatsApp, address) from System Settings.
export async function fetchPublicSiteSettings() {
  const response = await http.get("/public-site");
  return response.data?.data ?? {};
}
