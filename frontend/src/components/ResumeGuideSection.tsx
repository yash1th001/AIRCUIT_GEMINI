import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";

const dos = [
  "Use a clean, single-column layout that is easy for applicant tracking systems to read.",
  "Describe achievements with specific numbers, percentages, time saved, revenue, or scope.",
  "Tailor the summary, skills, and experience bullets for each role.",
  "Use familiar headings such as Experience, Education, Skills, and Certifications.",
  "Keep the document concise. One page is usually enough for early-career applicants; two pages can be appropriate for experienced candidates.",
  "Start experience bullets with clear action verbs.",
  "Use relevant language from the job description when it accurately describes your experience.",
  "Keep dates, punctuation, spacing, and capitalization consistent.",
  "Use a professional email address and a current LinkedIn URL.",
  "Proofread the final document before submitting it.",
];

const donts = [
  "Do not use graphics, tables, columns, or text boxes for important information.",
  "Do not place contact details in headers or footers.",
  "Avoid decorative fonts, excessive color, and dense blocks of text.",
  "Leave out a photo unless the employer or local convention specifically requires one.",
  "Avoid personal pronouns and vague claims that cannot be supported.",
  "Remove personal details that are not relevant to the role.",
  "Replace phrases such as responsible for with a specific action and result.",
  "Write out an abbreviation the first time it appears when the term is not universally understood.",
  "Do not list references on the resume unless requested.",
  "Do not include salary information.",
];

const sections = [
  ["01", "Contact information", "Use your name, phone, email, LinkedIn, and city or region. A full street address is not necessary."],
  ["02", "Professional summary", "Write three or four lines that connect your strongest qualifications to the role you want."],
  ["03", "Work experience", "Use reverse chronological order. Include employer, title, dates, and achievement-focused bullets."],
  ["04", "Education", "List the degree, institution, and graduation date. Add academic detail only when it strengthens your application."],
  ["05", "Skills", "Group relevant technical, functional, and language skills so a recruiter can scan them quickly."],
  ["06", "Additional sections", "Add certifications, projects, publications, languages, or volunteer work only when they support the target role."],
];

const tips = [
  ["File format", "Use PDF or DOCX unless the application gives different instructions. Avoid scanned documents."],
  ["Job language", "Use the employer's terminology when it is truthful and relevant to your experience."],
  ["Typography", "Choose a readable font and keep the font sizes, margins, and line spacing consistent."],
  ["Final check", "Open the exported file, check every page, and confirm that links and dates are correct."],
];

const ResumeGuideSection = () => (
  <section id="guide" className="border-t border-border bg-background py-16 lg:py-24">
    <div className="container mx-auto px-4">
      <header className="mx-auto mb-12 max-w-3xl border-b border-border pb-8">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-primary">Resume guide</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-foreground md:text-5xl">A practical resume standard</h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground">
          Use this guide to make your resume clear to people and readable by applicant tracking systems. Focus on evidence, relevance, and consistent formatting.
        </p>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-2">
        <Card className="border-t-4 border-t-score-excellent shadow-sm">
          <CardHeader>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-score-excellent">Do</p>
            <CardTitle className="mt-2 text-2xl">Make the important information easy to find</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-4 text-sm leading-6 text-foreground">
              {dos.map((item, index) => <li key={item} className="border-b border-border pb-4 last:border-0 last:pb-0"><span className="mr-3 font-mono text-xs text-muted-foreground">{String(index + 1).padStart(2, "0")}</span>{item}</li>)}
            </ol>
          </CardContent>
        </Card>

        <Card className="border-t-4 border-t-score-poor shadow-sm">
          <CardHeader>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-score-poor">Avoid</p>
            <CardTitle className="mt-2 text-2xl">Remove distractions and unsupported claims</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-4 text-sm leading-6 text-foreground">
              {donts.map((item, index) => <li key={item} className="border-b border-border pb-4 last:border-0 last:pb-0"><span className="mr-3 font-mono text-xs text-muted-foreground">{String(index + 1).padStart(2, "0")}</span>{item}</li>)}
            </ol>
          </CardContent>
        </Card>
      </div>

      <section className="mx-auto mt-16 max-w-6xl">
        <div className="mb-6 max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-primary">Recommended order</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight">Build the document around the reader</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Each section should answer a practical question about your fit for the role.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {sections.map(([number, title, description]) => (
            <Card key={number} className="shadow-sm">
              <CardContent className="p-5">
                <p className="font-mono text-xs text-muted-foreground">{number}</p>
                <h3 className="mt-4 font-semibold text-foreground">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-4xl border-y border-border py-10">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-primary">Before you submit</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight">Four final checks</h2>
        <div className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2">
          {tips.map(([title, description]) => <div key={title}><h3 className="font-medium text-foreground">{title}</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p></div>)}
        </div>
      </section>
    </div>
  </section>
);

export default ResumeGuideSection;
