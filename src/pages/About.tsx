import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { whyChooseServices } from "../data";
import {
  ArrowLink,
  FinalCTA,
  PageHero,
  Reveal,
  SEO,
} from "../components/UI";

const aboutWhyIds = new Set([
  "pre-purchase-consultation",
  "pincode-check",
  "warranty-awareness",
  "after-sales-amc-support",
]);

export default function About() {
  return (
    <>
      <SEO
        title="About Us"
        description="Meet Consumer Point, a customer-focused home appliance service network bringing professional repair, installation enquiries, and preventive maintenance together."
      />
      <PageHero
        eyebrow="About Us"
        title={
          <>
            Appliances are part of your life.
            <br />
            Good care should be, too.
          </>
        }
      >
        Consumer Point brings together home appliance repair, installation
        coordination, and preventive maintenance support with a simple focus: making your
        appliance ownership seamless.
      </PageHero>
      <section className="section">
        <div className="container editorial-grid">
          <Reveal className="editorial-copy">
            <p className="eyebrow">
              <span />
              WHO WE ARE
            </p>
            <h2>
              One point of contact.
              <br />A more considered experience.
            </h2>
            <p>
              Consumer Point helps families choose the right home appliances, prepare their site
              before delivery, and coordinate reliable installation, repairs, and AMC care.
            </p>
            <p>
              We communicate clearly, share estimates upfront, and support both households and
              service partners across Prayagraj, Kaushambi, and Jaunpur.
            </p>
            <div style={{ marginTop: 24 }}>
              <ArrowLink to="/contact">
                Let's start with what you need
              </ArrowLink>
            </div>
          </Reveal>
          <Reveal delay={0.1}>
            <img
              className="editorial-image"
              src="/images/kitchen.webp"
              alt="A bright, thoughtfully arranged contemporary home kitchen"
              width="1000"
              height="800"
              loading="lazy"
            />
          </Reveal>
        </div>
      </section>
      <section className="section values-section">
        <div className="container">
          <div className="mission-grid">
            <Reveal>
              <p className="eyebrow">
                <span />
                OUR MISSION
              </p>
              <h2>Simpler appliance ownership.</h2>
              <p>Make buying, installing, and maintaining home appliances transparent and stress-free.</p>
            </Reveal>
            <Reveal delay={0.1}>
              <p className="eyebrow">
                <span />
                OUR VISION
              </p>
              <h2>Trusted care for every home.</h2>
              <p>Be the most reliable partner for pre-purchase guidance and after-sales appliance service.</p>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Dedicated Section: Why Choose Consumer Point? (4 Core Pillars) */}
      <section className="section why-choose-complete" id="why-consumer-point">
        <div className="container">
          <Reveal>
            <div className="why-choose-header text-center">
              <p className="eyebrow">
                <span />
                OUR COMMITMENT
              </p>
              <h2>Why Choose Consumer Point?</h2>
              <p className="section-description">
                Practical guidance before purchase and dependable doorstep care afterward.
              </p>
            </div>
          </Reveal>

          <div className="why-choose-grid-3">
            {whyChooseServices
              .filter((s) => aboutWhyIds.has(s.id))
              .map((service, index) => {
                const IconComp = service.icon;
                return (
                  <Reveal
                    className="why-card-complete"
                    key={service.id}
                    delay={index * 0.05}
                  >
                    <div className="why-card-top">
                      <div className="why-card-icon-wrap">
                        <IconComp size={22} strokeWidth={1.8} />
                      </div>
                      <span className="why-card-step">0{index + 1}</span>
                    </div>
                    <h3>{service.title}</h3>
                    <p className="why-card-short">{service.shortDesc}</p>
                    <Link to={service.linkTo} className="why-card-link">
                      <span>{service.linkText}</span>
                      <ArrowUpRight size={15} />
                    </Link>
                  </Reveal>
                );
              })}
          </div>
        </div>
      </section>

      <FinalCTA />
    </>
  );
}
