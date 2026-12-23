import { Link } from "react-router-dom";
import { Info, ShieldCheck, Wrench } from "lucide-react";
import { detailedServices } from "../data";
import { ButtonLink, CheckList, PageHero, Reveal, SectionHeading, SEO } from "../components/UI";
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
        Dependable doorstep fault diagnosis, transparent repair coordination, and Annual
        Maintenance Contracts across Prayagraj, Bhadohi, Kaushambi, and Jaunpur.
      </PageHero>

      <section className="section" id="repair-services">
        <div className="container">
          <Reveal className="section-heading-row">
            <SectionHeading
              eyebrow="DOORSTEP REPAIR & DIAGNOSTICS"
              title="Appliances We Service &amp; Repair"
            >
              Select an appliance category below to review common diagnostics and book a visit or
              register a service complaint.
            </SectionHeading>
            <ButtonLink to="/services" secondary>
              Detailed Services Page
            </ButtonLink>
          </Reveal>

          <div className="notice" style={{ marginBottom: 32 }}>
            <Info size={19} />
            <p>
              Technician availability, inspection charges, spare part requirements, and final
              repair estimates are confirmed before any work proceeds.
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
                to={`/service?category=${encodeURIComponent(service.category)}#book-service`}
                secondary
              >
                Book Service
              </ButtonLink>
            </Reveal>
          ))}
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
              raise a service complaint.
            </h2>
            <p>
              Describe the issue, appliance category, and your PIN code. You will receive a
              reference ID immediately so you can track progress.
            </p>
            <div className="form-help">
              <Wrench size={23} />
              <div>
                <h3>Clear inspection &amp; approval</h3>
                <p>
                  Diagnosis, serviceability, and charges are discussed before repair work begins.
                </p>
              </div>
            </div>
            <div className="form-help" style={{ marginTop: 14 }}>
              <ShieldCheck size={23} />
              <div>
                <h3>Looking for new appliance setup?</h3>
                <p>
                  Visit the <Link to="/installation">Installation vertical</Link> for site-readiness
                  checks and installation booking.
                </p>
              </div>
            </div>
          </Reveal>
          <EnquiryForm kind="service" vertical="service" />
        </div>
      </section>
    </>
  );
}

