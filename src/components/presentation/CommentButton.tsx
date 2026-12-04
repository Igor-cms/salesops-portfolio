import { useState, useEffect } from "react";
import { MessageSquarePlus, MessageSquare, Send, ChevronDown, ChevronUp, Pencil, Trash2, X, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useToast } from "@/hooks/use-toast";

interface Comment {
  id: string;
  text: string;
  timestamp: string;
  author: string;
}

interface Comments {
  [key: string]: Comment[];
}

const STORAGE_KEY = "Harbor-presentation-comments";

export const getComments = (): Comments => {
  const saved = localStorage.getItem(STORAGE_KEY);
  return saved ? JSON.parse(saved) : {};
};

export const saveComments = (comments: Comments) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(comments));
};

interface CommentButtonProps {
  sectionKey: string;
  title: string;
  className?: string;
}

const CommentButton = ({ sectionKey, title, className = "" }: CommentButtonProps) => {
  const [newComment, setNewComment] = useState("");
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const { toast } = useToast();

  useEffect(() => {
    const allComments = getComments();
    setComments(allComments[sectionKey] || []);
  }, [sectionKey]);

  const handleSubmit = () => {
    if (newComment.trim()) {
      const newCommentObj: Comment = {
        id: Date.now().toString(),
        text: newComment.trim(),
        timestamp: new Date().toISOString(),
        author: "Team"
      };
      
      const allComments = getComments();
      const updatedComments = {
        ...allComments,
        [sectionKey]: [...(allComments[sectionKey] || []), newCommentObj]
      };
      saveComments(updatedComments);
      setComments(updatedComments[sectionKey]);
      setNewComment("");
      toast({
        title: "Comment added",
        description: "Your feedback has been saved.",
      });
    }
  };

  const handleEdit = (comment: Comment) => {
    setEditingId(comment.id);
    setEditText(comment.text);
  };

  const handleSaveEdit = () => {
    if (editText.trim() && editingId) {
      const allComments = getComments();
      const updatedSectionComments = (allComments[sectionKey] || []).map(c =>
        c.id === editingId ? { ...c, text: editText.trim(), timestamp: new Date().toISOString() } : c
      );
      const updatedComments = {
        ...allComments,
        [sectionKey]: updatedSectionComments
      };
      saveComments(updatedComments);
      setComments(updatedSectionComments);
      setEditingId(null);
      setEditText("");
      toast({
        title: "Comment updated",
        description: "Your changes have been saved.",
      });
    }
  };

  const handleDelete = (id: string) => {
    const allComments = getComments();
    const updatedSectionComments = (allComments[sectionKey] || []).filter(c => c.id !== id);
    const updatedComments = {
      ...allComments,
      [sectionKey]: updatedSectionComments
    };
    saveComments(updatedComments);
    setComments(updatedSectionComments);
    toast({
      title: "Comment deleted",
      description: "The comment has been removed.",
    });
  };

  return (
    <div className={`w-full mt-4 ${className}`}>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger asChild>
          <Button 
            variant="ghost" 
            size="sm" 
            className="gap-1.5 text-muted-foreground hover:text-foreground hover:bg-muted/50 w-full justify-start"
          >
            {comments.length > 0 ? (
              <>
                <MessageSquare className="w-4 h-4" />
                <span className="text-xs">{comments.length} comment{comments.length !== 1 ? 's' : ''}</span>
              </>
            ) : (
              <>
                <MessageSquarePlus className="w-4 h-4" />
                <span className="text-xs">Add comment</span>
              </>
            )}
            {open ? <ChevronUp className="w-4 h-4 ml-auto" /> : <ChevronDown className="w-4 h-4 ml-auto" />}
          </Button>
        </CollapsibleTrigger>
        
        <CollapsibleContent className="mt-3 space-y-3">
          {comments.length > 0 && (
            <div className="space-y-2">
              {comments.map((comment) => (
                <div key={comment.id} className="p-3 rounded-lg bg-muted/50 border border-border">
                  {editingId === comment.id ? (
                    <div className="space-y-2">
                      <Textarea
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className="min-h-[80px] bg-background text-sm"
                      />
                      <div className="flex gap-2 justify-end">
                        <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                          <X className="w-3 h-3 mr-1" /> Cancel
                        </Button>
                        <Button size="sm" onClick={handleSaveEdit} disabled={!editText.trim()}>
                          <Check className="w-3 h-3 mr-1" /> Save
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="text-sm text-foreground">{comment.text}</p>
                      <div className="flex items-center justify-between mt-2">
                        <p className="text-xs text-muted-foreground">
                          {comment.author} • {new Date(comment.timestamp).toLocaleDateString()}
                        </p>
                        <div className="flex gap-1">
                          <Button 
                            size="sm" 
                            variant="ghost" 
                            className="h-6 w-6 p-0 text-muted-foreground hover:text-primary"
                            onClick={() => handleEdit(comment)}
                          >
                            <Pencil className="w-3 h-3" />
                          </Button>
                          <Button 
                            size="sm" 
                            variant="ghost" 
                            className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                            onClick={() => handleDelete(comment.id)}
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
          
          <div className="space-y-2">
            <Textarea
              placeholder="Add your comment or feedback..."
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              className="min-h-[80px] bg-background text-sm"
            />
            <Button 
              onClick={handleSubmit} 
              disabled={!newComment.trim()}
              size="sm"
              className="gap-1.5"
            >
              <Send className="w-3 h-3" />
              Add Comment
            </Button>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
};

export default CommentButton;
