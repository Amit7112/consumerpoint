import { ArrowRight, ShoppingBag, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { categories } from "../data";
import { ButtonLink, PageHero, Reveal, SectionHeading, SEO } from "../components/UI";

export default function Sales() {
  return (
    <>
      <SEO
        title="Home Appliance Sales & Buying Guidance | Consumer Point"
        description="Explore home appliance categories, compare important specifications and get pre-purchase guidance from Consumer Point."
        canonicalPath="/sales"
      />
      <PageHero eyebrow="Sales" title={<>Choose with confidence.<br />Bring home the right appliance.</>}>
        Explore home appliance categories and practical buying guidance before making a purchase. Consumer Point helps you understand the options, compare important specifications and make a more informed decision.
      </PageHero>

      <section className="section">
        <div className="container">
          <Reveal>
            <SectionHeading eyebrow="EXPLORE OUR SALES CATEGORIES" title="What are you looking for?" center>
              Select an appliance category to explore its buying guide, key technologies, pre-purchase checklist and warranty considerations.
            </SectionHeading>
          </Reveal>
          <div className="sales-category-grid">
            {categories.map((category, index) => {
              const Icon = category.icon;
              return (
                <Reveal key={category.id} delay={index * 0.025}>
                  <Link className="sales-category-card" to={"/products?category=" + category.id + "#guide-details"}>
                    <span className="sales-category-icon"><Icon size={22} /></span>
                    <span className="sales-category-copy">
                      <strong>{category.name}</strong>
                      <small>{category.short}</small>
                    </span>
                    <ArrowRight size={17} />
                  </Link>
                </Reveal>
              );
            })}
          </div>
          <Reveal className="sales-guidance-callout">
            <div className="sales-guidance-icon"><ShieldCheck size={25} /></div>
            <div>
              <h2>Not sure which appliance is right?</h2>
              <p>Use the buying assistant to think through your household needs, usage and product requirements before deciding.</p>
            </div>
            <ButtonLink to="/products#interactive-assistant">Open Buying Assistant</ButtonLink>
          </Reveal>
        </div>
      </section>
      <section className="section sales-next-step">
        <div className="container">
          <div>
            <p className="eyebrow"><span /> FROM GUIDANCE TO OWNERSHIP</p>
            <h2>Need help after choosing?</h2>
            <p>Explore professional installation and ongoing repair support for eligible appliances.</p>
          </div>
          <div className="button-group">
            <ButtonLink to="/installation">Explore Installation</ButtonLink>
            <ButtonLink to="/services" secondary>Explore Service</ButtonLink>
          </div>
        </div>
      </section>
    </>
  );
}
