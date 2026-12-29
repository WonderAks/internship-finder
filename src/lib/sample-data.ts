import { classify } from "./etl/classifier";
import { contentHash } from "./etl/dedupe";
import { normalise } from "./etl/normalise";
import type { RawPosting, WorkplaceName } from "./etl/types";
import type { PrismaClient } from "@/generated/prisma/client";
import { bumpSearchVersion } from "./etl/pipeline";

/** The family is the ground truth for the relevance part of the benchmark. */
export type Family =
  | "backend" | "frontend" | "mobile" | "data-science" | "data-engineering" | "machine-learning" | "security" | "infrastructure"
  | "embedded" | "robotics" | "design" | "product" | "marketing" | "finance" | "people" | "research" | "games" | "sales";

type Role = { family: Family; title: string; team: string; does: string; learns: string; needs: string };

const ROLES: Role[] = [
  { family: "backend", title: "Backend Engineering Intern", team: "Platform", does: "Build and document REST services in Go and PostgreSQL that handle bookings for thousands of clinics.", learns: "how to design an API, review code and trace a slow query in production", needs: "Comfort with one server-side language such as Java, Python or Go, and basic SQL." },
  { family: "backend", title: "Software Engineer Intern, Payments", team: "Payments", does: "Add retry handling and audit trails to the Java and Spring Boot services that settle card payments.", learns: "how money moves between banks and why idempotency matters", needs: "Coursework in data structures, plus Java or Kotlin." },
  { family: "frontend", title: "Frontend Engineering Intern", team: "Web", does: "Ship accessible React and TypeScript components used on every page of our learning site.", learns: "performance budgets, design systems and keyboard testing", needs: "HTML, CSS and JavaScript, and a project you can show us." },
  { family: "frontend", title: "Web Developer Intern", team: "Growth Engineering", does: "Prototype and test new landing pages with Vue, GraphQL and Node.js.", learns: "how to run an A/B test and read its results", needs: "Solid JavaScript and an eye for layout." },
  { family: "mobile", title: "iOS Engineering Intern", team: "Mobile", does: "Improve offline maps in our Swift app for hikers.", learns: "how to profile memory and release through the App Store", needs: "Swift basics and curiosity about mobile interfaces." },
  { family: "mobile", title: "Android Developer Intern", team: "Mobile", does: "Rebuild the ticket wallet in Kotlin so that it opens in under a second.", learns: "Jetpack Compose, instrumentation tests and staged rollouts", needs: "Kotlin or Java and one small Android project." },
  { family: "data-science", title: "Data Science Intern", team: "Insights", does: "Use Python, pandas and SQL to explain why riders stop using our bike-share service.", learns: "how to turn a vague question into a statistical test", needs: "Statistics coursework and experience with notebooks." },
  { family: "data-science", title: "Product Analytics Intern", team: "Analytics", does: "Own a Tableau dashboard on student retention and present the findings every two weeks.", learns: "experiment design and data analysis with real, messy data", needs: "SQL and a clear way of explaining numbers." },
  { family: "data-engineering", title: "Data Engineering Intern", team: "Data Platform", does: "Move nightly batch jobs to Spark and Airflow pipelines and add data quality checks.", learns: "partitioning, streaming with Kafka and warehouse modelling", needs: "Python and SQL. Any exposure to AWS is a plus." },
  { family: "machine-learning", title: "Machine Learning Intern", team: "Applied AI", does: "Train and evaluate PyTorch models that spot crop disease in drone photos.", learns: "how to build a fair evaluation set and ship a model", needs: "Linear algebra, Python and a course in machine learning or computer vision." },
  { family: "machine-learning", title: "NLP Research Intern", team: "Language", does: "Compare retrieval methods for large language models on legal documents.", learns: "experiment tracking and careful error analysis", needs: "Experience with PyTorch or TensorFlow and natural language processing." },
  { family: "security", title: "Security Engineering Intern", team: "Trust", does: "Automate phishing checks and help with penetration testing of internal tools.", learns: "threat modelling and incident response", needs: "Interest in application security, Linux and scripting in Python." },
  { family: "infrastructure", title: "Site Reliability Engineering Intern", team: "Infrastructure", does: "Cut deployment time for services that run on Kubernetes and Docker in Google Cloud.", learns: "monitoring, capacity planning and calm incident handling", needs: "Linux, Git and some Go or Python." },
  { family: "embedded", title: "Embedded Software Intern", team: "Devices", does: "Write C++ firmware for a low-power air quality sensor.", learns: "RTOS scheduling and hardware debugging with an oscilloscope", needs: "C or C++ and one microcontroller project." },
  { family: "robotics", title: "Robotics Engineering Co-op", team: "Autonomy", does: "Tune the ROS navigation stack of a warehouse robot and test it on the floor.", learns: "sensor fusion, simulation and field testing", needs: "C++ or Python, and MATLAB or control theory coursework." },
  { family: "robotics", title: "Mechanical Engineering Intern", team: "Hardware", does: "Design and test gripper parts in SolidWorks, then run them until they break.", learns: "tolerances, rapid prototyping and test planning", needs: "CAD experience and workshop training." },
  { family: "design", title: "Product Design Intern", team: "Design", does: "Take one feature of our budgeting app from sketch to Figma prototype to launch.", learns: "critique, user research and working with engineers", needs: "A portfolio with two projects and the reasoning behind them." },
  { family: "design", title: "UX Research Intern", team: "Research", does: "Plan and run interviews with first-generation university students.", learns: "how to recruit participants and write findings people act on", needs: "Coursework in psychology, design or human-computer interaction." },
  { family: "product", title: "Product Management Intern", team: "Product", does: "Write the brief for a study-group feature and follow it through to release.", learns: "prioritisation, product management rituals and saying no politely", needs: "Clear writing and curiosity about why people use software." },
  { family: "marketing", title: "Marketing Intern", team: "Brand", does: "Plan social campaigns for a reusable packaging company and measure what worked.", learns: "SEO, campaign reporting and working with creators", needs: "Good writing. Photoshop or video editing is a bonus." },
  { family: "finance", title: "Finance Summer Analyst", team: "Corporate Finance", does: "Build financial models in Microsoft Excel that compare new store locations.", learns: "forecasting, accounting basics and presenting to leadership", needs: "Studying finance, economics or accounting." },
  { family: "people", title: "People Operations Intern", team: "People", does: "Improve onboarding for new starters across four offices.", learns: "human resources systems and running a survey well", needs: "Organisation, discretion and friendly writing." },
  { family: "games", title: "Gameplay Programming Intern", team: "Studio", does: "Prototype enemy behaviour in Unreal Engine for a cooperative puzzle game.", learns: "playtesting and working with artists and designers", needs: "C++ and a small game you have finished." },
  { family: "research", title: "Quantitative Research Intern", team: "Research", does: "Test ideas for pricing renewable energy contracts with R and Python.", learns: "time-series statistics and honest backtesting", needs: "A degree in progress in mathematics, statistics or physics." },
  { family: "sales", title: "Sales Development Intern", team: "Sales", does: "Research schools that could use our library software and keep Salesforce tidy.", learns: "how to start a conversation and handle a no", needs: "Confidence in talking to people and good notes." },
];

