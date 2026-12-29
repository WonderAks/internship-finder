import type { ClassifierInput } from "@/lib/etl/classifier";

const student = "Requirements: currently enrolled in a Bachelor's or Master's degree.";
const veteran = "Our founders have 20 years of experience. You bring 5+ years of relevant experience.";

/** Titles, employment types and categories seen on real boards in December 2026. Descriptions are written for the tests. */
export const CLASSIFIER_CASES: { input: ClassifierInput; expected: boolean }[] = [
  ...[
    "Software Engineering Intern (2027 Start) - Berlin", "Software Engineer, Intern (Summer or Winter)", "Product Internship",
    "Deployment Strategist, Internship - US Government", "High School Internship, Software Engineering (Summer 2027)",
    "PhD GenAI Research Scientist Intern", "Internal Audit Intern (Summer 2027)", "Internal Communications Intern (Summer 2027)",
    "Social Media Manager Intern - Summer 2027", "Community Manager Intern - Summer 2027", "People Partner Intern (Summer 2027)",
    "Product Management Intern (2027) - Amsterdam", "Technical Program Management Intern", "Intern Software Engineer (Summer 2027)",
    "Applied Research Intern (PhD / Graduate Co-op)", "Co-op, Mechanical Engineering", "Working Student - Tech",
    "Werkstudent*in Video Content (Paid Social)", "Stagiaire en ingénierie de la qualité terrain, matériel (été 2027)",
    "Praktikum Marketing (m/w/d)", "Contract Student Worker - Data Scientist (20 hrs wk)", "Investment Banking Summer Analyst",
    "Year at Palantir - Forward Deployed Software Engineer, Internship - Commercial",
  ].map((title) => ({ input: { title }, expected: true })),
  { input: { title: "2027 Summer Internship – Software Engineer", commitment: "Full Time", description: veteran }, expected: true },
  { input: { title: "Quantitative Research Intern (NLP)", commitment: "Full Time", description: veteran }, expected: true },
  { input: { title: "2028 Investment Analyst Summer Internship Program - US", commitment: "Part Time" }, expected: true },
  { input: { title: "Associate Consultant (R&D)", commitment: "Internship" }, expected: true },
  { input: { title: "Meritocracy Fellowship", commitment: "Internship" }, expected: true },
  { input: { title: "RF Trainee", commitment: "Fixed Term", labels: ["Internships"] }, expected: true },
  { input: { title: "MBA Rotational Program - Summer 2027", labels: ["Internships"], description: `${student} ${veteran}` }, expected: true },

  ...[
    "Internal Audit Manager", "International Tax Manager", "Web Engineer, International", "Internist (Primary Care)",
    "Software Engineer - Database Engine Internals", "Product Designer, Internal Tools", "Backend Engineer, Internationalisation",
    "Medewerker Interne Dienst (v/m/x)", "Intern Program Manager (12 month contract)", "University Recruiter, Interns",
    "Internship Coordinator", "Manager, Internship Programs", "Co-op Game Designer", "Senior Software Engineer",
    "Software Engineer, New Grad", "[2027] Software Engineer, Early Career", "Composite Apprentice", "Head of Americas Internal Audit",
    "Campus Crypto Researcher (Full-Time)", "Finance Fellow - Human Frontier Collective",
  ].map((title) => ({ input: { title }, expected: false })),
  { input: { title: "Neurodivergent Fellowship", commitment: "Full-time" }, expected: false },
  { input: { title: "Discover DRW - London", commitment: "Temporary (Fixed Term)", labels: ["Campus"],
      description: `This is a two-day visit, not an internship. ${student}` }, expected: false },
  { input: { title: "Graduate Quantitative Researcher (PhD)", labels: ["Campus"], description: student }, expected: false },
  { input: { title: "Solutions Engineer", description: "You will mentor our summer interns during the internship." }, expected: false },
  { input: { title: "Sales Development Representative - Summer 2027 Graduates (Boston)", commitment: "Full time",
      labels: ["University"], description: student }, expected: false },
  { input: { title: "Software Engineer, Data Model", labels: ["Early Career"], description: veteran }, expected: false },
  { input: { title: "Customer Experience Associate, Pathway", labels: ["EARLY TALENT AND INTERNSHIPS"] }, expected: false },
];
