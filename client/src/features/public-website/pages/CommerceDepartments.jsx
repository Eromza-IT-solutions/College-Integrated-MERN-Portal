import { useParams } from "react-router-dom";
import DepartmentsPage from "./DepartmentsShared";
import { useDepartmentContent } from "./useDepartmentContent";

const LOCATION = "Abeda Inamdar Senior College, Camp, Pune";

const DETAILS = {
  201: {
    title: "DEPARTMENT OF COMMERCE",
    displayName: "B.Com.",
    tagline: "Commerce education with specialisations, skills and career readiness.",
    stats: [
      { label: "Established 1991" },
      { label: "Undergraduate" },
      { label: "7 Faculty Members" },
      { label: "4 Specialisations" },
    ],
    programs: [
      {
        name: "B.Com.",
        level: "Undergraduate",
        duration: "3 Years",
        note: "Banking & Finance · Marketing Management · Cost & Works Accounting · Business Entrepreneurship",
      },
    ],
    location: LOCATION,
    contact: { email: "shailabootwala@azamcampus.org", phone: "9823045612", location: LOCATION },
    profile:
      "Established in 1991, the Department of Commerce is the largest department in the college. It offers B.Com. with specialisations in Banking and Finance, Marketing Management, Cost and Works Accounting, and Business Entrepreneurship. The department emphasises skill-oriented education, IT-enabled learning, and holistic personality development. Its annual CommFest brings together cultural, literary, sports and management events, while career counselling, competitive-exam guidance, guest lectures and industrial visits connect classroom learning with professional practice.",
    hod: {
      name: "Dr. Shaila Bootwala",
      education: "M.Com, M.Phil, Ph.D, GDC&A",
      experience: "31 years",
      phone: "9823045612",
      email: "shailabootwala@azamcampus.org",
    },
    teachers: [
      { name: "Dr. Shabana Shaikh", education: "M.Com, SET, Ph.D", experience: "18 years" },
      { name: "Mr. Imran Qureshi", education: "M.Com, NET, GDC&A", experience: "12 years" },
      { name: "Ms. Farheen Shaikh", education: "M.Com, SET", experience: "9 years" },
      { name: "Mr. Tarique Aziz", education: "M.Com, M.Phil", experience: "14 years" },
      { name: "Ms. Uzma Sayyed", education: "M.Com, NET", experience: "7 years" },
      { name: "Mr. Salman Mujawar", education: "M.Com", experience: "6 years" },
    ],
    events: [
      {
        name: "CommFest",
        incharge: "Department of Commerce",
        date: "",
        venue: "Abeda Inamdar Senior College",
        details: "Annual commerce fest featuring competitions, cultural performances and student engagement activities.",
      },
      {
        name: "Guest Lecture on Career Opportunities in Commerce",
        incharge: "Department of Commerce",
        date: "",
        venue: "Abeda Inamdar Senior College",
        details: "Career guidance session covering professional paths and higher education options for commerce students.",
      },
    ],
    achievements: [],
  },
  202: {
    title: "DEPARTMENT OF BUSINESS ADMINISTRATION",
    displayName: "BBA",
    tagline: "Management fundamentals, leadership and industry readiness.",
    stats: [
      { label: "Undergraduate" },
      { label: "3 Faculty Members" },
      { label: "Finance · Marketing · HR" },
    ],
    programs: [
      {
        name: "B.B.A.",
        level: "Undergraduate",
        duration: "3 Years",
        note: "Specialisations in Finance, Marketing and Human Resource Management",
      },
    ],
    location: LOCATION,
    contact: { email: "afreenmunir@azamcampus.org", phone: "9850123478", location: LOCATION },
    profile:
      "The Bachelor of Business Administration programme builds a foundation in management, leadership, communication and industry readiness. Students choose specialisations in Finance, Marketing or Human Resource Management. The department supplements classroom teaching with management fests, workshops, seminars and practical learning initiatives that develop confidence and professional judgement.",
    hod: {
      name: "Shah Afreen Munir",
      education: "MBA, NET",
      experience: "12 years",
      phone: "9850123478",
      email: "afreenmunir@azamcampus.org",
    },
    teachers: [
      { name: "Ms. Sana Shaikh", education: "MBA", experience: "6 years" },
      { name: "Mr. Danish Pathan", education: "MBA, NET", experience: "8 years" },
    ],
    events: [],
    achievements: [],
  },
  203: {
    title: "DEPARTMENT OF BUSINESS ADMINISTRATION (COMPUTER APPLICATIONS)",
    displayName: "BBA (CA)",
    tagline: "Business administration with a strong computer-applications core.",
    stats: [
      { label: "Established 2005" },
      { label: "Undergraduate" },
      { label: "6 Faculty Members" },
      { label: "Computer Applications" },
    ],
    programs: [
      {
        name: "B.B.A. (C.A.)",
        level: "Undergraduate",
        duration: "3 Years",
        note: "Business administration integrated with computer applications and IT skills",
      },
    ],
    location: LOCATION,
    contact: { email: "rosealif@gmail.com", phone: "9730073971", location: LOCATION },
    profile:
      "Established in 2005, the BBA (Computer Applications) department combines management education with modern computer laboratories, ICT-enabled classrooms and placement support in IT companies. Its calendar includes a fresher's party, lecture series, industry-expert seminars, sports competitions, Computer Week and industrial visits. B.C.A. Fiesta, theme days, orphanage visits and the farewell party give students regular opportunities to organise, perform and work as a team.",
    hod: {
      name: "Dr. Alifiya Jahagirdar",
      education: "Ph.D (Computer Science), MCS, M.Phil (Computer Science), SET",
      experience: "22 years",
      phone: "9730073971",
      email: "rosealif@gmail.com",
    },
    teachers: [
      { name: "Huma Mannan Sayyad", education: "M.Sc. Computer Science", experience: "19 years" },
      { name: "Mrs. Sameena Ashraf Jamadar", education: "M.C.A", experience: "9 years" },
      { name: "Ms. Insha Meerabaksh Shaikh", education: "M.C.A (Management)", experience: "9 years" },
      { name: "Shaikh Fatima Rafique", education: "M.Sc. (Computer Science)", experience: "11 years" },
      { name: "Mrs. Ashwini Paresh Thopte", education: "M.C.S", experience: "8 years" },
    ],
    events: [
      {
        name: "Poster and Model Competition",
        incharge: "Asst. Prof. Fatima Rafique Shaikh, Asst. Prof. Fatima M. Shaikh, Asst. Prof. Sameena Jamadar",
        date: "2019-12-23",
        venue: "B.C.A. Department",
        details: "Aimed to spark student interest, self-expression and active learning through poster and model making.",
      },
      {
        name: "Computer Networking Working Models Activity",
        incharge: "Asst. Prof. Ashwini Thopte",
        date: "2020-03-03",
        venue: "Lab 10",
        details: "Hands-on working-model activity to identify and nurture students' strengths and technical potential.",
      },
      {
        name: "Street Play on Technology",
        incharge: "Asst. Prof. Ashwini Thopte",
        date: "2019-12-24",
        venue: "Near Canteen & Dental College, Azam Campus",
        details: "Awareness street play highlighting over-reliance on technology and the importance of living in real moments.",
      },
      {
        name: "Welcome Meet of F.Y.B.B.A. (C.A.) 2019 Students",
        incharge: "Asst. Prof. Khalid Arshad",
        date: "2019-08-03",
        venue: "Assembly Hall",
        details: "Fresher's welcome event fostering a friendly environment, creativity, confidence and senior-junior bonding.",
      },
      {
        name: "PTA Meet for Parents of F.Y.B.B.A. (C.A.) 2019–20",
        incharge: "Asst. Prof. Ashwini Thopte, Asst. Prof. Alfiya Shahbad",
        date: "2019-09-14",
        venue: "Hi-Tech Hall",
        details: "Parent-Teacher Association session focusing on student progress, strengths and areas for improvement.",
      },
      {
        name: "Guest Lecture on Career Guidance 2018–19",
        incharge: "Asst. Prof. Ashwini Thopte",
        date: "2019-07-20",
        venue: "Pavilion 13",
        details: "Career guidance session aimed at identifying students' areas of excellence and supporting future pathways.",
      },
    ],
    achievements: [
      {
        name: "Ms. Ahmed Tayyeba Irshad",
        cls: "T.Y.B.B.A. (C.A.)",
        text: "Secured 8th Rank with 84.00% in T.Y.B.B.A. (C.A.) at Savitribai Phule Pune University.",
      },
    ],
  },
  204: {
    title: "DEPARTMENT OF COMMERCE (POSTGRADUATE)",
    displayName: "M.Com.",
    tagline: "Advanced commerce, research and professional specialisation.",
    stats: [
      { label: "Established 2013" },
      { label: "Postgraduate" },
      { label: "3 Faculty Members" },
      { label: "8 Achievers" },
    ],
    programs: [
      {
        name: "M.Com.",
        level: "Postgraduate",
        duration: "2 Years",
        note: "Four-semester SPPU CBCS programme; Advanced Cost Accounting & Cost System specialisation",
      },
    ],
    location: LOCATION,
    contact: { email: "shirinnaz.shaikh@azamcampus.org", phone: "9637817755", location: LOCATION },
    profile:
      "Started in 2013, the M.Com. department offers a two-year postgraduate programme under the SPPU Choice-Based Credit System. Students engage with modern commerce and trade trends, communication and presentation skills, personality development and competitive-exam preparation for Banking, Navy, Railways, UPSC and MPSC. The department runs SPPU skill-based courses with academics and industry experts, and organises workshops, industrial visits, seminars, guest lectures, minor research competitions, surveys, startup-ideation activities and awareness drives on sexual harassment and ragging.",
    hod: {
      name: "Ms. Shirin Naz Shaikh",
      education: "M.Com, M.Phil, G.D.C & A, NET",
      experience: "16 years",
      phone: "9637817755",
      email: "shirinnaz.shaikh@azamcampus.org",
    },
    teachers: [
      { name: "Asiya Pathan", education: "M.Com", experience: "5 years" },
      { name: "Dr. Sadia Merchant", education: "M.Com, M.Phil, Ph.D, SET", experience: "9 years" },
    ],
    events: [
      {
        name: "Human Values and Professional Ethics",
        incharge: "Prof. Shirin Naz Shaikh",
        date: "2020-01-10",
        venue: "Antique Building (A7)",
        details: "A 40-hour certificate course with Advocate Nasir Inamdar and Associates on professional ethics, human values and developmental skills; 40 students participated.",
      },
      {
        name: "Footwear Donation Drive with Barefoot Foundation",
        incharge: "Dr. Sadia Merchant",
        date: "2019-08-06",
        venue: "Green Auditorium",
        details: "Students and staff donated more than 500 pairs of footwear to the Barefoot Foundation for underprivileged communities as part of Teacher's Day celebrations.",
      },
      {
        name: "Research Report on Industrial Visit",
        incharge: "Prof. Ruksar Faizal Sharif",
        date: "2019-09-11",
        venue: "Industries in Pune",
        details: "M.Com I and II students studied costing and cost audit in Pune companies and presented their findings through reports and presentations.",
      },
      {
        name: "Fresher's Party and Teacher's Day Celebration",
        incharge: "M.Com Students",
        date: "2019-09-21",
        venue: "Assembly Hall",
        details: "Second-year M.Com students hosted fresher activities and Teacher's Day celebrations.",
      },
      {
        name: "Guest Lecture on Cyber Security",
        incharge: "Prof. Ruksar Faizal Sharif",
        date: "2020-01-25",
        venue: "Antique Building (A-7)",
        details: "Mr. Tanveer Mohammed Ilyas from the IT Department, Azam Campus, spoke on network and application safety, social media and mobile security.",
      },
      {
        name: "Guest Lecture on Basics of Stock Market",
        incharge: "Prof. Amreen Siddiqui",
        date: "2020-01-30",
        venue: "E-Library",
        details: "Mr. Anand Jain, Director of Global Institute, covered capital markets, share-market investing and an online trading demonstration for M.Com I and II.",
      },
      {
        name: "Commerce PG Orientation Programme",
        incharge: "Prof. Shirin Naz Shaikh",
        date: "2019-08-01",
        venue: "Hi-Tech Hall",
        details: "Orientation covering CBCS specialisations and skill/value-added certificate courses, with remarks by In-charge Principal Dr. Shaila Bootwala.",
      },
      {
        name: "Swachhata Hi Sewa: Plastic Waste Collection and Recycling Drive",
        incharge: "Dr. Sadia Merchant",
        date: "2019-09-11",
        venue: "Green Auditorium",
        details: "23 staff and 150 students collected over 30 kg of plastic waste, handed to Rudra Plastic Recycling Unit for poly fuel and road tarring.",
      },
      {
        name: "Certificate Course on Marketing Skills in Real Estate",
        incharge: "Prof. Ruksar Faizal Sharif",
        date: "2020-02-05",
        venue: "Hi-Tech Hall",
        details: "A 30-hour course with Shree Bal Developers for 40 participants, including Best Sales Deal awards and internships for ten students.",
      },
    ],
    achievements: [
      {
        name: "Ebrahim Saifuddin Nimuchwala",
        cls: "M.Com II 2017–18",
        text: "Cleared CS Finals examination (June 2017).",
      },
      {
        name: "Siddiqui Amreen Mohammed Yunus",
        cls: "M.Com II 2016–17",
        text: "1st Rank in Advanced Cost Accounting and Cost System and 2nd Rank in M.Com, SPPU.",
      },
      {
        name: "Contractor Tasneem Kaizer",
        cls: "M.Com II 2016–17",
        text: "3rd Rank in Advanced Cost Accounting & Cost System and 4th Rank in M.Com, SPPU.",
      },
      {
        name: "Pathan Asiya Mukhtar",
        cls: "M.Com II 2017–18",
        text: "1st Rank in Advanced Cost Accounting and Cost System and 4th Rank in M.Com, SPPU.",
      },
      {
        name: "Rananaware Komal Balasaheb",
        cls: "M.Com II 2017–18",
        text: "2nd Rank in Advanced Cost Accounting and Cost System and 5th Rank in M.Com, SPPU.",
      },
      {
        name: "Shaikh Saba Liyakat",
        cls: "M.Com II 2017–18",
        text: "3rd Rank in Advanced Cost Accounting and Cost System, M.Com, SPPU.",
      },
      {
        name: "Afnan Azad Shahab",
        cls: "M.Com II 2017–18",
        text: "5th Rank in Advanced Cost Accounting and Cost System, M.Com, SPPU.",
      },
      {
        name: "Kutchhi Naila Jaffar",
        cls: "M.Com II 2017–18",
        text: "9th Rank in Advanced Cost Accounting and Cost System, M.Com, SPPU.",
      },
      {
        name: "Dhanashree Vitthal Sawant",
        cls: "M.Com I",
        text: "1st Place at the 26th Senior Softball Championship, Chalisgaon, District Jalgaon (February 2020).",
      },
    ],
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

export default function CommerceDepartments({ initialDept }) {
  const { deptId } = useParams();
  const faculty = useDepartmentContent("Commerce", FACULTY);
  const resolved = initialDept ?? deptId ?? null;
  return <DepartmentsPage faculty={faculty} initialDept={resolved} />;
}
