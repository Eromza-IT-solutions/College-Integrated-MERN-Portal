// Syllabus data for Abeda Inamdar Senior College (copied from
// https://abedainamdarcollege.org.in/syllabus).
//
// Each programme row: { name, fy, sy, ty }
// Each year cell is either `null` (nothing uploaded yet) or an array of
// { label, url } links. Update this file when new PDFs are published.

const BASE = "https://abedainamdarcollege.org.in/assets/pdf/";

// one "Download" link
const dl = (path, label = "Download") => [{ label, url: BASE + path }];
// several labelled links in one cell (e.g. specialisations)
const multi = (...pairs) => pairs.map(([label, path]) => ({ label, url: BASE + path }));

const row = (name, fy = null, sy = null, ty = null) => ({ name, fy, sy, ty });

/* ------------------------------------------------------------------ */
/*  Syllabus 2026 (NEP 2.0) – only First Year / Part I uploaded so far */
/* ------------------------------------------------------------------ */
const syllabus2026 = [
  {
    faculty: "Faculty of Arts",
    programmes: [
      row("Arabic", dl("nep2/Arabic Syllabus For FYBA25-26(Semester I,II).pdf")),
      row("BA Economics", dl("nep2/FYBA Economics Syllabus Final - NEP 2026 Pattern - wef 2026-27.pdf")),
      row("MA Economics", dl("nep2/MA and BA Honours Syllabus - 2026 & 2023 Pattern - wef 2026-27.pdf")),
      row("BA English", dl("nep2/BA English NEP 2.0.pdf")),
      row("MA English", dl("nep/arts/SY/MA-I-English-NEP.pdf")),
      row("History", dl("nep/arts/F.Y.B.A. History NEP 2023-24.pdf")),
      row("Hindi", dl("nep/arts/F.Y.B.A. Hindi NEP 2023-24.pdf")),
      row("Marathi", dl("nep2/FY BA Marathi MIN Syllabus NEP 2026.pdf")),
      row("BA Political Science", dl("nep2/FYBA SYLLABUS 2026-27.pdf")),
      row("MA Political Science", dl("nep2/MA-I Sem-I NEP PG Pol. Sci Syllabus 2026.pdf")),
      row("BA Psychology", dl("nep2/FYBA Psychology Syllabus_NEP_AY 2026-27.pdf")),
      row("MA Psychology", dl("nep2/MA1_Psychology AY 2026-27.pdf")),
      row("BA Sociology", dl("nep2/Sociology/NEP 2.0 FYBA Sociology Syllabus.pdf")),
      row("MA Sociology", dl("nep2/Sociology/NEP 2.0 MA Sociology Part I (Sem I ) Syllabus 2026-27.pdf")),
      row("BA Urdu", dl("nep2/FYBA Urdu Sem I Syllabus NEP 2026-2027.pdf")),
      row("MA Urdu", dl("nep/arts/M.A.-I Urdu NEP 2023-24 .pdf")),
    ],
  },
  {
    faculty: "Faculty of Science",
    programmes: [
      row("BCA (Science)", dl("nep2/BCA Science 2026.pdf")),
      row("Biotechnology", dl("nep2/F.Y.B.Sc. Biotechnology NEP II 2026.pdf")),
      row("Botany", dl("nep2/BSc Botany sem I NEP 2 2026.pdf")),
      row("B.Sc. Chemistry", dl("nep2/chem/F.Y.B.Sc._Chemistry_Syllabus_2026_pattern.pdf")),
      row("M.Sc. Biochemistry", dl("nep2/chem/F.Y.M.Sc. Biochemistry_Syllabus_2026 Pattern_AISC_2026-27.pdf")),
      row("M.Sc. Analytical Chemistry", dl("nep2/chem/MSc I Chemistry NEP syllabus 2026.pdf")),
      row("M.Sc. Organic Chemistry", dl("nep2/chem/MSc I Chemistry NEP syllabus 2026.pdf")),
      row("B.Sc. Computer Science", dl("nep2/F.Y.B.Sc(CS)-2026.pdf")),
      row("M.Sc. Computer Science", dl("nep2/M.Sc(CS)_PART_I-Syllabus.pdf")),
      row("Electronics", dl("nep2/Electronics 2026.pdf")),
      row("Environmental Science", dl("nep2/F.Y. EVS_Semester I and II syllabus 26-27.pdf")),
      row("B.Sc. Mathematics", dl("nep2/F.Y.B.Sc Mathematics 2026 pattern.pdf")),
      row("M.Sc. Mathematics", dl("nep2/Revised NEP Syllabus of M.Sc-I(Mathematics).pdf")),
      row("B.Sc. Microbiology", dl("nep2/FYBSc Microbiology syllabus 2026-27.pdf")),
      row("M.Sc. Microbiology", dl("nep2/M.Sc. I Microbiology Syllabus 2026-27.pdf")),
      row("Physics", dl("nep2/Syllabus_NEP2.0_FYBSc_Physics__2026-2027.pdf")),
      row("Statistics", dl("nep2/Statistics Minor - Sem I and II (NEP-II 2026 Pattern) Syllabus.pdf")),
      row("Zoology", dl("nep2/Fy sem I Zoology 2026 syllabus.pdf")),
    ],
  },
  {
    faculty: "Faculty of Commerce",
    programmes: [
      row("BBA", dl("nep/Commerce/F.Y.B.B.A. NEP 2023-24.pdf")),
      row("BBA (CA)", dl("nep2/FYBCom(CA)_Syllabus2026.pdf")),
      row("B.Com.", dl("nep/Commerce/F.Y.B.Com. NEP 2023-24.pdf")),
      row("M.Com.", dl("nep/Commerce/M.Com.-I 2023-24.pdf")),
    ],
  },
];

