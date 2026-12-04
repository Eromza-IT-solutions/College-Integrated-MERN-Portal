import DepartmentsPage, { IMG } from "./DepartmentsShared";

/*
  Department details, keyed by department id. BBA (202) is filled in
  from https://abedainamdarcollege.org.in/Departments_detail/d/202
  Add the others (201, 203, 204) in the same shape.
*/
const DETAILS = {
  202: {
    title: "DEPARTMENT OF BBA",
    profileImg: `${IMG}/event/daaee5d249690d491a424a669de30f7b.jpg`,
    profile:
      "The Department of Business Administration had a humble beginning in the year 2006. Since then, it has grown steadily boasting of a strong base of 350+ students. A unique feature of the department is its student diversity which includes students from across India as well as a good number of international scholarship students. The BBA course is a professional three-year degree which trains students aspiring for a career in business management. The specialisations available are Finance, Marketing and Human Resource Management. The department adopts interactive teaching methods that help students acquire knowledge and skills and form attitudes appropriate for managerial positions in business, industry, banking and corporate sector. The faculty members encourage students to participate in fests like Management Fiesta, Vibrant Week and other intercollegiate competitions. The department also organises industry visits to expose students to real life business situations. Regular Parent-Teaching meetings ensure parents are informed about their wards attendance and progress. B-Connect is a student’s business committee that simulates a business set up and uses role play to help students understand the roles of the Board of Directors and Business Managers. The task of organizing all the extra and co-curricular events of the department is delegated to the committee under the guidance of their teachers.",
    hod: {
      // The live page has no photo, phone or email for this HOD.
      photo: "",
      name: "Shah Afreen Munir",
      education: "MCOM",
      experience: "4 years",
      phone: "",
      email: "",
    },
    teachers: [
      {
        photo: `${IMG}/photos/Heena_Shaikh.jpeg`,
        name: "Ms. Heena Shaikh",
        education: "M.A. Economics",
        experience: "15 years",
      },
      {
        photo: `${IMG}/photos/uzma1.png`,
        name: "Ms. Uzma Shaikh",
        education: "MBA- Human Resources, UGC-NET, Pursuing PhD",
        experience: "8 years",
      },
    ],
    // The live page shows the "Events", "Student Achievements" and
    // "University Toppers" tabs for BBA but lists nothing under them yet.
    events: [],
    achievements: [],
  },
};

const FACULTY = {
  title: "Faculty of Commerce",
  departments: [
    { id: 201, name: "B.COM." },
    { id: 202, name: "BBA" },
    { id: 203, name: "BBA (CA)" },
    { id: 204, name: "M.COM." },
  ],
  details: DETAILS,
};

export default function CommerceDepartments({ onBack, initialDept }) {
  return <DepartmentsPage faculty={FACULTY} onBack={onBack} initialDept={initialDept} />;
}