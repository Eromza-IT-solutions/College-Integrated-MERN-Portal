const SEMESTERS = Array.from({ length: 8 }, (_, i) => i + 1);

// One class = one year of study of a program ("F.Y. B.B.A. Finance"). A one-year program is shown by its name alone.
export const classesOf = (programs) => programs.flatMap((p) => (p.years?.length ? p.years : [{ year: 1, label: "", semesters: SEMESTERS }])
  .map((y) => ({
    key: `${p._id}:${y.year}`,
    programId: p._id,
    semesters: y.semesters,
    label: p.years?.length > 1 ? `${y.label} ${p.name}` : p.name,
  })));