/* ------------------------------------------------------------------ */
/*  Syllabus 2023 (NEP 2023 pattern)                                   */
/* ------------------------------------------------------------------ */
const syllabus2023 = [
  {
    faculty: "Faculty of Arts",
    programmes: [
      row(
        "Arabic",
        dl("nep/arts/F.Y.B.A Arabic NEP 2023-24.pdf"),
        dl("nep/arts/SY/Arabic_SYBA _NEP_Syllabus_2024-25.pdf"),
        dl("nep/arts/TY/TYBA (V) Final syllabus 2025-2026.pdf")
      ),
      row(
        "BA Economics",
        dl("nep/arts/F.Y.B.A. Economics NEP 2023-24.pdf"),
        dl("nep/arts/SY/Economics_SYBA _Sem_III_IV_NEP_Syllabus_from_2024-25.pdf"),
        dl("nep/arts/TY/Economics_SYBA _Sem_V_VI_NEP_Syllabus_from_2024-25.pdf")
      ),
      row("MA Economics", dl("nep/arts/MA_Economics_I.pdf"), dl("nep/arts/SY/MA_Economics_II.pdf")),
      row(
        "BA English",
        dl("nep/arts/F.Y.B.A. English NEP 2023-24.pdf"),
        dl("nep/arts/SY/SYBA-English-NEP.pdf"),
        dl("nep/arts/TY/TYBA-NEP-English-Semester V.pdf")
      ),
      row("MA English", dl("nep/arts/SY/MA-I-English-NEP.pdf"), dl("nep/arts/SY/MA-II-English-NEP.pdf")),
      row(
        "History",
        dl("nep/arts/F.Y.B.A. History NEP 2023-24.pdf"),
        dl("nep/arts/SY/S. Y. B. A. History Syllabus Sem III (NEP).pdf")
      ),
      row(
        "Hindi",
        dl("nep/arts/F.Y.B.A. Hindi NEP 2023-24.pdf"),
        dl("nep/arts/SY/SYBA NEP Hindi SYLLABUS Sem-III 24-25.pdf")
      ),
      row(
        "Marathi",
        dl("nep/arts/F.Y.B.A. Marathi NEP 2023-24.pdf"),
        dl("nep/arts/SY/Marathi NEP SYLLABUS 2024-25.pdf")
      ),
      row(
        "BA Political Science",
        dl("nep/arts/F.Y.B.A. Political Science NEP 2023-24.pdf"),
        dl("nep/arts/SY/SYBA Political Science Sem-III NEP Syllabus from 2024-25.pdf"),
        dl("nep/arts/TY/T_Y_B_A_Political_Science.pdf")
      ),
      row(
        "MA Political Science",
        dl("nep/arts/M.A.-I Poltical Science NEP 2023-24.pdf"),
        dl("nep/arts/SY/MA-II Political Science Sem -III NEP Syllabus from 2024-25.pdf")
      ),
      row(
        "BA Psychology",
        dl("nep/arts/F.Y.B.A. Psychology NEP 2023-24.pdf"),
        dl("nep/arts/SY/NEP_Syllabus_Psychology_SYBA - Sem 3.pdf"),
        dl("nep/arts/TY/TYBA_Psychology Sem 5.pdf")
      ),
      row(
        "MA Psychology",
        dl("nep/arts/M.A.-I Psychology NEP 2023-24.pdf"),
        dl("nep/arts/SY/NEP_Syllabus_Psychology_MA2-24-25-Sem III.pdf")
      ),
      row(
        "BA Sociology",
        dl("nep/arts/F.Y.B.A. Sociology NEP 2023-24.pdf"),
        dl("nep/arts/SY/Sociology SYBA SEM III (NEP 2024-2025).pdf")
      ),
      row(
        "MA Sociology",
        // NOTE: the live site points MA Sociology Part I at the FYBA file – verify.
        dl("nep/arts/F.Y.B.A. Sociology NEP 2023-24.pdf"),
        dl("nep/arts/SY/MA Sociology Part II (Sem III and Sem IV).pdf")
      ),
      row(
        "BA Urdu",
        dl("nep/arts/F.Y.B.A. Urdu NEP 2023-24.pdf"),
        dl("nep/arts/SY/SYBA Urdu NEP Syllabus 2024-25.pdf"),
        dl("nep/arts/TY/TYBA Urdu.pdf")
      ),
      row("MA Urdu", dl("nep/arts/M.A.-I Urdu NEP 2023-24 .pdf"), dl("nep/arts/SY/MA_Urdu_Syllabus_2024-2025.pdf")),
    ],
  },
  {
    faculty: "Faculty of Commerce",
    programmes: [
      row(
        "BBA",
        dl("nep/Commerce/F.Y.B.B.A. NEP 2023-24.pdf"),
        multi(
          ["Sem III – FM", "nep/Commerce/SY/SEMESTER-III-BBA-FINANCIAL MANAGEMENT.pdf"],
          ["Sem III – HRM", "nep/Commerce/SY/SEMESTER-III-BBA-HUMAN RESOURCE MANAGEMENT.pdf"],
          ["Sem III – MM", "nep/Commerce/SY/SEMESTER-III-BBA-MARKETING MANAGEMENT.pdf"],
          ["Sem IV – FM", "nep/Commerce/SY/SEMESTER-IV-BBA-FINANCIAL MANAGEMENT.pdf"],
          ["Sem IV – HRM", "nep/Commerce/SY/SEMESTER-IV-BBA-HUMAN RESOURCE MANAGEMENT.pdf"],
          ["Sem IV – MM", "nep/Commerce/SY/SEMESTER-IV-BBA-MARKETING MANAGEMENT.pdf"]
        )
      ),
      row(
        "BBA (CA)",
        dl("nep/Commerce/F.Y.B.B.A(C.A.) NEP 2023-24.pdf"),
        dl("nep/Commerce/SY/SYBBA(CA)_Syllabus.pdf"),
        dl("nep/Commerce/TY/TYBBA_CA.pdf")
      ),
      row(
        "B.Com.",
        dl("nep/Commerce/F.Y.B.Com. NEP 2023-24.pdf"),
        multi(
          ["Costing", "nep/Commerce/SY/SYBCOM SEM 3 & 4 NEP SYLLABUS (COSTING).pdf"],
          ["Marketing", "nep/Commerce/SY/SYBCOM SEM 3 & 4 NEP SYLLABUS (MARKETING ).pdf"]
        ),
        multi(
          ["Costing", "nep/Commerce/TY/Syllabus TYBCOM Costing.pdf"],
          ["Marketing", "nep/Commerce/TY/Syllabus TYBCOM Marketing.pdf"]
        )
      ),
      row(
        "M.Com.",
        dl("nep/Commerce/M.Com.-I 2023-24.pdf"),
        multi(
          ["Business Admin", "nep/Commerce/SY/S.Y.M.COM SEM-III & IV (BUS ADMN).pdf"],
          ["CMA", "nep/Commerce/SY/S.Y.M.COM SEM-III & IV (CMA).pdf"]
        )
      ),
    ],
  },
  {
    faculty: "Faculty of Science",
    programmes: [
      row(
        "BCA (Science)",
        dl("nep/Science/F.Y.BCA(Science) NEP 2023-24.pdf"),
        dl("nep/Science/SY/SYBCA(Science)-NEP.pdf"),
        dl("nep/Science/TY/TY_BCA_NEP_2023-24.pdf")
      ),
      row(
        "Biotechnology",
        dl("nep/Science/F.Y.B.Sc. Biotechnology NEP 2023-24.pdf"),
        dl("nep/Science/SY/SYBSc _Minor Biotechnology NEP Syllabus.pdf"),
        dl("nep/Science/TY/tybiotech.pdf")
      ),
      row(
        "Botany",
        dl("nep/Science/F.Y.B.Sc. Botany NEP 2023-24.pdf"),
        dl("nep/Science/SY/BSc. Botany Sem III and IV Courses.pdf"),
        dl("nep/Science/TY/T.Y.B.Sc. Botany Minor Syllabus Sem V-VI.pdf")
      ),
      row(
        "B.Sc. Chemistry",
        dl("nep/Science/F.Y.B.Sc. Chemistry NEP 2023-24.pdf"),
        dl("nep/Science/SY/S.Y.B.Sc. Chemistry Syllabus NEP 2024-25.pdf"),
        dl("nep/Science/TY/TYBSc Chemistry Syllabus.pdf")
      ),
      row(
        "M.Sc. Biochemistry",
        dl("nep/Science/F. Y. M_Sc_Biochemistry_Syllabus_2023 Pattern 2025-2026.pdf"),
        dl("nep/Science/SY/S. Y. M. Sc. Biochemistry Syllabus_2023 Pattern_AISC_2026-2027.pdf")
      ),
      row(
        "M.Sc. Analytical Chemistry",
        dl("nep/Science/M.Sc.-I Chemistry NEP 2023-24.pdf"),
        dl("nep/Science/SY/M.Sc.Part-II Analytical Chemistry Syllabus NEP 2024-2025.pdf")
      ),
      row(
        "M.Sc. Organic Chemistry",
        dl("nep/Science/M.Sc.-I Chemistry NEP 2023-24.pdf"),
        dl("nep/Science/SY/M Sc II Organic Chemistry NEP syllabus 2024 25.pdf")
      ),
      row(
        "Computer Science",
        dl("nep/Science/F.Y.B.Sc. Computer Science NEP 2023-24.pdf"),
        dl("nep/Science/SY/S.Y.B.Sc Computer Science _syllabus.pdf")
      ),
      row("Electronics", null, dl("nep/Science/SY/B.Sc. Electronic Science Syllabus.pdf")),
      row(
        "Environmental Science",
        dl("nep/Science/F.Y.B.Sc. Environmental Science NEP 2023-24.pdf"),
        dl("nep/Science/SY/EVS_S.Y._major_Sem III and IV_NEP_syllabus_with_IKS.pdf"),
        dl("nep/Science/TY/T.Y._5_6_EVS syllabus_25-26.pdf")
      ),
      row(
        "B.Sc. Mathematics",
        dl("nep/Science/F.Y.B.Sc. Maths NEP 2023-24.pdf"),
        dl("nep/Science/SY/S.Y.B.Sc. Mathematics Syllabus (Major).pdf"),
        dl("nep/Science/TY/T.Y.B.Sc (Mathematics).pdf")
      ),
      row(
        "M.Sc. Mathematics",
        dl("nep/Science/M.Sc.-I Mathematics NEP 2023-24.pdf"),
        dl("nep/Science/SY/M.Sc-II(Mathematics).pdf")
      ),
      row(
        "B.Sc. Microbiology",
        dl("nep/Science/F.Y.B.Sc. Microbiology NEP 2023-24.pdf"),
        dl("nep/Science/SY/S.Y.B.Sc. Microbiology Syllabus NEP 2024-25.pdf"),
        dl("nep/Science/TY/TYBSc Microbiology Sem V-VI syllabus 2025-26.pdf")
      ),
      row(
        "M.Sc. Microbiology",
        // NOTE: the live site reuses the B.Sc. files here – verify.
        dl("nep/Science/F.Y.B.Sc. Microbiology NEP 2023-24.pdf"),
        dl("nep/Science/SY/S.Y.B.Sc. Microbiology Syllabus NEP 2024-25.pdf")
      ),
      row(
        "Physics",
        dl("nep/Science/F.Y.B.Sc. Physics NEP 2023-24.pdf"),
        dl("nep/Science/SY/Physics NEP SY syllabus.pdf"),
        dl("nep/Science/TY/Physics_TY.pdf")
      ),
      row(
        "Statistics (BSc, BCS)",
        dl("nep/Science/F.Y.B.SC. Statistics NEP 2023-24.pdf"),
        dl("nep/Science/SY/SY_STATS.pdf")
      ),
      row(
        "Zoology",
        dl("nep/Science/F.Y.B.SC. Zoology NEP 2023-24.pdf"),
        dl("nep/Science/SY/Zoology_NEP SY_Sem III and IV_minor Zoology.pdf"),
        dl("nep/Science/TY/T.Y Zoology_Sem 5-6_Syllabi.pdf")
      ),
    ],
  },
];

export const SYLLABUS_SETS = [
  { id: "2026", title: "Syllabus 2026", note: "NEP 2.0 – First Year / Part I", faculties: syllabus2026 },
  { id: "2023", title: "Syllabus 2023", note: "NEP 2023 pattern", faculties: syllabus2023 },
];

export default SYLLABUS_SETS;