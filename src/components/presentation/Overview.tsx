import { motion } from "framer-motion";
import { useInView } from "framer-motion";
import { useRef } from "react";
import { Search, Cog, TrendingUp, ArrowRight } from "lucide-react";

const Overview = () => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-100px" });

  return (
    <section ref={ref} className="relative py-24 md:py-32 overflow-hidden">
      <div className="absolute inset-0 bg-gradient-dark" />
      
      <div className="relative z-10 container mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
          className="mb-16"
        >
          <span className="inline-block px-3 py-1 text-xs font-medium uppercase tracking-wider text-primary border border-primary/30 rounded-full mb-4">
            01 / Overview
          </span>
          <h2 className="font-display text-3xl md:text-4xl lg:text-5xl font-bold text-foreground mb-6">
            Sales as a System
          </h2>
          <p className="text-lg text-muted-foreground max-w-2xl">
            We treat sales as a system built on three pillars — not a collection of isolated actions. This framework applies whether you're optimizing existing sales or entering new markets.
          </p>
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {[
            {
              icon: Search,
              step: "Diagnose",
              title: "Understand What Works",
              desc: "We start by mapping your current reality — who your best clients are, how they found you, and where the real bottlenecks are.",
              action: "Data-driven clarity"
            },
            {
              icon: Cog,
              step: "Structure",
              title: "Build the Process",
              desc: "We turn what works into a repeatable, measurable system — clear stages, defined metrics, and standard routines.",
              action: "Predictable & scalable"
            },
            {
              icon: TrendingUp,
              step: "Optimize",
              title: "Focus & Scale",
              desc: "We identify the one main constraint limiting growth, fix it, measure the impact, then move to the next bottleneck.",
              action: "Continuous improvement"
            }
          ].map((item, index) => (
            <motion.div
              key={item.step}
              initial={{ opacity: 0, y: 30 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.7, delay: 0.2 + index * 0.1 }}
              className="group relative p-8 rounded-2xl border border-border bg-gradient-card hover:border-primary/40 transition-all duration-500"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full blur-2xl group-hover:bg-primary/10 transition-colors duration-500" />
              
              <div className="relative">
                <div className="flex items-center gap-4 mb-6">
                  <div className="p-3 rounded-xl bg-primary/10 border border-primary/20">
                    <item.icon className="w-6 h-6 text-primary" />
                  </div>
                  <div>
                    <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Step {index + 1}</span>
                    <h3 className="font-display text-xl font-semibold text-foreground">{item.step}</h3>
                  </div>
                </div>
                
                <h4 className="font-display text-lg font-medium text-foreground mb-3">{item.title}</h4>
                <p className="text-muted-foreground mb-6 leading-relaxed">{item.desc}</p>
                
                <div className="flex items-center gap-2 text-primary font-medium">
                  <ArrowRight className="w-4 h-4" />
                  <span>{item.action}</span>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default Overview;
