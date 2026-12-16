import http from "../../services/http";
import { withFileUrls } from "../../services/apiBase";

// Read-only access to the published academic catalogue. The public pages use these
// instead of hard-coded department and programme lists.

export async function fetchPublicCatalog(stream) {
  const response = await http.get("/public-catalog/departments", {
    params: stream ? { stream } : {},
  });
  return withFileUrls(response.data.data.departments ?? []);
}

export async function fetchPublicToppers(stream) {
  const response = await http.get("/public-catalog/toppers", {
    params: stream ? { stream } : {},
  });
  return withFileUrls(response.data.data.toppers ?? []);
}

// The home page can show every stream, or only one stream's toppers. Legacy
// toppers without a stream stay in the "All" list.
export function filterToppersByStream(toppers = [], stream = "All") {
  if (!stream || stream === "All") return toppers;
  return toppers.filter((topper) => topper.stream === stream);
}

// The home page shows one list per level. Everything that is not a postgraduate
// award is grouped as undergraduate.
const isPostgraduate = (level) => /post|ph\.?\s?d|pg\s+diploma/i.test(String(level ?? ""));

export function groupProgrammes(departments = []) {
  const grouped = { ug: [], pg: [] };
  const seen = new Set();
  for (const department of departments) {
    for (const program of department.programs ?? []) {
      const name = String(program.name ?? "").trim();
      if (!name) continue;
      const tab = isPostgraduate(program.level) ? "pg" : "ug";
      const key = `${tab}|${name.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      grouped[tab].push(name);
    }
  }
  return grouped;
}
