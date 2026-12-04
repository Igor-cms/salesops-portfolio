import { motion } from "framer-motion";
import { useInView } from "framer-motion";
import { useRef, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import CommentButton from "./CommentButton";

interface RoadmapSubStep {
  title: string;
  items?: string[];
  note?: string;
}

interface RoadmapStep {
  step: number;
  title: string;
  objective?: string;
  status: string;
  highlight?: boolean;
  substeps?: RoadmapSubStep[];
}

const roadmapSteps: RoadmapStep[] = [
  {
    step: 1,
    title: "Map the Current Process",
    status: "upcoming",
    substeps: [
      { title: "Map how a client goes from:", items: ["First contact / \"raise of hand\"", "→ First order", "→ Reorders and long-term relationship"] },
      { title: "Document the main paths:", items: ["Referrals, walk-ins, Instagram, events, partnerships, etc."] }
    ]
  },
  {
    step: 2,
    title: "Identify the Key Metrics That Drive Sales",
    status: "upcoming",
    substeps: [
      { title: "For each stage, define:", items: ["Leads per month (by channel)", "% of leads that become customers (conversion rate)", "Average Order Value (AOV)", "Purchase frequency", "Lifetime Value (LTV) and churn (who stops buying and when)"] }
    ]
  },
  {
    step: 3,
    title: "Measure and Set Goals",
    status: "upcoming",
    substeps: [
      { title: "Establish a simple dashboard with:", items: ["Monthly targets for new leads, new accounts, AOV, frequency, and revenue", "Define realistic goals (e.g. +10–20% on the main bottleneck) based on the current base"] }
    ]
  },
  {
    step: 4,
    title: "Define Routines to Reach Those Goals",
    status: "upcoming",
    substeps: [
      { title: "Weekly sales meeting:", items: ["Review pipeline and key metrics", "Prioritize accounts and actions for the week"] },
      { title: "Monthly review:", items: ["Analyze the performance of top clients and test hypotheses"] },
      { title: "Clear individual responsibilities:", items: ["New business, follow-up, reactivation, key accounts"] }
    ]
  },
  {
    step: 5,
    title: "Design & Test Compelling Offers",
    status: "upcoming",
    substeps: [
      { title: "Build offers that create urgency and reduce risk:", items: ["Better consistency and quality for their price point", "Launch support, menu design, staff training", "Risk-reduction options for first orders"] },
      { title: "Design 2–3 standard plays:", items: ["\"Upgrade\" offer for lower-tier accounts", "\"Seasonal boost\" offer to increase orders in low months", "\"Loyalty step-up\" offer for clients who hit spend thresholds"] }
    ]
  },
  {
    step: 6,
    title: "Test & Learn in New Segments",
    status: "upcoming",
    highlight: true,
    substeps: [
      { title: "Run a controlled spray trial:", items: ["Reach out to prospects with different profiles", "Use Instagram + email + WhatsApp to book calls", "Present the offer and guide them to a first order"] },
      { title: "Collect feedback on:", items: ["Price perception", "Taste and performance", "Logistics reliability", "Support and perceived value"] },
      { title: "Iterate based on:", items: ["Conversion rate to first order", "First order → second order rate", "Feedback from calls and messages"] }
    ]
  },
  {
    step: 7,
    title: "Scale & Refine",
    objective: "Once we see what works, scale in a controlled way.",
    status: "upcoming",
    substeps: [
      { title: "Focus on:", items: ["Segments and regions where we've seen the best response", "Client profiles that show higher AOV and better frequency"] },
      { title: "Increase volume by:", items: ["Expanding outreach within validated profiles", "Refining messaging and offers based on proven patterns"] },
      { title: "Maintain a monthly review to:", items: ["Check bottlenecks (leads, conversion, retention)", "Adjust efforts and resources accordingly"] }
    ]
  }
];

const Roadmap = () => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-100px" });
  const [expandedSteps, setExpandedSteps] = useState<{ [key: string]: boolean }>({});

  const toggleStep = (key: string) => {
    setExpandedSteps(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const renderSubsteps = (substeps: RoadmapSubStep[]) => (
    <div className="space-y-4">
      {substeps.map((sub, i) => (
        <div key={i} className="space-y-2">
          {sub.title && <p className="text-sm font-medium text-foreground">{sub.title}</p>}
          {sub.items && sub.items.length > 0 && (
            <ul className="space-y-1.5 ml-4">
              {sub.items.map((item, j) => (
                <li key={j} className="flex items-start gap-2 text-sm text-muted-foreground">
                  <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0 text-primary" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}
          {sub.note && <p className="text-sm text-muted-foreground italic ml-4">{sub.note}</p>}
        </div>
      ))}
    </div>
  );

  return (
    <section ref={ref} className="relative py-24 md:py-32 overflow-hidden">
      <div className="absolute inset-0 bg-gradient-dark" />
      <div className="absolute inset-0 geometric-pattern" />
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[600px] h-[400px] rounded-full bg-primary/10 blur-3xl" />
      
      <div className="relative z-10 container mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
          className="text-center mb-12"
        >
          <span className="inline-block px-3 py-1 text-xs font-medium uppercase tracking-wider text-primary border border-primary/30 rounded-full mb-4">
            06 / Implementation
          </span>
          <h2 className="font-display text-3xl md:text-4xl lg:text-5xl font-bold text-foreground mb-6">
            Implementation Roadmap
          </h2>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
            A structured path to transform sales from informal to systematic excellence.
          </p>
        </motion.div>

        <div className="max-w-5xl mx-auto">
          <div className="relative">
            <div className="absolute left-1/2 top-0 bottom-0 w-0.5 bg-gradient-to-b from-primary via-primary/50 to-primary/20 -translate-x-1/2 hidden md:block" />
            <div className="space-y-8">
              {roadmapSteps.map((step, index) => {
                const stepKey = `roadmap-step-${step.step}`;
                const isLeft = index % 2 === 0;
                const isExpanded = expandedSteps[stepKey] !== false;

                return (
                  <motion.div
                    key={stepKey}
                    initial={{ opacity: 0, x: isLeft ? -30 : 30 }}
                    animate={isInView ? { opacity: 1, x: 0 } : {}}
                    transition={{ duration: 0.5, delay: 0.1 * index }}
                    className={`relative flex items-start ${isLeft ? "md:flex-row" : "md:flex-row-reverse"} gap-8`}
                  >
                    <div className={`flex-1 ${isLeft ? "md:text-right" : "md:text-left"}`}>
                      <Collapsible open={isExpanded} onOpenChange={() => toggleStep(stepKey)}>
                        <div className={`p-5 rounded-xl border transition-colors ${
                          step.highlight
                            ? "border-green-500/50 bg-green-500/5"
                            : "border-border bg-card/80 hover:border-primary/30"
                        }`}>
                          <CollapsibleTrigger className="w-full">
                            <div className={`flex items-center justify-between gap-3 ${isLeft ? "md:flex-row-reverse" : ""}`}>
                              <div className={`flex-1 ${isLeft ? "md:text-right" : ""}`}>
                                {step.highlight && (
                                  <span className="inline-block px-2 py-0.5 text-xs font-medium text-green-500 bg-green-500/10 border border-green-500/30 rounded-full mb-2">
                                    Key Phase
                                  </span>
                                )}
                                <h4 className="font-display font-semibold text-foreground">{step.title}</h4>
                                {step.objective && <p className="text-sm text-muted-foreground mt-1">{step.objective}</p>}
                              </div>
                              {isExpanded ? (
                                <ChevronUp className="w-5 h-5 text-muted-foreground flex-shrink-0" />
                              ) : (
                                <ChevronDown className="w-5 h-5 text-muted-foreground flex-shrink-0" />
                              )}
                            </div>
                          </CollapsibleTrigger>
                          <CollapsibleContent className={`mt-4 ${isLeft ? "md:text-left" : ""}`}>
                            {step.substeps && renderSubsteps(step.substeps)}
                          </CollapsibleContent>
                        </div>
                      </Collapsible>
                      <div className="mt-2">
                        <CommentButton sectionKey={stepKey} title={step.title} />
                      </div>
                    </div>

                    <div className="hidden md:flex flex-col items-center">
                      <div className={`w-12 h-12 rounded-full flex items-center justify-center z-10 ${
                        step.highlight
                          ? "bg-green-500 shadow-[0_0_20px_rgba(34,197,94,0.4)]"
                          : "bg-gradient-primary shadow-glow"
                      }`}>
                        <span className="font-display font-bold text-primary-foreground">{step.step}</span>
                      </div>
                    </div>

                    <div className="hidden md:block flex-1" />
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Roadmap;
