import Navigation from "@/components/presentation/Navigation";
import Hero from "@/components/presentation/Hero";
import Overview from "@/components/presentation/Overview";
import SalesProcess from "@/components/presentation/SalesProcess";
import Metrics from "@/components/presentation/Metrics";
import Relationship from "@/components/presentation/Relationship";
import SalesApproach from "@/components/presentation/SalesApproach";
import Roadmap from "@/components/presentation/Roadmap";
import Footer from "@/components/presentation/Footer";

const SalesPresentation = () => {
  return (
    <div className="min-h-screen bg-background">
      <Navigation />
      
      <main>
        <Hero />
        
        <div id="overview">
          <Overview />
        </div>
        
        <div id="process">
          <SalesProcess />
        </div>
        
        <div id="metrics">
          <Metrics />
        </div>
        
        <div id="relationship">
          <Relationship />
        </div>
        
        <div id="approach">
          <SalesApproach />
        </div>
        
        <div id="roadmap">
          <Roadmap />
        </div>
      </main>
      
      <Footer />
    </div>
  );
};

export default SalesPresentation;
