import { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  MessageSquare,
  Copy,
  ThumbsUp,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  DollarSign,
  Clock,
  Users,
  Sparkles,
  Search,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const CATEGORY_ICONS: Record<string, React.ElementType> = {
  'Preço': DollarSign,
  'Concorrência': ShieldAlert,
  'Timing': Clock,
  'Decisor': Users,
  'Produto': Sparkles,
};

interface TalkTrack {
  id: string;
  objection_text: string;
  response_template: string | null;
  objection_category: string;
  use_count: number;
}

interface TalkTracksSectionProps {
  talkTracks: TalkTrack[];
  onCopy: (text: string, label: string) => void;
  onIncrementUse: (trackId: string) => void;
}

const PREVIEW_LENGTH = 120;

export function TalkTracksSection({ talkTracks, onCopy, onIncrementUse }: TalkTracksSectionProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');

  const toggle = (id: string) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredTracks = useMemo(() => {
    if (!searchQuery.trim()) return talkTracks;
    const q = searchQuery.toLowerCase();
    return talkTracks.filter(t =>
      t.objection_text.toLowerCase().includes(q) ||
      (t.response_template ?? '').toLowerCase().includes(q)
    );
  }, [talkTracks, searchQuery]);

  const isFiltering = searchQuery.trim().length > 0;

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2 shrink-0">
            <MessageSquare className="h-4 w-4 text-accent" />
            Talk Tracks Sugeridos
            <span className="text-xs text-muted-foreground font-normal">
              {isFiltering ? `(${filteredTracks.length}/${talkTracks.length})` : `(${talkTracks.length})`}
            </span>
          </CardTitle>
          <div className="relative w-48">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search talk tracks..."
              className="h-7 text-xs pl-7 pr-2"
            />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {filteredTracks.length === 0 && isFiltering && (
          <p className="text-xs text-muted-foreground text-center py-4">No talk tracks found</p>
        )}
        {filteredTracks.map((track) => {
          const CategoryIcon = CATEGORY_ICONS[track.objection_category] || MessageSquare;
          const isExpanded = expandedIds.has(track.id);
          const template = track.response_template || '';
          const needsTruncation = template.length > PREVIEW_LENGTH;
          const previewText = needsTruncation ? template.slice(0, PREVIEW_LENGTH).trimEnd() + '…' : template;

          return (
            <div
              key={track.id}
              className="group border rounded-lg p-3 hover:bg-muted/50 transition-colors"
            >
              <div className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-full bg-accent/10 flex items-center justify-center shrink-0 mt-0.5">
                  <CategoryIcon className="h-3.5 w-3.5 text-accent" />
                </div>
                <div className="flex-1 min-w-0">
                  {/* Header row */}
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-foreground/90 italic leading-snug">
                      "{track.objection_text}"
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      {track.use_count > 0 && (
                        <span className="text-[10px] text-muted-foreground bg-muted rounded-full px-1.5 py-0.5">
                          {track.use_count}x
                        </span>
                      )}
                      {template && (
                        <>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                            onClick={() => onCopy(template, 'Resposta')}
                          >
                            <Copy className="h-3 w-3" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                            onClick={() => onIncrementUse(track.id)}
                          >
                            <ThumbsUp className="h-3 w-3" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Response preview / expanded */}
                  {template && (
                    <div className="mt-1.5">
                      <p className={cn(
                        "text-xs text-muted-foreground whitespace-pre-wrap leading-relaxed transition-all duration-200",
                      )}>
                        {isExpanded ? template : previewText}
                      </p>
                      {needsTruncation && (
                        <Button
                          variant="link"
                          size="sm"
                          className="h-auto p-0 mt-1 text-xs text-primary"
                          onClick={() => toggle(track.id)}
                        >
                          {isExpanded ? (
                            <>Ver menos <ChevronUp className="h-3 w-3 ml-0.5" /></>
                          ) : (
                            <>Ver resposta completa <ChevronDown className="h-3 w-3 ml-0.5" /></>
                          )}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
