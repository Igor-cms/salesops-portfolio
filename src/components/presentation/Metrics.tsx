import { motion } from "framer-motion";
import { useInView } from "framer-motion";
import { useRef } from "react";
import { TrendingUp, Users, ShoppingCart, Clock, Heart, PieChart } from "lucide-react";

const metrics = [
  { icon: Users, label: "Leads", desc: "Volume, source & quality" },
  { icon: TrendingUp, label: "Conversion", desc: "% leads → customers" },
  { icon: ShoppingCart, label: "AOV", desc: "Average order value" },
  { icon: Clock, label: "Frequency", desc: "Purchase cadence" },
  { icon: Heart, label: "LTV", desc: "Lifetime value" },
  { icon: PieChart, label: "Share of Wallet", desc: "% of their coffee spend" },
];

const bottleneckQuestions = [
  "Do we need more leads?",
  "Do we need better conversion?",
  "Do we need higher frequency?",
  "Do we need higher ticket per order?",
  "Do we need clients to stay longer?",
];

const Metrics = () => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-100px" });

  return (
    <section ref={ref} className="relative py-24 md:py-32 overflow-hidden">
      <div className="absolute inset-0 bg-gradient-dark" />
      <div className="absolute inset-0 geometric-pattern" />
      
      <div className="relative z-10 container mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
          className="mb-16"
        >
          <span className="inline-block px-3 py-1 text-xs font-medium uppercase tracking-wider text-primary border border-primary/30 rounded-full mb-4">
            03 / Metrics
          </span>
          <h2 className="font-display text-3xl md:text-4xl lg:text-5xl font-bold text-foreground mb-6">
            Process Without Numbers<br />
            <span className="text-muted-foreground">is Guesswork</span>
          </h2>
          <p className="text-lg text-muted-foreground max-w-2xl">
            For each stage, we track specific metrics that show where the real bottleneck is.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.7, delay: 0.2 }}
          className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-16"
        >
          {metrics.map((metric, index) => (
            <motion.div
              key={metric.label}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={isInView ? { opacity: 1, scale: 1 } : {}}
              transition={{ duration: 0.5, delay: 0.3 + index * 0.05 }}
              className="group p-5 rounded-xl border border-border bg-card/50 backdrop-blur-sm hover:bg-card hover:border-primary/30 transition-all duration-300 text-center"
            >
              <metric.icon className="w-8 h-8 text-primary mx-auto mb-3 group-hover:scale-110 transition-transform duration-300" />
              <h4 className="font-display font-semibold text-foreground mb-1">{metric.label}</h4>
              <p className="text-xs text-muted-foreground">{metric.desc}</p>
            </motion.div>
          ))}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.7, delay: 0.4 }}
          className="max-w-3xl mx-auto"
        >
          <div className="p-8 rounded-2xl bg-gradient-card border border-border">
            <h3 className="font-display text-xl font-semibold text-foreground mb-6 text-center">
              These metrics reveal our <span className="text-gradient">true bottleneck</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {bottleneckQuestions.map((question, index) => (
                <motion.div
                  key={question}
                  initial={{ opacity: 0, x: -10 }}
                  animate={isInView ? { opacity: 1, x: 0 } : {}}
                  transition={{ duration: 0.4, delay: 0.5 + index * 0.05 }}
                  className="flex items-center gap-3 p-3 rounded-lg bg-secondary/50"
                >
                  <span className="w-6 h-6 rounded-full bg-primary/20 text-primary text-xs font-bold flex items-center justify-center flex-shrink-0">
                    {index + 1}
                  </span>
                  <span className="text-sm text-foreground">{question}</span>
                </motion.div>
              ))}
            </div>
            <p className="text-center text-muted-foreground mt-6 text-sm">
              We always focus on <span className="text-primary font-medium">one main bottleneck at a time</span>, while standardizing the rest.
            </p>
          </div>
        </motion.div>
      </div>
    </section>
  );
};

export default Metrics;
