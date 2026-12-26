import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowUpRight,
  CheckCircle2,
  Quote,
  Star,
  Zap,
  Wind,
  Refrigerator,
  WashingMachine,
  Tv,
  Droplets,
  Microwave,
  Heater,
  UtensilsCrossed,
  Lightbulb,
  Car,
  Home as HomeIcon,
} from "lucide-react";
import {
  ArrowLink,
  ButtonLink,
  FAQ,
  FinalCTA,
  Reveal,
  SectionHeading,
  SEO,
} from "../components/UI";
import PinCodeChecker from "../components/PinCodeChecker";
import BuyingAssistant from "../components/BuyingAssistant";
import { businessVerticals, whyChooseServices } from "../data";

const homeReviews = [
  {
    name: "Ritesh Pandey",
    service: "Air Conditioners",
    rating: 5,
    quote:
      "Consumer Point guided me on 1.5 Ton vs 2.0 Ton sizing for my top-floor bedroom. Saved me from buying an oversized AC, and the technician installation was flawless.",
    initials: "RP",
    avatarBg: "#eff6ff",
    avatarColor: "#0284c7",
  },
  {
    name: "Amit Shukla",
    service: "Washing Machines",
    rating: 5,
    quote:
      "Learned the difference between front load water pressure needs and top load convenience from their guide. Booked installation support and couldn't be happier.",
    initials: "AS",
    avatarBg: "#f0fdf4",
    avatarColor: "#16a34a",
  },
  {
    name: "Anurag Jha",
    service: "AMC Maintenance",
    rating: 5,
    quote:
      "Enrolled in Comprehensive AMC. Knowing their technicians prioritize genuine parts and transparent diagnostics gives total peace of mind.",
    initials: "AJ",
    avatarBg: "#faf5ff",
    avatarColor: "#9333ea",
  },
];

const homeCategories = [
  { id: "refrigerators", name: "Refrigerators", icon: Refrigerator, short: "Frost Free, Inverter & Capacities", image: "/images/refrigerator.webp" },
  { id: "air-conditioners", name: "Air Conditioners", icon: Wind, short: "100% Copper, Inverter & Sizing", image: "/images/air-conditioner.webp" },
  { id: "washing-machines", name: "Washing Machines", icon: WashingMachine, short: "Front Load, Top Load & BLDC Motors", image: "/images/washing-machine.webp" },
  { id: "televisions", name: "Televisions", icon: Tv, short: "4K LED, QLED, OLED & Viewing Distance", image: "/images/television.webp" },
  { id: "water-purifiers", name: "Water Purifiers", icon: Droplets, short: "TDS Testing, RO vs UV vs UF", image: "/images/water-purifier.webp" },
  { id: "microwave-ovens", name: "Microwave Ovens", icon: Microwave, short: "Solo, Grill, Convection & Cavities", image: "/images/kitchen-appliances.webp" },
  { id: "geysers", name: "Geysers", icon: Heater, short: "Instant, Storage & 8-Bar Tanks", image: "/images/geyser.webp" },
  { id: "dishwashers", name: "Dishwashers", icon: UtensilsCrossed, short: "13-14 Place Settings & 70°C Kadhai Wash", image: "/images/dishwasher.webp" },
  { id: "led-lighting", name: "LED Lighting", icon: Lightbulb, short: "Lumens, CCT & 4kV Surge Drivers", image: "/images/led-lighting.webp" },
  { id: "inverters-power-backup", name: "Inverters & Backup", icon: Zap, short: "Pure Sine Wave & Tubular/Lithium", image: "/images/inverter.webp" },
  { id: "electric-vehicles", name: "Electric Vehicles (EVs)", icon: Car, short: "E-Scooters, City EVs & Home 16A", image: "/images/electric-vehicle.webp" },
  { id: "home-electrical-wiring", name: "Home Electrical Planning", icon: HomeIcon, short: "Conduits, Gauges, DB & Point Planning", image: "/images/electrical-wiring.webp" },
];