/** Every company is made up. ".example" domains can never belong to anybody. */
const COMPANIES = ["Juniper & Vale", "Northlight Labs", "Tern Mobility", "Openfold Health", "Brindle Games", "Saltmarsh Energy", "Paperkite", "Quarry Street Bank", "Lumen Orchard", "Halfmoon Robotics"];
const PLACES: { locations: string[]; workplace: WorkplaceName }[] = [
  { locations: ["London, United Kingdom"], workplace: "HYBRID" }, { locations: ["New York, NY"], workplace: "ONSITE" },
  { locations: ["Remote, United States"], workplace: "REMOTE" }, { locations: ["Berlin, Germany"], workplace: "HYBRID" },
  { locations: ["Bengaluru, India"], workplace: "ONSITE" }, { locations: ["San Francisco, CA", "Seattle, WA"], workplace: "HYBRID" },
  { locations: ["Remote, United Kingdom"], workplace: "REMOTE" }, { locations: ["Toronto, Canada"], workplace: "ONSITE" },
  { locations: ["Dublin, Ireland"], workplace: "HYBRID" }, { locations: ["Indianapolis, IN"], workplace: "ONSITE" },
];
const SEASONS = ["Summer 2027", "Autumn 2027"];

export type Sample = { raw: RawPosting; company: string; family: Family };

export function buildSamples(now = new Date()): Sample[] {
  return SEASONS.flatMap((season, round) =>
    ROLES.map((role, i) => {
      const n = round * ROLES.length + i;
      const place = PLACES[(n * 3 + round) % PLACES.length]!;
      const company = COMPANIES[(n * 7 + round * 3) % COMPANIES.length]!;
      const weeks = round === 0 ? 12 : 16;
      return {
        family: role.family,
        company,
        raw: {
          externalId: `sample-${String(n + 1).padStart(3, "0")}`,
          title: `${role.title} (${season})`,
          description:
            `This is a sample posting. The company and the role are made up.\n\nAbout the role\n\n${role.does} ` +
            `You will join the ${role.team} team at ${company} for ${weeks} weeks as a paid intern.\n\n` +
            `What you will learn\n\nYou will learn ${role.learns}.\n\nWhat we look for\n\n• ${role.needs}\n• Currently enrolled at a university or college.`,
          department: role.team,
          commitment: "Internship",
          labels: [],
          locations: place.locations,
          workplace: place.workplace,
          url: `https://jobs.example/${n + 1}`,
          // Spread over about ten weeks so that every date filter has something to show.
          postedAt: new Date(now.getTime() - (n * n * 0.03 + 0.2) * 86_400_000),
          updatedAt: null,
        },
      };
    }),
  );
}

/** Replaces the sample postings. Live postings are never touched. */
export async function seedSamples(db: PrismaClient, now = new Date()): Promise<number> {
  const rows = buildSamples(now).map(({ raw, company }) => {
    const posting = normalise(raw, company, classify(raw));
    return { ...posting, provider: "SAMPLE" as const, board: "sample", skillsText: posting.skills.join(" "), contentHash: contentHash(posting), isSample: true };
  });
  await db.$transaction(async (tx) => {
    // Upserts keep the ids stable, so samples a visitor saved survive a restart.
    for (const row of rows) {
      const { provider, board, externalId } = row;
      await tx.job.upsert({ where: { provider_board_externalId: { provider, board, externalId } }, create: row, update: row });
    }
    await tx.job.deleteMany({ where: { isSample: true, externalId: { notIn: rows.map((r) => r.externalId) } } });
  }, { timeout: 30_000 });
  await bumpSearchVersion(db);
  return rows.length;
}
