import { Link, NavLink } from "react-router-dom";
import { ArrowLeft, ShoppingBag, Wrench, Settings2 } from "lucide-react";

type AnchorItem = {
  label: string;
  href: string;
};

const verticalLinks = [
  { label: "Sales", path: "/sales", icon: ShoppingBag },
  { label: "Service", path: "/service", icon: Wrench },
  { label: "Installation", path: "/installation", icon: Settings2 },
];

export default function VerticalNav({
  anchors = [],
}: {
  anchors?: AnchorItem[];
}) {
  return (
    <div className="vertical-nav-bar" role="navigation" aria-label="Business verticals">
      <div className="container vertical-nav-inner">
        <Link to="/" className="vertical-back-link">
          <ArrowLeft size={15} />
          <span>Back to Consumer Point Home</span>
        </Link>

        <div className="vertical-switcher">
          {verticalLinks.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) =>
                  `vertical-pill ${isActive ? "is-active" : ""}`
                }
              >
                <Icon size={14} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>

        {anchors.length > 0 && (
          <div className="vertical-anchors">
            {anchors.map((anchor) => (
              <a key={anchor.href} href={anchor.href} className="vertical-anchor-link">
                {anchor.label}
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

