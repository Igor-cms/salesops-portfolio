import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { FileText, ChevronDown, ChevronUp } from 'lucide-react';

interface ExecutiveSummaryCardProps {
  summary: string;
}

export function ExecutiveSummaryCard({ summary }: ExecutiveSummaryCardProps) {
  const [isOpen, setIsOpen] = useState(false);
  
  const summaryPreview = summary.split('\n').slice(0, 3).join('\n') + 
    (summary.split('\n').length > 3 ? '...' : '');

  return (
    <Card>
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CollapsibleTrigger asChild>
          <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <FileText className="h-5 w-5 text-primary" />
                  Resumo Executivo
                </CardTitle>
                <CardDescription>Visão geral da estratégia mensal</CardDescription>
              </div>
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                {isOpen ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </Button>
            </div>
            {/* Preview when collapsed */}
            {!isOpen && (
              <div className="text-muted-foreground text-sm mt-2 line-clamp-2">
                {summaryPreview}
              </div>
            )}
          </CardHeader>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent>
            <div className="text-muted-foreground leading-relaxed whitespace-pre-wrap text-sm">
              {summary.split('\n').map((line, index) => {
                const formattedLine = line.replace(
                  /\*\*(.+?)\*\*/g, 
                  '<strong class="text-foreground font-semibold">$1</strong>'
                );
                if (formattedLine !== line) {
                  return <span key={index} dangerouslySetInnerHTML={{ __html: formattedLine + '\n' }} />;
                }
                return <span key={index}>{line + '\n'}</span>;
              })}
            </div>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
