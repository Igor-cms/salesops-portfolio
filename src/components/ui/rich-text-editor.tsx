import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Bold, Italic, List, ListOrdered } from "lucide-react";

export interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  className?: string;
}

const RichTextEditor = React.forwardRef<HTMLDivElement, RichTextEditorProps>(
  ({ value, onChange, placeholder, rows = 4, className }, ref) => {
    const editorRef = React.useRef<HTMLDivElement>(null);
    const [isFocused, setIsFocused] = React.useState(false);

    // Convert markdown to HTML for display
    const markdownToHtml = (text: string): string => {
      if (!text) return '';
      
      const html = text
        // Escape HTML first
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        // Bold: **text**
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        // Italic: *text*
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        // Line breaks
        .replace(/\n/g, '<br>');
      
      return html;
    };

    // Convert HTML back to markdown
    const htmlToMarkdown = (html: string): string => {
      if (!html) return '';
      
      const text = html
        // Handle line breaks
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<div>/gi, '\n')
        .replace(/<\/div>/gi, '')
        .replace(/<p>/gi, '\n')
        .replace(/<\/p>/gi, '')
        // Bold
        .replace(/<strong>(.+?)<\/strong>/gi, '**$1**')
        .replace(/<b>(.+?)<\/b>/gi, '**$1**')
        // Italic
        .replace(/<em>(.+?)<\/em>/gi, '*$1*')
        .replace(/<i>(.+?)<\/i>/gi, '*$1*')
        // Remove any other HTML tags
        .replace(/<[^>]+>/g, '')
        // Decode HTML entities
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        // Clean up multiple newlines
        .replace(/^\n+/, '');
      
      return text;
    };

    // Update editor content when value changes externally
    React.useEffect(() => {
      if (editorRef.current && !isFocused) {
        const html = markdownToHtml(value);
        if (editorRef.current.innerHTML !== html) {
          editorRef.current.innerHTML = html;
        }
      }
    }, [value, isFocused]);

    const handleInput = () => {
      if (editorRef.current) {
        const markdown = htmlToMarkdown(editorRef.current.innerHTML);
        onChange(markdown);
      }
    };

    const execCommand = (command: string, value?: string) => {
      document.execCommand(command, false, value);
      editorRef.current?.focus();
      handleInput();
    };

    const handleBold = () => execCommand('bold');
    const handleItalic = () => execCommand('italic');
    
    const handleBulletList = () => execCommand('insertUnorderedList');
    const handleNumberedList = () => execCommand('insertOrderedList');

    const handleFocus = () => setIsFocused(true);
    const handleBlur = () => {
      setIsFocused(false);
      handleInput();
    };

    const handlePaste = (e: React.ClipboardEvent) => {
      e.preventDefault();
      const text = e.clipboardData.getData('text/plain');
      document.execCommand('insertText', false, text);
    };

    const minHeight = rows * 24; // Approximate line height

    return (
      <div ref={ref} className={cn("space-y-2", className)}>
        <div className="flex items-center gap-1 p-1 border rounded-md bg-muted/30">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={handleBold}
            title="Negrito (Ctrl+B)"
          >
            <Bold className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={handleItalic}
            title="Itálico (Ctrl+I)"
          >
            <Italic className="h-4 w-4" />
          </Button>
          <div className="w-px h-5 bg-border mx-1" />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={handleBulletList}
            title="Lista com marcadores"
          >
            <List className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={handleNumberedList}
            title="Lista numerada"
          >
            <ListOrdered className="h-4 w-4" />
          </Button>
        </div>
        <div
          ref={editorRef}
          contentEditable
          onInput={handleInput}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onPaste={handlePaste}
          data-placeholder={placeholder}
          className={cn(
            "w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            "overflow-auto",
            "[&:empty]:before:content-[attr(data-placeholder)] [&:empty]:before:text-muted-foreground [&:empty]:before:pointer-events-none",
            "[&_strong]:font-bold [&_em]:italic",
            "[&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4"
          )}
          style={{ minHeight: `${minHeight}px`, maxHeight: '300px' }}
        />
        <p className="text-xs text-muted-foreground">
          Selecione o texto e use os botões acima para formatar. Ctrl+B para negrito, Ctrl+I para itálico.
        </p>
      </div>
    );
  }
);

RichTextEditor.displayName = "RichTextEditor";

export { RichTextEditor };
