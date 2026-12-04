import { motion } from "framer-motion";
import { useInView } from "framer-motion";
import { useRef } from "react";
import { Search, Map, Gem, Users, FlaskConical, Target, Rocket, Link as LinkIcon } from "lucide-react";
import CommentButton from "./CommentButton";

const SalesApproach = () => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-100px" });

  return (
    <section ref={ref} className="relative py-24 md:py-32 overflow-hidden">
      <div className="absolute inset-0 bg-gradient-dark" />
      
      <div className="relative z-10 container mx-auto px-6">
        {/* Section header */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
          className="mb-16"
        >
          <span className="inline-block px-3 py-1 text-xs font-medium uppercase tracking-wider text-primary border border-primary/30 rounded-full mb-4">
            05 / Our Approach
          </span>
          <h2 className="font-display text-3xl md:text-4xl lg:text-5xl font-bold text-foreground mb-6">
            How We Work With You
          </h2>
          <p className="text-lg text-muted-foreground max-w-3xl">
            Whether you already sell well or are entering new markets, our approach follows the same proven steps — diagnose, structure, test, and scale.
          </p>
        </motion.div>

        {/* Steps */}
        <div className="space-y-8">
          {/* Step 1 */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={isInView ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="p-8 md:p-10 rounded-2xl border border-border bg-card"
          >
            <div className="flex items-center gap-4 mb-6">
              <div className="p-3 rounded-xl bg-primary/10 border border-primary/20">
                <Search className="w-6 h-6 text-primary" />
              </div>
              <div>
                <span className="text-xs font-bold text-primary uppercase tracking-wider">Step 01</span>
                <h3 className="font-display text-xl md:text-2xl font-semibold text-foreground">
                  Understand How You Make Money
                </h3>
              </div>
            </div>
            
            <p className="text-muted-foreground mb-6">
              We start by answering: <span className="text-foreground font-medium">Who are your best clients?</span>
            </p>
            
            <div className="grid md:grid-cols-2 gap-6 mb-6">
              <div className="p-4 rounded-xl bg-primary/5 border border-primary/10">
                <p className="text-foreground">Typically, the top ~5% of clients generate <span className="text-primary font-semibold">40–50% of revenue</span>.</p>
              </div>
              <div className="p-4 rounded-xl bg-primary/5 border border-primary/10">
                <p className="text-foreground">We focus on the <span className="text-primary font-semibold">top 20 accounts</span> that leave the most profit, not just revenue.</p>
              </div>
            </div>
            
            <div className="mb-6">
              <h4 className="text-foreground font-medium mb-3">For each top client we map:</h4>
              <ul className="space-y-2">
                {[
                  "How they found you (channel)",
                  "Their AOV and purchase frequency",
                  "What products they buy and in what pattern",
                  "What problem you solved for them (what was happening when they chose you)",
                  "What they get from you that they don't get elsewhere"
                ].map((point, i) => (
                  <li key={i} className="flex items-start gap-3 text-muted-foreground">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
            
            <div className="p-4 rounded-xl bg-muted/50 border border-border">
              <h4 className="text-foreground font-medium mb-2">Then we compare this to:</h4>
              <ul className="space-y-1 mb-3">
                <li className="text-muted-foreground">• The average client</li>
                <li className="text-muted-foreground">• Clients that stopped buying (churn)</li>
              </ul>
              <p className="text-primary font-medium">This shows us what really creates stickiness.</p>
            </div>
            
            <div className="mt-6 pt-4 border-t border-border/50">
              <CommentButton sectionKey="approach-step-1" title="Step 1: Understand How You Make Money" />
            </div>
          </motion.div>

          {/* Step 2 */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={isInView ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.6, delay: 0.15 }}
            className="p-8 md:p-10 rounded-2xl border border-border bg-card"
          >
            <div className="flex items-center gap-4 mb-6">
              <div className="p-3 rounded-xl bg-primary/10 border border-primary/20">
                <Map className="w-6 h-6 text-primary" />
              </div>
              <div>
                <span className="text-xs font-bold text-primary uppercase tracking-wider">Step 02</span>
                <h3 className="font-display text-xl md:text-2xl font-semibold text-foreground">
                  Map the Process & Find Bottlenecks
                </h3>
              </div>
            </div>
            
            <p className="text-muted-foreground mb-4">We map the actual, real process today, for example:</p>
            <div className="p-4 rounded-xl bg-muted/50 border border-border mb-6 italic text-foreground">
              "A client asks to join the wholesale program → some % of them place an order."
            </div>
            
            <h4 className="text-foreground font-medium mb-4">We want to understand:</h4>
            <div className="grid md:grid-cols-3 gap-4 mb-6">
              {[
                { q: "What triggers this request?", d: "How did they discover you and why did they decide to contact you at that moment?" },
                { q: "Where do the best customers come from?", d: "Which channels generate the most profitable accounts?" },
                { q: "What's happening in their business?", d: "New shop opening, changing roaster, quality complaints, margin pressure, etc." }
              ].map((item, i) => (
                <div key={i} className="p-4 rounded-xl bg-primary/5 border border-primary/10">
                  <p className="text-foreground font-medium mb-2">{item.q}</p>
                  <p className="text-sm text-muted-foreground">{item.d}</p>
                </div>
              ))}
            </div>
            
            <div className="p-4 rounded-xl bg-muted/50 border border-border">
              <h4 className="text-foreground font-medium mb-3">From there, we ask:</h4>
              <ul className="space-y-2">
                {[
                  "Is the bottleneck the number of leads (not enough hands raised)?",
                  "Or is it conversion (many leads, few become customers)?",
                  "Or is it retention/frequency (they buy once and disappear)?",
                  "Or is it share of wallet (you're not their main supplier)?"
                ].map((point, i) => (
                  <li key={i} className="flex items-start gap-3 text-muted-foreground">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
            
            <div className="mt-6 pt-4 border-t border-border/50">
              <CommentButton sectionKey="approach-step-2" title="Step 2: Map Process & Find Bottlenecks" />
            </div>
          </motion.div>

          {/* Step 3 */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={isInView ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="p-8 md:p-10 rounded-2xl border border-border bg-card"
          >
            <div className="flex items-center gap-4 mb-6">
              <div className="p-3 rounded-xl bg-primary/10 border border-primary/20">
                <Gem className="w-6 h-6 text-primary" />
              </div>
              <div>
                <span className="text-xs font-bold text-primary uppercase tracking-wider">Step 03</span>
                <h3 className="font-display text-xl md:text-2xl font-semibold text-foreground">
                  Clarify the Core Offer & Value
                </h3>
              </div>
            </div>
            
            <p className="text-muted-foreground mb-4">We analyze the offer using a simple value framework:</p>
            <div className="p-4 rounded-xl bg-primary/10 border border-primary/20 mb-6 text-center">
              <p className="text-primary font-display font-semibold text-lg">
                Value = (Dream Outcome × Likelihood of Achievement) ÷ (Time Delay × Effort & Sacrifice required)
              </p>
            </div>
            
            <h4 className="text-foreground font-medium mb-4">We ask:</h4>
            <div className="grid md:grid-cols-2 gap-4 mb-6">
              {[
                { q: "How do we increase their dream outcome?", d: "More profit, fewer headaches, better reputation, consistent quality." },
                { q: "How do we increase the likelihood of achieving that outcome?", d: "Support, recipes, training, predictable logistics." },
                { q: "How do we shorten the time until they see results?", d: "Quick start, fast first order, immediate improvements." },
                { q: "How do we reduce effort and sacrifice for them?", d: "Simple ordering process, clear pricing, one supplier for coffee + support." }
              ].map((item, i) => (
                <div key={i} className="p-4 rounded-xl bg-muted/50 border border-border">
                  <p className="text-foreground font-medium mb-2">{item.q}</p>
                  <p className="text-sm text-muted-foreground">{item.d}</p>
                </div>
              ))}
            </div>
            
            <div className="p-5 rounded-xl bg-primary/5 border border-primary/20">
              <p className="text-foreground font-medium mb-2">We need to clearly define:</p>
              <ul className="space-y-2">
                <li className="flex items-start gap-3 text-primary">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
                  <span>Why will people buy and keep buying?</span>
                </li>
                <li className="flex items-start gap-3 text-primary">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
                  <span>What is the category-of-one offer that takes you out of pure commodity competition?</span>
                </li>
              </ul>
            </div>
            
            <div className="mt-6 pt-4 border-t border-border/50">
              <CommentButton sectionKey="approach-step-3" title="Step 3: Core Offer & Value" />
            </div>
          </motion.div>

          {/* Step 4 */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={isInView ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.6, delay: 0.25 }}
            className="p-8 md:p-10 rounded-2xl border border-border bg-card"
          >
            <div className="flex items-center gap-4 mb-6">
              <div className="p-3 rounded-xl bg-primary/10 border border-primary/20">
                <Rocket className="w-6 h-6 text-primary" />
              </div>
              <div>
                <span className="text-xs font-bold text-primary uppercase tracking-wider">Step 04</span>
                <h3 className="font-display text-xl md:text-2xl font-semibold text-foreground">
                  Test & Learn Before Scaling
                </h3>
              </div>
            </div>
            
            <p className="text-muted-foreground mb-6">
              Before scaling aggressively, we run controlled tests to validate what works:
            </p>
            
            <div className="grid md:grid-cols-2 gap-6 mb-6">
              <div className="p-5 rounded-xl bg-primary/5 border border-primary/20">
                <h4 className="text-foreground font-semibold mb-3">With existing clients</h4>
                <ul className="space-y-2">
                  <li className="text-sm text-muted-foreground">• Can we upgrade "tier B" accounts into "tier A" with a better structured offer?</li>
                  <li className="text-sm text-muted-foreground">• Can we increase frequency and AOV with tailored offers and support?</li>
                  <li className="text-sm text-muted-foreground">• Are there products or services they could buy from us?</li>
                </ul>
              </div>
              <div className="p-5 rounded-xl bg-primary/5 border border-primary/20">
                <h4 className="text-foreground font-semibold mb-3">With new prospects</h4>
                <ul className="space-y-2">
                  <li className="text-sm text-muted-foreground">• Reach out to different profiles and test different angles</li>
                  <li className="text-sm text-muted-foreground">• Observe how they react to price, quality, and messaging</li>
                  <li className="text-sm text-muted-foreground">• Track what objections appear and what resonates</li>
                </ul>
              </div>
            </div>
            
            <div className="p-5 rounded-xl bg-primary/10 border border-primary/20">
              <p className="text-foreground">
                <span className="text-primary font-semibold">The goal is learning, not volume:</span> Define offers that are truly appealing and make clients stick over time. We test, measure, and iterate before committing resources to scale.
              </p>
            </div>
            
            <div className="mt-6 pt-4 border-t border-border/50">
              <CommentButton sectionKey="approach-step-4" title="Step 4: Test & Learn" />
            </div>
          </motion.div>

          {/* Step 5 */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={isInView ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.6, delay: 0.3 }}
            className="p-8 md:p-10 rounded-2xl border border-border bg-card"
          >
            <div className="flex items-center gap-4 mb-6">
              <div className="p-3 rounded-xl bg-primary/10 border border-primary/20">
                <FlaskConical className="w-6 h-6 text-primary" />
              </div>
              <div>
                <span className="text-xs font-bold text-primary uppercase tracking-wider">Step 05</span>
                <h3 className="font-display text-xl md:text-2xl font-semibold text-foreground">
                  3-Step Discovery Process
                </h3>
              </div>
            </div>
            
            <p className="text-muted-foreground mb-6">
              If we cannot clearly answer "why do your best clients buy and stay?", we run a three-step discovery:
            </p>
            
            <div className="grid md:grid-cols-3 gap-6">
              <div className="p-5 rounded-xl bg-primary/5 border border-primary/20">
                <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center mb-3">
                  <span className="text-primary font-bold">1</span>
                </div>
                <h4 className="text-foreground font-semibold mb-3">Data Review</h4>
                <ul className="space-y-2">
                  <li className="text-sm text-muted-foreground">• Analyze top clients' first orders, journey, channels and product mix.</li>
                  <li className="text-sm text-muted-foreground">• Compare with the average and with clients who churned.</li>
                </ul>
              </div>
              
              <div className="p-5 rounded-xl bg-primary/5 border border-primary/20">
                <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center mb-3">
                  <span className="text-primary font-bold">2</span>
                </div>
                <h4 className="text-foreground font-semibold mb-3">Client Interviews</h4>
                <p className="text-sm text-primary font-medium mb-2">5 top clients, 5 "average" clients, 5 good clients who no longer buy.</p>
                <p className="text-sm text-muted-foreground">We ask what they value, what made them choose you, what worries they had, and what would make them leave.</p>
              </div>
              
              <div className="p-5 rounded-xl bg-primary/5 border border-primary/20">
                <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center mb-3">
                  <span className="text-primary font-bold">3</span>
                </div>
                <h4 className="text-foreground font-semibold mb-3">Mystery Shopper</h4>
                <ul className="space-y-2">
                  <li className="text-sm text-muted-foreground">• We simulate being a new customer to experience the sales process from the outside.</li>
                  <li className="text-sm text-muted-foreground">• This reveals gaps in communication, responsiveness and clarity of the offer.</li>
                </ul>
              </div>
            </div>
            
            <div className="mt-6 pt-4 border-t border-border/50">
              <CommentButton sectionKey="approach-step-5" title="Step 5: Discovery Process" />
            </div>
          </motion.div>

          {/* Step 6 */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={isInView ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.6, delay: 0.35 }}
            className="p-8 md:p-10 rounded-2xl border border-border bg-card"
          >
            <div className="flex items-center gap-4 mb-6">
              <div className="p-3 rounded-xl bg-primary/10 border border-primary/20">
                <Target className="w-6 h-6 text-primary" />
              </div>
              <div>
                <span className="text-xs font-bold text-primary uppercase tracking-wider">Step 06</span>
                <h3 className="font-display text-xl md:text-2xl font-semibold text-foreground">
                  Focus on the Main Bottleneck
                </h3>
              </div>
            </div>
            
            <p className="text-muted-foreground mb-6">After this diagnosis, we:</p>
            
            <div className="space-y-3 mb-6">
              {[
                "Choose one part of the process we believe is limiting growth (e.g., conversion from \"wholesale interest\" to \"first order\", or frequency of reorders).",
                "Standardize and measure everything else, so we're always doing the same thing in the other stages.",
                "Change only that one part, test, and measure impact.",
                "When that stops being the bottleneck, we move to the next constraint."
              ].map((action, i) => (
                <div key={i} className="flex items-start gap-4 p-4 rounded-xl bg-muted/50 border border-border">
                  <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <span className="text-primary text-xs font-bold">{i + 1}</span>
                  </div>
                  <p className="text-muted-foreground">{action}</p>
                </div>
              ))}
            </div>
            
            <div className="p-5 rounded-xl bg-primary/10 border border-primary/20">
              <h4 className="text-foreground font-medium mb-3">Once we've optimized conversion and retention, we scale:</h4>
              <ul className="space-y-2">
                <li className="flex items-start gap-3 text-primary">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
                  <span>Expanding in regions where you're already known</span>
                </li>
                <li className="flex items-start gap-3 text-primary">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
                  <span>Then progressively into completely new markets</span>
                </li>
              </ul>
            </div>
            
            <div className="mt-6 pt-4 border-t border-border/50">
              <CommentButton sectionKey="approach-step-6" title="Step 6: Focus on Bottleneck" />
            </div>
          </motion.div>

          {/* Step 7 */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={isInView ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.6, delay: 0.4 }}
            className="p-8 md:p-10 rounded-2xl border border-border bg-card"
          >
            <div className="flex items-center gap-4 mb-6">
              <div className="p-3 rounded-xl bg-primary/10 border border-primary/20">
                <LinkIcon className="w-6 h-6 text-primary" />
              </div>
              <div>
                <span className="text-xs font-bold text-primary uppercase tracking-wider">Step 07</span>
                <h3 className="font-display text-xl md:text-2xl font-semibold text-foreground">
                  Making Clients Sticky
                </h3>
              </div>
            </div>
            
            <p className="text-muted-foreground mb-6">Our objective is not just to sell a few bags, but to:</p>
            
            <div className="grid md:grid-cols-3 gap-4 mb-6">
              <div className="p-4 rounded-xl bg-primary/5 border border-primary/10 text-center">
                <p className="text-foreground font-medium">Become a long-term partner</p>
              </div>
              <div className="p-4 rounded-xl bg-primary/5 border border-primary/10 text-center">
                <p className="text-foreground font-medium">Have clients that buy frequently</p>
              </div>
              <div className="p-4 rounded-xl bg-primary/5 border border-primary/10 text-center">
                <p className="text-foreground font-medium">Achieve a meaningful share of their coffee wallet</p>
              </div>
            </div>
            
            <div className="mb-6">
              <h4 className="text-foreground font-medium mb-4">To do this, we:</h4>
              <div className="space-y-3">
                <div className="p-4 rounded-xl bg-muted/50 border border-border">
                  <p className="text-muted-foreground">Define clearly who we are targeting <span className="text-foreground">(ideal client profile)</span></p>
                </div>
                <div className="p-4 rounded-xl bg-muted/50 border border-border">
                  <p className="text-muted-foreground">Define one or two core offers that speak directly to their pains</p>
                </div>
                <div className="p-4 rounded-xl bg-muted/50 border border-border">
                  <p className="text-muted-foreground mb-2">Build a simple, repeatable process for:</p>
                  <div className="flex flex-wrap gap-2">
                    {["Outreach", "Discovery", "Offer", "Onboarding", "Follow-up"].map((step, i) => (
                      <span key={i} className="px-3 py-1 rounded-full bg-primary/10 text-primary text-sm font-medium">
                        {step}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            
            <div className="p-5 rounded-xl bg-primary/10 border border-primary/20">
              <h4 className="text-foreground font-medium mb-3">Once we see product–market–offer fit, we:</h4>
              <ul className="space-y-2">
                <li className="flex items-start gap-3 text-primary">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
                  <span>Standardize the process</span>
                </li>
                <li className="flex items-start gap-3 text-primary">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
                  <span>Train the sales team</span>
                </li>
                <li className="flex items-start gap-3 text-primary">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
                  <span>Scale lead generation in that direction</span>
                </li>
              </ul>
            </div>
            
            <div className="mt-6 pt-4 border-t border-border/50">
              <CommentButton sectionKey="approach-step-7" title="Step 7: Making Clients Sticky" />
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
};

export default SalesApproach;
