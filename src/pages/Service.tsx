import { Link } from "react-router-dom";
import { detailedServices } from "../data";
import { ButtonLink, PageHero, Reveal, SectionHeading, SEO } from "../components/UI";
import PinCodeChecker from "../components/PinCodeChecker";
import EnquiryForm from "../components/EnquiryForm";
import ServiceTrackingCard from "../components/ServiceTrackingCard";
import VerticalNav from "../components/VerticalNav";

export default function Service() {
  return (
    <>
      <SEO
        title="Appliance Service, Repair, Complaints & AMC"
        description="Book doorstep appliance repair, submit service complaints, explore Annual Maintenance Contracts (AMC), verify PIN code coverage, and track service requests with Consumer Point."
      />

      <VerticalNav
        anchors={[
          { label: "Repair Services", href: "#repair-services" },
          { label: "Book / Complaint", href: "#book-service" },
          { label: "AMC Plans", href: "#amc-plans" },
          { label: "Track Service", href: "#track-service" },
          { label: "PIN Check", href: "#pin-check" },
        ]}
      />

      <PageHero
        eyebrow="Consumer Point Service"
        image={{
          src: "/images/service-hero.webp",
          alt: "Consumer Point technician inspecting and repairing a home washing machine",
        }}
        title={
          <>
            Appliance Repair, Complaints
            <br />
            &amp; AMC Support.
          </>
        }
      >
        Doorstep fault diagnosis, transparent repair coordination, and AMC plans across Prayagraj,
        Kaushambi, and Jaunpur.
      </PageHero>

      <section className="section" id="repair-services">
        <div className="container">
          <Reveal className="section-heading-row">
            <SectionHeading
              eyebrow="DOORSTEP REPAIR & DIAGNOSTICS"
              title="Appliances We Service &amp; Repair"
            >
              Pick an appliance below to pre-fill a repair or complaint request.
            </SectionHeading>
            <ButtonLink to="/services" secondary>
              Detailed Services Directory
            </ButtonLink>
          </Reveal>

          <div className="why-compact-grid-7">
            {detailedServices.map((service) => (
              <Link
                key={service.name}
                to={`/service?category=${encodeURIComponent(service.category)}#book-service`}
                className="why-compact-card"
              >
                <div className="why-compact-icon">
                  <service.icon size={20} strokeWidth={1.7} />
                </div>
                <div className="why-compact-body">
                  <h3>{service.category}</h3>
                  <p>{service.overview}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="section" id="amc-plans" style={{ paddingTop: 0 }}>
        <div className="container">
          <Reveal className="services-amc-card">
            <div className="services-amc-badge">ANNUAL MAINTENANCE CONTRACTS</div>
            <div className="services-amc-body">
              <div className="services-amc-text">
                <h2>Preventive Care with Consumer Point AMC Plans</h2>
                <p>
                  Scheduled seasonal inspections, AC jet servicing, washing machine descaling, and
                  priority breakdown support for homes and commercial spaces.
                </p>
              </div>
              <ButtonLink to="/amc-maintenance" className="services-amc-btn">
                Explore AMC Plans
              </ButtonLink>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="section" id="track-service" style={{ paddingTop: 0 }}>
        <div className="container">
          <Reveal>
            <ServiceTrackingCard mode="service" />
          </Reveal>
        </div>
      </section>

      <section className="section home-pincode-section" id="pin-check">
        <div className="container">
          <Reveal>
            <PinCodeChecker showDirectory={false} compact={true} />
          </Reveal>
        </div>
      </section>

      <section className="section form-section" id="book-service">
        <div className="container form-layout">
          <Reveal className="form-intro">
            <p className="eyebrow">
              <span />
              SERVICE &amp; COMPLAINT BOOKING
            </p>
            <h2>
              Book a repair or
              <br />
              raise a complaint.
            </h2>
            <p>
              Share your appliance category, issue, and PIN code. Inspection charges and availability
              are confirmed before work starts. Need new setup? Visit{" "}
              <Link to="/installation">Installation</Link>.
            </p>
          </Reveal>
          <EnquiryForm kind="service" vertical="service" />
        </div>
      </section>
    </>
  );
}

