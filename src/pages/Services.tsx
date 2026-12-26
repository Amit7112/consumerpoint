import { Info } from "lucide-react";
import { detailedServices } from "../data";
import { ButtonLink, CheckList, PageHero, Reveal, SEO } from "../components/UI";
import EnquiryForm from "../components/EnquiryForm";

export default function Services() {
  return (
    <>
      <SEO
        title="Doorstep Appliance Repair & Installation Services"
        description="Professional doorstep repair and installation for air conditioners, refrigerators, washing machines, televisions, geysers, and water purifiers across Prayagraj, Bhadohi, Kaushambi & Jaunpur."
      />
      <PageHero
        eyebrow="Services"
        title={
          <>
            Doorstep Appliance Repair
            <br />&amp; Installation Services.
          </>
        }
      >
        Doorstep repair and installation for home appliances across Prayagraj, Kaushambi, and Jaunpur. Availability and estimates are confirmed before work begins.
      </PageHero>
      <section className="section">
        <div className="container">
          <div className="notice" style={{ marginBottom: 38 }}>
            <Info size={19} />
            <p>
              The options below are available for enquiry. Product eligibility,
              service areas, technician availability, site requirements, and
              charges must be confirmed before any work is booked.
            </p>
          </div>
          {detailedServices.map((service) => (
            <Reveal className="service-detail" key={service.name}>
              <span className="service-detail-icon">
                <service.icon size={28} strokeWidth={1.6} />
              </span>
              <div>
                <h2>{service.name}</h2>
                <p>{service.overview}</p>
                <CheckList items={service.options} />
                <p className="service-process">
                  <strong>How it works: </strong>
                  {service.process}
                </p>
              </div>
              <ButtonLink
                to={`/services?category=${encodeURIComponent(service.category)}#service-request`}
                secondary
              >
                Enquire about service
              </ButtonLink>
            </Reveal>
          ))}
          <Reveal className="services-amc-card">
            <div className="services-amc-badge">ANNUAL MAINTENANCE CONTRACTS</div>
            <div className="services-amc-body">
              <div className="services-amc-text">
                <h2>Looking for long-term care? Protect with AMC.</h2>
                <p>
                  Get scheduled seasonal inspections, priority response, and brand-compatible parts for your ACs, refrigerators, and washing machines.
                </p>
              </div>
              <ButtonLink to="/amc-maintenance" className="services-amc-btn">
                Explore AMC Plans
              </ButtonLink>
            </div>
          </Reveal>
        </div>
      </section>
      <section className="section form-section" id="service-request">
        <div className="container form-layout">
          <Reveal className="form-intro">
            <p className="eyebrow">
              <span />
              LET'S GET STARTED
            </p>
            <h2>
              Tell us what
              <br />
              needs attention.
            </h2>
            <p>
              Share your appliance details and PIN code. Availability, inspection charges, and scope are confirmed before booking.
            </p>
          </Reveal>
          <EnquiryForm kind="service" />
        </div>
      </section>
    </>
  );
}
