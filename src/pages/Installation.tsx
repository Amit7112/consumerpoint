import { Link } from "react-router-dom";
import {
  Info,
  Settings2,
  ShieldCheck,
  Wind,
  Tv,
  WashingMachine,
  Heater,
  Droplets,
  UtensilsCrossed,
  Zap,
  Car,
} from "lucide-react";
import { whyChooseServices } from "../data";
import { ButtonLink, PageHero, Reveal, SectionHeading, SEO } from "../components/UI";
import PinCodeChecker from "../components/PinCodeChecker";
import EnquiryForm from "../components/EnquiryForm";
import ServiceTrackingCard from "../components/ServiceTrackingCard";
import VerticalNav from "../components/VerticalNav";

const installationScopes = [
  {
    icon: Wind,
    category: "Air Conditioners",
    title: "Split & Window AC Installation",
    details:
      "Indoor/outdoor unit mounting, vacuuming & flare checks, drain pipe slope, 16A power point verification, and copper piping guidance.",
  },
  {
    icon: Tv,
    category: "Televisions",
    title: "LED / QLED / OLED Wall Mounting",
    details:
      "Wall load assessment (brick, concrete, or partition), VESA bracket alignment, safe cable routing, and basic port/display check.",
  },
  {
    icon: WashingMachine,
    category: "Washing Machines",
    title: "Front Load & Top Load Setup",
    details:
      "Transit bolt removal, spirit-level balancing, water inlet pressure check, drain hose height setup, and earthing verification.",
  },
  {
    icon: Heater,
    category: "Geysers & Water Heaters",
    title: "Storage & Instant Geyser Mounting",
    details:
      "Heavy-duty anchor mounting, 8-bar safety valve fitment, hot/cold inlet plumbing check, and 16A MCB/RCCB electrical safety check.",
  },
  {
    icon: Droplets,
    category: "Water Purifiers",
    title: "RO / UV / UF Purifier Setup",
    details:
      "Raw water TDS check, diverter valve connection, reject-water routing, tank sanitization flush, and pressure check.",
  },
  {
    icon: UtensilsCrossed,
    category: "Dishwashers",
    title: "Dishwasher Plumbing & Setup",
    details:
      "Under-counter clearance check, dedicated water inlet & drain trap alignment, salt/rinse-aid setup, and 16A socket inspection.",
  },
  {
    icon: Zap,
    category: "Inverters & Power Backup",
    title: "Inverter & Battery Installation",
    details:
      "Load distribution check, ventilated battery placement, proper gauge DC cabling, and changeover testing.",
  },
  {
    icon: Car,
    category: "Electric Vehicles (EVs)",
    title: "Home 16A EV Charging Point Setup",
    details:
      "Dedicated 16A industrial/smart socket planning, earthing verification, and MCB/RCBO protection check.",
  },
];

export default function Installation() {
  const readinessGuides = whyChooseServices.filter(
    (s) => s.id === "installation-cost-guidance" || s.id === "site-readiness-assessment",
  );

  return (
    <>
      <SEO
        title="Appliance Installation Services, Booking & Tracking"
        description="Book certified appliance installation, prepare electrical and plumbing points with our site-readiness checklist, review standard vs. material cost guidance, and track installation requests."
      />

      <VerticalNav
        anchors={[
          { label: "Supported Setup", href: "#supported-installations" },
          { label: "Site Readiness", href: "#site-readiness" },
          { label: "Book Installation", href: "#book-installation" },
          { label: "Track Installation", href: "#track-installation" },
          { label: "PIN Check", href: "#pin-check" },
        ]}
      />

      <PageHero
        eyebrow="Consumer Point Installation"
        image={{
          src: "/images/installation-hero.webp",
          alt: "Consumer Point technician leveling and installing a wall-mounted split air conditioner",
        }}
        title={
          <>
            Certified Appliance Installation
            <br />
            &amp; Site Readiness.
          </>
        }
      >
        Start right from day one. Prepare electrical points, plumbing, and mounting locations before
        delivery, understand standard vs. site-dependent material costs, and book or track your
        installation.
      </PageHero>

      <section className="section" id="supported-installations">
        <div className="container">
          <Reveal className="section-heading-row">
            <SectionHeading
              eyebrow="INSTALLATION SCOPE"
              title="Appliances &amp; Systems We Install"
            >
              Select an appliance category to pre-fill an installation booking request with our
              coordination team.
            </SectionHeading>
          </Reveal>

          <div className="notice" style={{ marginBottom: 30 }}>
            <Info size={19} />
            <p>
              Standard installation fees, additional site-dependent materials (such as extra copper
              piping, heavy brackets, plumbing fittings, or dedicated 16A wiring), and technician
              availability are confirmed before work begins.
            </p>
          </div>

          <div className="pillars-grid-6">
            {installationScopes.map((item) => {
              const Icon = item.icon;
              return (
                <div className="pillar-item-card" key={item.title}>
                  <div className="quick-service-icon" style={{ marginBottom: 14 }}>
                    <Icon size={20} strokeWidth={1.75} />
                  </div>
                  <h3>{item.title}</h3>
                  <p style={{ marginBottom: 14 }}>{item.details}</p>
                  <ButtonLink
                    to={`/installation?category=${encodeURIComponent(item.category)}#book-installation`}
                    secondary
                  >
                    Book {item.category} Setup
                  </ButtonLink>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="section" id="site-readiness" style={{ paddingTop: 0 }}>
        <div className="container">
          <Reveal className="section-heading">
            <p className="eyebrow">
              <span />
              BEFORE THE TECHNICIAN ARRIVES
            </p>
            <h2>Site Readiness &amp; Installation Cost Guidance</h2>
          </Reveal>
          <div className="pillars-grid-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
            {readinessGuides.map((guide) => {
              const Icon = guide.icon;
              return (
                <div className="pillar-item-card" key={guide.id}>
                  <div className="quick-service-icon" style={{ marginBottom: 14 }}>
                    <Icon size={20} strokeWidth={1.75} />
                  </div>
                  <h3>{guide.title}</h3>
                  <p style={{ marginBottom: 8 }}>{guide.shortDesc}</p>
                  <p>{guide.fullDesc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="section" id="track-installation" style={{ paddingTop: 0 }}>
        <div className="container">
          <Reveal>
            <ServiceTrackingCard mode="installation" />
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

      <section className="section form-section" id="book-installation">
        <div className="container form-layout">
          <Reveal className="form-intro">
            <p className="eyebrow">
              <span />
              INSTALLATION BOOKING
            </p>
            <h2>
              Schedule your
              <br />
              appliance installation.
            </h2>
            <p>
              Share your appliance category, delivery status, and PIN code. Mention in the
              description that this is an installation request along with any wall or wiring
              details.
            </p>
            <div className="form-help">
              <Settings2 size={23} />
              <div>
                <h3>Site-dependent materials discussed upfront</h3>
                <p>
                  Any extra piping, brackets, or electrical accessories needed at your site are
                  reviewed with you before installation starts.
                </p>
              </div>
            </div>
            <div className="form-help" style={{ marginTop: 14 }}>
              <ShieldCheck size={23} />
              <div>
                <h3>Need repair or AMC instead?</h3>
                <p>
                  Visit the <Link to="/service">Service vertical</Link> for repairs, complaints, and
                  Annual Maintenance Contracts.
                </p>
              </div>
            </div>
          </Reveal>
          <EnquiryForm kind="service" vertical="installation" />
        </div>
      </section>
    </>
  );
}

