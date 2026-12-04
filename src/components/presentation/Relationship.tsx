import { motion } from "framer-motion";
import { useInView } from "framer-motion";
import { useRef } from "react";
import { Shield, HeartHandshake, Lightbulb, Calendar, Phone, BookOpen, Clock } from "lucide-react";

const trustPillars = [
  { icon: Shield, title: "Safe", description: "Consistent deliveries, stable quality, no surprises" },
  { icon: HeartHandshake, title: "Supported", description: "Help with menu, machinery, recipes, staff training" },
  { icon: Lightbulb, title: "Understood", description: "We get their concept, customers, and constraints" }
];

const processElements = [
  { icon: Calendar, text: "Scheduled check-ins" },
  { icon: Phone, text: "Follow-up calls after first orders" },
  { icon: BookOpen, text: "Standard onboarding support" },
  { icon: Clock, text: "Clear service levels & response times" }
];

const Relationship = () => {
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
            04 / Relationship
          </span>
          <h2 className="font-display text-3xl md:text-4xl lg:text-5xl font-bold text-foreground mb-6">
            Why Clients Stay
          </h2>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
            In specialty coffee, people don't stay only because of price or quality. They stay because they feel something more.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.7, delay: 0.2 }}
          className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-16 max-w-4xl mx-auto"
        >
          {trustPillars.map((pillar, index) => (
            <motion.div
              key={pillar.title}
              initial={{ opacity: 0, y: 20 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.5, delay: 0.3 + index * 0.1 }}
              className="relative p-8 rounded-2xl border border-border bg-card text-center group hover:border-primary/40 transition-all duration-300"
            >
              <div className="absolute inset-0 rounded-2xl bg-primary/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
              <div className="relative">
                <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto mb-4">
                  <pillar.icon className="w-8 h-8 text-primary" />
                </div>
                <h3 className="font-display text-2xl font-bold text-foreground mb-3">{pillar.title}</h3>
                <p className="text-muted-foreground">{pillar.description}</p>
              </div>
            </motion.div>
          ))}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.7, delay: 0.5 }}
          className="max-w-3xl mx-auto"
        >
          <div className="p-8 rounded-2xl bg-gradient-card border border-border">
            <p className="text-center text-foreground mb-6 text-lg">
              What looks like a "personal connection" is usually<br />
              <span className="text-gradient font-semibold">security + proactive support</span>
            </p>
            <p className="text-center text-muted-foreground mb-8">
              This can and should be turned into process:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {processElements.map((element, index) => (
                <motion.div
                  key={element.text}
                  initial={{ opacity: 0, x: -10 }}
                  animate={isInView ? { opacity: 1, x: 0 } : {}}
                  transition={{ duration: 0.4, delay: 0.6 + index * 0.1 }}
                  className="flex items-center gap-4 p-4 rounded-xl bg-secondary/50"
                >
                  <element.icon className="w-5 h-5 text-primary flex-shrink-0" />
                  <span className="text-foreground font-medium">{element.text}</span>
                </motion.div>
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
};

export default Relationship;
