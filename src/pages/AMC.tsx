import { Info, CheckCircle2, Clock, Wrench } from "lucide-react";
import { amcPlans } from "../data";
import { ButtonLink, CheckList, PageHero, Reveal, SEO } from "../components/UI";
import EnquiryForm from "../components/EnquiryForm";

export default function AMC() {
  return (
    <>
      <SEO
        title="Best Home Appliance Maintenance Services & AMC"
        description="Best home appliance maintenance services and annual maintenance contracts (AMC). Scheduled seasonal check-ups, genuine spares, and verified technicians across Prayagraj, Bhadohi, Kaushambi & Jaunpur."
      />
      <PageHero
        eyebrow="AMC & Maintenance"
        title={
          <>
            Best Home Appliance
            <br />Maintenance Services.
          </>
        }
      >
        Preventive Annual Maintenance Contracts for homes and businesses across Prayagraj, Kaushambi, and Jaunpur, tailored to your appliances and schedule.
      </PageHero>

      <section className="amc-highlights-section">
        <div className="container">
          <div className="amc-highlights-grid">
            <div className="amc-highlight-item">
              <span className="amc-highlight-icon">
                <CheckCircle2 size={20} />
              </span>
              <div>
                <h4>Preventive Diagnostics</h4>
                <p>Quarterly deep checks to spot wear before breakdown occurs.</p>
              </div>
            </div>
            <div className="amc-highlight-item">
              <span className="amc-highlight-icon">
                <Clock size={20} />
              </span>
              <div>
                <h4>Priority Response</h4>
                <p>Fast-track technician dispatch when you face unexpected faults.</p>
              </div>
            </div>
            <div className="amc-highlight-item">
              <span className="amc-highlight-icon">
                <Wrench size={20} />
              </span>
              <div>
                <h4>Brand-Compatible Parts</h4>
                <p>Clear diagnostic accountability and agreed replacement parts.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="amc-grid">
            {amcPlans.map((plan, index) => (
              <Reveal
                key={plan.id}
                delay={index * 0.08}
                className={`amc-plan ${plan.popular ? "amc-plan-popular" : ""}`}
              >
                {plan.popular && (
                  <span className="amc-popular-badge">RECOMMENDED CHOICE</span>
                )}
                <p className="eyebrow">{plan.label}</p>
                <h2>{plan.name}</h2>
                <p>{plan.description}</p>
                <div className="proposal-price">
                  <strong>{plan.pricingLabel}</strong>
                  <span>{plan.pricingNote}</span>
                </div>
                <CheckList items={plan.features} />
                <dl className="plan-details">
                  <dt>Included visits</dt>
                  <dd>{plan.visits}</dd>
                  <dt>Coverage</dt>
                  <dd>{plan.coverage}</dd>
                  <dt>Exclusions</dt>
                  <dd>{plan.exclusions}</dd>
                  <dt>Terms</dt>
                  <dd>{plan.terms}</dd>
                </dl>
                <ButtonLink
                  to={`/amc-maintenance?plan=${encodeURIComponent(plan.name)}#amc-proposal`}
                  secondary={!plan.popular}
                >
                  Request a proposal
                </ButtonLink>
              </Reveal>
            ))}
          </div>
          <div className="notice" style={{ marginTop: 30 }}>
            <Info size={19} />
            <p>
              Plans above are proposal frameworks. A contract starts only after written agreement on coverage, visit frequency, exclusions, and pricing.
            </p>
          </div>
        </div>
      </section>
      <section className="section form-section" id="amc-proposal">
        <div className="container form-layout">
          <Reveal className="form-intro">
            <p className="eyebrow">
              <span />
              AMC PROPOSAL
            </p>
            <h2>
              Let's shape a<br />
              maintenance plan.
            </h2>
            <p>
              Share your appliances and location to receive a tailored AMC proposal with no payment obligation.
            </p>
          </Reveal>
          <EnquiryForm kind="amc" />
        </div>
      </section>
    </>
  );
}
