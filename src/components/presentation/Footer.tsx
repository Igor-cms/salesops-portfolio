import { motion } from "framer-motion";
import { useInView } from "framer-motion";
import { useRef } from "react";

const Footer = () => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-50px" });

  return (
    <footer ref={ref} className="relative py-20 overflow-hidden">
      <div className="absolute inset-0 bg-card" />
      
      <div className="relative z-10 container mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
          className="text-center"
        >
          <div className="font-display text-2xl font-bold text-primary mb-8">SalesOps</div>
          
          <p className="text-muted-foreground mb-8 max-w-md mx-auto">
            Building systematic excellence in specialty coffee sales.
          </p>
          
          <div className="flex items-center justify-center gap-4 text-sm text-muted-foreground">
            <span>© {new Date().getFullYear()} SalesOps</span>
            <span className="w-1 h-1 rounded-full bg-muted-foreground" />
            <span>Confidential</span>
          </div>
        </motion.div>
      </div>
    </footer>
  );
};

export default Footer;
