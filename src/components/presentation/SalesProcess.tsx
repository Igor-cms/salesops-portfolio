import { motion } from "framer-motion";
import { useInView } from "framer-motion";
import { useRef } from "react";
import { Sparkles, MessageSquare, FileText, Package, RefreshCw } from "lucide-react";

const processSteps = [
  {
    icon: Sparkles,
    title: "Lead Generation",
    description: "How people raise their hands and show interest",
    details: ["Events & trade shows", "Referrals", "Instagram & social", "Website inquiries", "Machinery partnerships"]
  },
  {
    icon: MessageSquare,
    title: "First Contact & Discovery",
    description: "Understanding who they are and what they need",
    details: ["Service style & volumes", "Margins & constraints", "Growth ambitions", "Current pain points"]
  },
  {
    icon: FileText,
    title: "Offer & Proposal",
    description: "Presenting solutions that make it easy to say yes",
    details: ["Clear problem-solution fit", "Risk reduction", "Value demonstration", "Competitive positioning"]
  },
  {
    icon: Package,
    title: "Onboarding & First Orders",
    description: "Making the first purchase safe and guided",
    details: ["Smooth implementation", "Quick wins", "Clear expectations", "Support setup"]
  },
  {
    icon: RefreshCw,
    title: "Follow-up & Retention",
    description: "Ensuring they stay and grow with us over time",
    details: ["Performance monitoring", "Proactive adjustments", "Relationship building", "Expansion opportunities"]
  }
];

const SalesProcess = () => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-100px" });

  return (
    <section ref={ref} className="relative py-24 md:py-32 overflow-hidden">
      <div className="absolute inset-0 bg-muted/30" />
      
      <div className="relative z-10 container mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
          className="text-center mb-16"
        >
          <span className="inline-block px-3 py-1 text-xs font-medium uppercase tracking-wider text-primary border border-primary/30 rounded-full mb-4">
            02 / The Process
          </span>
          <h2 className="font-display text-3xl md:text-4xl lg:text-5xl font-bold text-foreground mb-6">
            Sales as a Sequence
          </h2>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
            We treat sales as a sequence of steps, not isolated actions. Each stage flows into the next.
          </p>
        </motion.div>

        <div className="relative max-w-4xl mx-auto">
          <div className="absolute left-8 top-0 bottom-0 w-px bg-gradient-to-b from-primary/50 via-primary/20 to-transparent hidden md:block" />

          {processSteps.map((step, index) => (
            <motion.div
              key={step.title}
              initial={{ opacity: 0, x: -20 }}
              animate={isInView ? { opacity: 1, x: 0 } : {}}
              transition={{ duration: 0.6, delay: 0.1 * index }}
              className="relative mb-8 last:mb-0"
            >
              <div className="flex gap-6 md:gap-8">
                <div className="relative z-10 flex-shrink-0">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-card border border-border flex items-center justify-center shadow-card">
                    <step.icon className="w-7 h-7 text-primary" />
                  </div>
                </div>

                <div className="flex-1 pb-8">
                  <div className="p-6 rounded-xl bg-card border border-border hover:border-primary/30 transition-colors duration-300">
                    <div className="flex items-start justify-between gap-4 mb-3">
                      <div>
                        <span className="text-xs font-medium text-primary mb-1 block">Step {index + 1}</span>
                        <h3 className="font-display text-xl font-semibold text-foreground">{step.title}</h3>
                      </div>
                    </div>
                    <p className="text-muted-foreground mb-4">{step.description}</p>
                    <div className="flex flex-wrap gap-2">
                      {step.details.map((detail) => (
                        <span
                          key={detail}
                          className="px-3 py-1 text-xs font-medium rounded-full bg-secondary text-secondary-foreground"
                        >
                          {detail}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default SalesProcess;
