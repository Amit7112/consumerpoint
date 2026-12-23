import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  ShieldCheck,
  ShoppingBag,
  Wind,
  Refrigerator,
  WashingMachine,
  Tv,
  Droplets,
  Microwave,
  Heater,
  UtensilsCrossed,
  Lightbulb,
  Zap,
  Car,
  Home,
} from "lucide-react";
import BuyingAssistant from "../components/BuyingAssistant";
import EnquiryForm from "../components/EnquiryForm";
import VerticalNav from "../components/VerticalNav";
import { ButtonLink, PageHero, Reveal, SectionHeading, SEO } from "../components/UI";

const salesCategories = [
  { id: "refrigerators", name: "Refrigerators", icon: Refrigerator, desc: "Single, Double Door, Side-by-Side & Inverter Sizing", image: "/images/refrigerator.webp" },
  { id: "air-conditioners", name: "Air Conditioners", icon: Wind, desc: "Split, Window, 100% Copper & Room Tonnage", image: "/images/air-conditioner.webp" },
  { id: "washing-machines", name: "Washing Machines", icon: WashingMachine, desc: "Front Load, Top Load, BLDC & Built-in Heaters", image: "/images/washing-machine.webp" },
  { id: "televisions", name: "Televisions", icon: Tv, desc: "4K LED, QLED, OLED & Viewing Distance", image: "/images/television.webp" },
  { id: "water-purifiers", name: "Water Purifiers", icon: Droplets, desc: "TDS Testing, RO vs UV vs UF & Mineral Retention", image: "/images/water-purifier.webp" },
  { id: "microwave-ovens", name: "Microwave Ovens", icon: Microwave, desc: "Solo, Grill, Convection & Cavity Sizing", image: "/images/kitchen-appliances.webp" },
  { id: "geysers", name: "Geysers & Heaters", icon: Heater, desc: "Instant, Storage, Glass-Lined & 8-Bar Tanks", image: "/images/geyser.webp" },
  { id: "dishwashers", name: "Dishwashers", icon: UtensilsCrossed, desc: "13-14 Place Settings, 70°C Intensive & Softeners", image: "/images/dishwasher.webp" },
  { id: "led-lighting", name: "LED Lighting", icon: Lightbulb, desc: "Lumens, CCT Warm/Cool White & 4kV Surge Drivers", image: "/images/led-lighting.webp" },
  { id: "inverters-power-backup", name: "Inverters & Backup", icon: Zap, desc: "Pure Sine Wave, VA Sizing & Tubular/Lithium", image: "/images/inverter.webp" },
  { id: "electric-vehicles", name: "Electric Vehicles (EVs)", icon: Car, desc: "E-Scooters, City EVs, Range & 16A Charging", image: "/images/electric-vehicle.webp" },
  { id: "home-electrical-wiring", name: "Home Electrical Planning", icon: Home, desc: "Conduits, Wire Gauges, DB & Point Planning", image: "/images/electrical-wiring.webp" },
];