export default function Home() {
  const reduced = useReducedMotion();
  return (
    <>
      <SEO
        title="Consumer Point | Pre-Purchase Guidance, Doorstep Repair & AMC Support"
        description="Don't just buy an appliance. Buy the right appliance. Consumer Point helps you select the right products with unbiased buying guides, backed by expert doorstep installation, genuine repairs, and Comprehensive AMC plans."
      />

      {/* Hero Section */}
      <section className="hero">
        <motion.img
          className="hero-image"
          src="/images/hero-appliances.webp"
          alt="Modern home appliances including refrigerator, air conditioner, and washing machine"
          width="1600"
          height="900"
          fetchPriority="high"
          initial={{ scale: reduced ? 1 : 1.055 }}
          animate={{ scale: 1 }}
          transition={{ duration: 1.8, ease: "easeOut" }}
        />
        <div className="hero-shade" />
        <div className="container hero-inner">
          <motion.div
            className="hero-copy"
            initial={reduced ? false : "hidden"}
            animate="visible"
            variants={{
              hidden: {},
              visible: {
                transition: { staggerChildren: 0.09, delayChildren: 0.08 },
              },
            }}
          >
            <motion.p
              className="hero-eyebrow"
              variants={{
                hidden: { opacity: 0, y: 14 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease: "easeOut" } },
              }}
            >
              <span />
              YOUR PRE-PURCHASE &amp; AFTER-SALES APPLIANCE PARTNER
            </motion.p>
            <motion.p
              className="hero-brand"
              variants={{
                hidden: { opacity: 0, y: 16 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: "easeOut" } },
              }}
            >
              Consumer Point<span>.</span>
            </motion.p>
            <motion.h1
              variants={{
                hidden: { opacity: 0, y: 18 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.65, ease: "easeOut" } },
              }}
            >
              Don't Just Buy an Appliance.
              <br />
              Buy the <span>Right Appliance.</span>
            </motion.h1>
            <motion.p
              className="hero-description"
              variants={{
                hidden: { opacity: 0, y: 16 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: "easeOut" } },
              }}
            >
              Compare appliance technologies, check site readiness, and understand real warranty
              terms — backed by doorstep installation, repairs, and AMC maintenance.
            </motion.p>
            <motion.div
              className="button-group"
              variants={{
                hidden: { opacity: 0, y: 14 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease: "easeOut" } },
              }}
            >
              <ButtonLink to="/partnerships">Partner With Us</ButtonLink>
              <ButtonLink to="/products#interactive-assistant" secondary light>
                Find the Right Appliance
              </ButtonLink>
            </motion.div>
          </motion.div>
        </div>
        <div className="hero-bottom-line" />
      </section>

      {/* Three Core Business Verticals Hub */}
      <section className="section verticals-hub-section" id="business-verticals">
        <div className="container">
          <Reveal>
            <SectionHeading
              eyebrow="THREE DEDICATED VERTICALS"
              title="Sales, Service & Installation"
              center
            >
              Choose what you need today across our unified appliance lifecycle platform.
            </SectionHeading>
          </Reveal>

          <div className="verticals-hub-grid">
            {businessVerticals.map((vertical, idx) => {
              const Icon = vertical.icon;
              return (
                <Reveal key={vertical.id} delay={idx * 0.06} className="vertical-hub-reveal">
                  <div className="vertical-hub-card">
                    <div className="vertical-hub-top">
                      <div className="vertical-hub-icon">
                        <Icon size={24} strokeWidth={1.8} />
                      </div>
                      <span className="vertical-hub-num">{vertical.number}</span>
                    </div>
                    <p className="vertical-hub-eyebrow">{vertical.eyebrow}</p>
                    <h3>{vertical.title}</h3>
                    <p className="vertical-hub-desc">{vertical.description}</p>
                    <ul className="vertical-hub-highlights">
                      {vertical.highlights.map((item) => (
                        <li key={item}>
                          <CheckCircle2 size={15} />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="vertical-hub-cta">
                      <ButtonLink to={vertical.path}>{vertical.ctaLabel}</ButtonLink>
                    </div>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6 Core Pre-Purchase Pillars */}
      <section className="section core-services">
        <div className="container">
          <Reveal>
            <SectionHeading
              eyebrow="BEFORE YOU BUY"
              title="How We Help You Choose Right"
              center
            >
              Practical technical guidance so you avoid wrong sizing, high power bills, and warranty surprises.
            </SectionHeading>
          </Reveal>

          <div className="pillars-grid-6">
            <div className="pillar-item-card">
              <span className="pillar-num">01</span>
              <h3>Understand Technologies</h3>
              <p>Compare inverter compressors, BLDC motors, copper coils, and display panels without jargon.</p>
            </div>
            <div className="pillar-item-card">
              <span className="pillar-num">02</span>
              <h3>Pre-Purchase Checklists</h3>
              <p>Verify doorway clearance, 16A earthing points, water pressure, and wall strength before delivery.</p>
            </div>
            <div className="pillar-item-card">
              <span className="pillar-num">03</span>
              <h3>True Running Costs</h3>
              <p>Estimate real annual electricity bills across BEE star ratings before you buy.</p>
            </div>
            <div className="pillar-item-card">
              <span className="pillar-num">04</span>
              <h3>Need-Based Sizing</h3>
              <p>Recommendations matched to your family size, room dimensions, and daily usage.</p>
            </div>
            <div className="pillar-item-card">
              <span className="pillar-num">05</span>
              <h3>Real Warranty Terms</h3>
              <p>Know comprehensive vs. component coverage, PCB exclusions, and claim rules.</p>
            </div>
            <div className="pillar-item-card">
              <span className="pillar-num">06</span>
              <h3>Installation &amp; Care</h3>
              <p>Seamless doorstep setup, fault diagnosis, and preventive AMC support.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Buying Assistant Feature */}
      <section className="section home-assistant-section">
        <div className="container">
          <Reveal>
            <BuyingAssistant compact={false} />
          </Reveal>
        </div>
      </section>

      {/* Browse By Appliance Category */}
      <section className="section products-section">
        <div className="container">
          <Reveal className="section-heading-row">
            <SectionHeading
              eyebrow="APPLIANCE BUYING GUIDES"
              title="Buying Guides by Category"
            >
              Inspect variants, technical specs, checklists, and warranty terms across all 12 categories.
            </SectionHeading>
            <ArrowLink to="/products">View All Buying Guides</ArrowLink>
          </Reveal>

          <div className="home-category-grid">
            {homeCategories.map((cat, idx) => {
              const IconComp = cat.icon;
              return (
                <Reveal delay={idx * 0.04} key={cat.id} className="home-cat-reveal">
                  <Link
                    to={`/products?category=${cat.id}#guide-details`}
                    className="home-cat-card"
                  >
                    <div className="home-cat-img-wrap">
                      <img
                        src={cat.image}
                        alt={`${cat.name} Buying Guide`}
                        loading="lazy"
                        className="home-cat-img"
                        width={340}
                        height={180}
                      />
                      <span className="home-cat-badge">Buying Guide</span>
                    </div>
                    <div className="home-cat-body">
                      <div className="home-cat-header-row">
                        <div className="home-cat-icon">
                          <IconComp size={18} strokeWidth={1.8} />
                        </div>
                        <h3>{cat.name}</h3>
                      </div>
                      <p>{cat.short}</p>
                    </div>
                    <div className="home-cat-action">
                      <span>Explore Guide</span>
                      <ArrowUpRight size={15} />
                    </div>
                  </Link>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* Compact 7 Customer-Support Services Overview */}
      <section className="section why-home-compact" id="why-consumer-point-compact">
        <div className="container">
          <Reveal>
            <div className="text-center section-heading">
              <p className="eyebrow">
                <span />
                WHY CONSUMER POINT
              </p>
              <h2>Why Consumer Point?</h2>
              <p className="section-description">
                Seven support pillars covering pre-purchase clarity, site readiness, and after-sales care.
              </p>
            </div>
          </Reveal>

          <div className="why-compact-grid-7">
            {whyChooseServices.map((service, idx) => {
              const Icon = service.icon;
              return (
                <Reveal className="why-compact-card" key={service.id} delay={idx * 0.04}>
                  <div className="why-compact-icon">
                    <Icon size={20} />
                  </div>
                  <div className="why-compact-body">
                    <span className="why-compact-num">0{service.stepNumber}</span>
                    <h3>{service.title}</h3>
                    <p>{service.shortDesc}</p>
                  </div>
                </Reveal>
              );
            })}
          </div>

          <Reveal className="why-compact-cta text-center">
            <ButtonLink to="/about#why-consumer-point">
              Read Full Details on About Us
            </ButtonLink>
          </Reveal>
        </div>
      </section>

      {/* Service Availability Checker */}
      <section className="section home-pincode-section" id="check-service-availability">
        <div className="container">
          <Reveal>
            <PinCodeChecker showDirectory={false} compact={true} />
            <div style={{ textAlign: "center", marginTop: "24px" }}>
              <Link
                to="/service-locations#location-directory"
                className="text-link"
                style={{ justifyContent: "center", fontSize: "14px", fontWeight: 600 }}
              >
                Browse 430+ locations across 45 PIN codes in Prayagraj, Kaushambi &amp; Jaunpur
                <ArrowUpRight size={16} />
              </Link>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Customer Trust & Reviews */}
      <section className="testimonial-section">
        <div className="container">
          <Reveal>
            <div className="home-feedback-header">
              <div className="home-rating-badge">
                <div className="home-star-row">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} size={15} className="star-gold" fill="#f59e0b" strokeWidth={0} />
                  ))}
                </div>
                <span className="home-score-num">4.8 / 5.0</span>
                <span className="home-rating-divider" />
                <span className="home-score-text">
                  <span className="verified-live-dot" />
                  Customer Feedback
                </span>
              </div>
              <p className="eyebrow">CUSTOMER REVIEWS</p>
              <h2>Guidance you can rely on. Service you can trust.</h2>
            </div>

            <div className="home-testimonials-grid">
              {homeReviews.map((item) => (
                <div className="home-test-card" key={item.name}>
                  <div className="test-card-top">
                    <div className="star-row">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star key={s} size={15} className="star-gold" fill="#f59e0b" strokeWidth={0} />
                      ))}
                    </div>
                    <Quote size={20} className="test-card-quote-icon" />
                  </div>
                  <p className="test-quote">"{item.quote}"</p>
                  <div className="test-author-row">
                    <div
                      className="test-avatar"
                      style={{ background: item.avatarBg, color: item.avatarColor }}
                    >
                      {item.initials}
                    </div>
                    <div className="test-author-info">
                      <div className="test-author-name">
                        {item.name}
                        <CheckCircle2 size={13} className="test-verified-icon" />
                      </div>
                      <span className="test-service-pill">{item.service}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="home-feedback-cta">
              <ButtonLink to="/feedback">Read All Customer Reviews &amp; Share Feedback</ButtonLink>
            </div>
          </Reveal>
        </div>
      </section>

      <FAQ />
      <FinalCTA />
    </>
  );
}
