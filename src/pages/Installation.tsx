import { CalendarCheck, CheckCircle2, ClipboardCheck, ShieldCheck, Tv, Wind, Heater } from "lucide-react";
import { ButtonLink, CheckList, PageHero, Reveal, SectionHeading, SEO } from "../components/UI";
import EnquiryForm from "../components/EnquiryForm";

const installationOptions = [
  {
    title: "Air Conditioner Installation",
    icon: Wind,
    description: "Plan a suitable AC installation after reviewing the room, mounting position, pipe route, drainage and electrical points.",
    items: ["Split and window AC installation enquiries", "Site and mounting suitability assessment", "Electrical and drainage requirement review"],
  },
  {
    title: "TV & Home Appliance Setup",
    icon: Tv,
    description: "Discuss safe placement, mounting and initial setup requirements for eligible home appliances.",
    items: ["Television wall-mounting enquiries", "Appliance placement and setup coordination", "Accessory and material requirement review"],
  },
  {
    title: "Geyser & Other Appliances",
    icon: Heater,
    description: "Share your appliance and connection details so installation requirements can be reviewed before a visit is arranged.",
    items: ["Geyser installation enquiries", "Electrical and plumbing suitability checks", "Installation guidance for eligible appliances"],
  },
];

export default function Installation() {
  return (
    <>
      <SEO
        title="Home Appliance Installation Services | Consumer Point"
        description="Enquire about appliance installation and setup support. Share your appliance, location and site requirements for availability and charges confirmation."
        canonicalPath="/installation"
      />
      <PageHero
        eyebrow="Installation"
        title={<>A smoother start<br />for your new appliance.</>}
      >
        Explore appliance installation and setup support. Share a few details and the Consumer Point team can review your location, site requirements, availability and estimated charges.
      </PageHero>

      <section className="section">
        <div className="container">
          <Reveal>
            <SectionHeading eyebrow="INSTALLATION & SETUP" title="Get the setup requirements right." center>
              Every appliance and installation site is different. Start with the right details before confirming a visit.
            </SectionHeading>
          </Reveal>
          <div className="installation-grid">
            {installationOptions.map((option, index) => {
              const Icon = option.icon;
              return (
                <Reveal className="installation-card" key={option.title} delay={index * 0.06}>
                  <span className="installation-card-icon"><Icon size={25} /></span>
                  <h2>{option.title}</h2>
                  <p>{option.description}</p>
                  <CheckList items={option.items} />
                  <ButtonLink to="/installation?type=Installation#installation-request" secondary>
                    Enquire about installation
                  </ButtonLink>
                </Reveal>
              );
            })}
          </div>
          <Reveal className="installation-process">
            <div><ClipboardCheck size={25} /><h2>What happens next?</h2></div>
            <p>Send your enquiry with appliance and location details. The team will review the request and contact you to discuss eligibility, site requirements, availability and charges. Submitting the form does not confirm an appointment.</p>
            <div className="installation-process-points">
              <span><CheckCircle2 size={17}/> Share appliance details</span>
              <span><CheckCircle2 size={17}/> Confirm site requirements</span>
              <span><CheckCircle2 size={17}/> Discuss availability and charges</span>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="section form-section" id="installation-request">
        <div className="container form-layout">
          <Reveal className="form-intro">
            <p className="eyebrow"><span /> INSTALLATION ENQUIRY</p>
            <h2>Let's plan your<br />installation.</h2>
            <p>Tell us which appliance needs installation and where the work is required. We will review the details and get back to you.</p>
            <div className="form-help">
              <ShieldCheck size={23} />
              <div><h3>Clear details. No surprises.</h3><p>Availability, site suitability, materials, inspection requirements and charges are confirmed before you agree to proceed.</p></div>
            </div>
          </Reveal>
          <EnquiryForm kind="service" />
        </div>
      </section>
    </>
  );
}