export default function Sales() {
  return (
    <>
      <SEO
        title="Appliance Sales & Pre-Purchase Discovery"
        description="Explore 12 home appliance and electrical categories, compare technologies, use our Interactive Buying Assistant, understand warranties, and submit a purchase enquiry with Consumer Point."
      />

      <VerticalNav
        anchors={[
          { label: "Categories", href: "#categories" },
          { label: "Buying Assistant", href: "#buying-assistant" },
          { label: "Warranty Clarity", href: "#warranty-clarity" },
          { label: "Purchase Enquiry", href: "#purchase-enquiry" },
        ]}
      />

      <PageHero
        eyebrow="Consumer Point Sales"
        image={{
          src: "/images/sales-hero.webp",
          alt: "Modern home appliances including refrigerator, split air conditioner, washing machine, and microwave",
        }}
        title={
          <>
            Appliance Discovery &amp;
            <br />
            Informed Purchase Guidance.
          </>
        }
      >
        Don't just buy an appliance — buy the right one for your home, power supply, and budget.
        Compare technologies across 12 categories, get tailored sizing recommendations, and connect
        with our team for purchase consultation.
      </PageHero>

      <section className="section" id="categories">
        <div className="container">
          <Reveal className="section-heading-row">
            <SectionHeading
              eyebrow="PRODUCT DISCOVERY"
              title="Explore 12 Appliance &amp; Electrical Categories"
            >
              Open any category guide to review technology comparisons, pre-purchase checklists,
              and verified manufacturer warranty terms before you buy.
            </SectionHeading>
            <ButtonLink to="/products" secondary>
              Full Buying Guides Hub
            </ButtonLink>
          </Reveal>

          <div className="home-category-grid">
            {salesCategories.map((cat, idx) => {
              const Icon = cat.icon;
              return (
                <Reveal delay={idx * 0.03} key={cat.id} className="home-cat-reveal">
                  <Link
                    to={`/products?category=${cat.id}#guide-details`}
                    className="home-cat-card"
                  >
                    <div className="home-cat-img-wrap">
                      <img
                        src={cat.image}
                        alt={`${cat.name} guide`}
                        loading="lazy"
                        className="home-cat-img"
                        width={340}
                        height={180}
                      />
                      <span className="home-cat-badge">Sales Guide</span>
                    </div>
                    <div className="home-cat-body">
                      <div className="home-cat-header-row">
                        <div className="home-cat-icon">
                          <Icon size={18} strokeWidth={1.8} />
                        </div>
                        <h3>{cat.name}</h3>
                      </div>
                      <p>{cat.desc}</p>
                    </div>
                    <div className="home-cat-action">
                      <span>Compare &amp; Check Specs</span>
                      <ArrowUpRight size={15} />
                    </div>
                  </Link>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      <section className="section home-assistant-section">
        <div className="container">
          <Reveal>
            <BuyingAssistant compact={false} />
          </Reveal>
        </div>
      </section>

      <section className="section" id="warranty-clarity">
        <div className="container">
          <Reveal className="services-amc-card">
            <div className="services-amc-badge">WARRANTY &amp; COST TRANSPARENCY</div>
            <div className="services-amc-body">
              <div className="services-amc-text">
                <h2>Check Real Warranty Terms Before You Pay</h2>
                <p>
                  Understand comprehensive vs. component-only warranties (compressors, inverter PCBs,
                  motors), labour exclusions after Year 1, and installation conditions that keep your
                  manufacturer warranty valid.
                </p>
              </div>
              <ButtonLink to="/warranty-guide" className="services-amc-btn">
                Open Warranty Guide
              </ButtonLink>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="section form-section" id="purchase-enquiry">
        <div className="container form-layout">
          <Reveal className="form-intro">
            <p className="eyebrow">
              <span />
              PURCHASE ENQUIRY
            </p>
            <h2>
              Need help selecting
              <br />
              the right model?
            </h2>
            <p>
              Share the appliance category, household requirements, and your location. Our team
              will review your needs and help you evaluate suitable options before purchase.
            </p>
            <div className="form-help">
              <ShoppingBag size={23} />
              <div>
                <h3>Unbiased pre-purchase support</h3>
                <p>
                  Availability, model suitability, installation requirements, and final pricing are
                  always discussed transparently before any order is agreed.
                </p>
              </div>
            </div>
            <div className="form-help" style={{ marginTop: 14 }}>
              <ShieldCheck size={23} />
              <div>
                <h3>Already bought an appliance?</h3>
                <p>
                  Need site inspection or setup? Visit our{" "}
                  <Link to="/installation">Installation vertical</Link> to prepare and book setup.
                </p>
              </div>
            </div>
          </Reveal>
          <EnquiryForm kind="contact" vertical="sales" />
        </div>
      </section>
    </>
  );
}

