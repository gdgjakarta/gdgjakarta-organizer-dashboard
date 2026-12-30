"use client";

import { useEffect, useRef, useState } from "react";

import {
  Bold,
  Code,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  RemoveFormatting,
  Strikethrough,
  Underline,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface HtmlEditTextProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  minHeight?: string;
}

type ToolbarButtonDef = {
  command: string;
  arg?: string;
  title: string;
  label: string;
  icon: typeof Bold;
};

const BLOCK_BUTTONS: ToolbarButtonDef[] = [
  { command: "formatBlock", arg: "p", title: "Normal Paragraph (<p>)", label: "Paragraph", icon: Pilcrow },
  { command: "formatBlock", arg: "h1", title: "Heading 1 (<h1>)", label: "Heading 1", icon: Heading1 },
  { command: "formatBlock", arg: "h2", title: "Heading 2 (<h2>)", label: "Heading 2", icon: Heading2 },
  { command: "formatBlock", arg: "h3", title: "Heading 3 (<h3>)", label: "Heading 3", icon: Heading3 },
];

const INLINE_BUTTONS: ToolbarButtonDef[] = [
  { command: "bold", title: "Bold (<b> / <strong>)", label: "Bold", icon: Bold },
  { command: "italic", title: "Italic (<i> / <em>)", label: "Italic", icon: Italic },
  { command: "underline", title: "Underline (<u>)", label: "Underline", icon: Underline },
  { command: "strikeThrough", title: "Strikethrough (<s>)", label: "Strikethrough", icon: Strikethrough },
];

const STRUCTURE_BUTTONS: ToolbarButtonDef[] = [
  { command: "createLink", title: "Hyperlink (<a>)", label: "Hyperlink", icon: Link2 },
  { command: "insertUnorderedList", title: "Bullet List (<ul><li>)", label: "Bullet List", icon: List },
  { command: "insertOrderedList", title: "Numbered List (<ol><li>)", label: "Numbered List", icon: ListOrdered },
  { command: "formatBlock", arg: "blockquote", title: "Quote (<blockquote>)", label: "Quote", icon: Quote },
  { command: "insertHorizontalRule", title: "Divider (<hr />)", label: "Divider", icon: Minus },
  { command: "removeFormat", title: "Clear Formatting", label: "Clear Formatting", icon: RemoveFormatting },
];

export function HtmlEditText({
  value,
  onChange,
  placeholder = "Session prerequisites or topics...",
  className,
  minHeight = "min-h-[100px]",
}: HtmlEditTextProps) {
  const [isCodeMode, setIsCodeMode] = useState(false);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Sync external value to contentEditable when not currently editing in visual mode
  useEffect(() => {
    if (!isCodeMode && editorRef.current) {
      if (document.activeElement !== editorRef.current) {
        if (editorRef.current.innerHTML !== (value || "")) {
          editorRef.current.innerHTML = value || "";
        }
      }
    }
  }, [value, isCodeMode]);

  const handleVisualInput = () => {
    if (editorRef.current) {
      const html = editorRef.current.innerHTML;
      const cleaned = html === "<br>" || html === "<p><br></p>" ? "" : html;
      onChange(cleaned);
    }
  };

  const handleVisualBlur = () => {
    if (editorRef.current) {
      const html = editorRef.current.innerHTML;
      const cleaned = html === "<br>" || html === "<p><br></p>" ? "" : html;
      onChange(cleaned);
    }
  };

  const executeCommand = (command: string, arg?: string) => {
    if (isCodeMode) {
      const textarea = textareaRef.current;
      if (!textarea) return;

      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const selected = textarea.value.substring(start, end);

      let replacement = "";
      switch (command) {
        case "formatBlock": {
          const tag = (arg || "p").toLowerCase();
          replacement = `<${tag}>${selected || (tag === "blockquote" ? "Quote" : tag === "p" ? "Paragraph" : "Heading")}</${tag}>`;
          break;
        }
        case "bold":
          replacement = `<b>${selected || "bold text"}</b>`;
          break;
        case "italic":
          replacement = `<i>${selected || "italic text"}</i>`;
          break;
        case "underline":
          replacement = `<u>${selected || "underlined text"}</u>`;
          break;
        case "strikeThrough":
          replacement = `<s>${selected || "strikethrough text"}</s>`;
          break;
        case "createLink": {
          const url = window.prompt("Enter link URL:", "https://")?.trim();
          if (!url) return;
          replacement = `<a href="${url}" target="_blank" rel="noopener noreferrer">${selected || "link text"}</a>`;
          break;
        }
        case "insertUnorderedList":
          replacement = `<ul>\n  <li>${selected || "List item"}</li>\n</ul>`;
          break;
        case "insertOrderedList":
          replacement = `<ol>\n  <li>${selected || "Numbered item"}</li>\n</ol>`;
          break;
        case "insertHorizontalRule":
          replacement = "\n<hr />\n";
          break;
        case "removeFormat":
          replacement = selected.replace(/<[^>]+>/g, "");
          break;
        default:
          return;
      }

      const nextVal = textarea.value.substring(0, start) + replacement + textarea.value.substring(end);
      onChange(nextVal);

      setTimeout(() => {
        textarea.focus();
        textarea.setSelectionRange(start + replacement.length, start + replacement.length);
      }, 0);
    } else {
      if (!editorRef.current) return;
      editorRef.current.focus();

      if (command === "createLink") {
        const url = window.prompt("Enter link URL:", "https://")?.trim();
        if (url) {
          document.execCommand(command, false, url);
          handleVisualInput();
        }
      } else if (command === "formatBlock") {
        document.execCommand("formatBlock", false, `<${arg || "p"}>`);
        handleVisualInput();
      } else {
        document.execCommand(command, false, arg);
        handleVisualInput();
      }
    }
  };

  const renderToolbarGroup = (items: ToolbarButtonDef[]) =>
    items.map((item) => {
      const Icon = item.icon;
      return (
        <Button
          key={`${item.command}-${item.arg ?? "default"}`}
          type="button"
          variant="ghost"
          size="icon-sm"
          className="size-7 text-muted-foreground hover:bg-muted hover:text-foreground"
          title={item.title}
          aria-label={item.label}
          onMouseDown={(e) => {
            if (!isCodeMode) e.preventDefault();
          }}
          onClick={() => executeCommand(item.command, item.arg)}
        >
          <Icon className="size-3.5" />
        </Button>
      );
    });

  return (
    <div
      className={cn(
        "rounded-md border border-input bg-card shadow-2xs transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30",
        className,
      )}
    >
      {/* Editor Formatting Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1 border-border/70 border-b bg-muted/30 px-2 py-1">
        <div className="flex flex-wrap items-center gap-0.5">
          {renderToolbarGroup(BLOCK_BUTTONS)}
          <div className="mx-1 h-3.5 w-px bg-border/80" />
          {renderToolbarGroup(INLINE_BUTTONS)}
          <div className="mx-1 h-3.5 w-px bg-border/80" />
          {renderToolbarGroup(STRUCTURE_BUTTONS)}
        </div>

        {/* Mode Toggle: Visual vs HTML Source */}
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant={isCodeMode ? "secondary" : "ghost"}
            size="sm"
            className="h-6 gap-1 px-1.5 font-mono text-[10px]"
            title={isCodeMode ? "Switch to Visual WYSIWYG editor" : "Switch to Raw HTML Code editor"}
            onClick={() => {
              if (isCodeMode && editorRef.current) {
                editorRef.current.innerHTML = value || "";
              }
              setIsCodeMode(!isCodeMode);
            }}
          >
            {isCodeMode ? (
              <>
                <Eye className="size-3" />
                <span>Visual</span>
              </>
            ) : (
              <>
                <Code className="size-3" />
                <span>HTML</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Editor Canvas */}
      <div className="relative">
        {isCodeMode ? (
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="<p>Enter HTML formatted description here...</p>"
            className={cn(
              "w-full resize-y bg-transparent p-2.5 font-mono text-foreground text-xs leading-relaxed outline-none placeholder:text-muted-foreground",
              minHeight,
            )}
          />
        ) : (
          // biome-ignore lint/a11y/useSemanticElements: contentEditable container requires div
          <div
            ref={editorRef}
            role="textbox"
            aria-multiline="true"
            tabIndex={0}
            contentEditable
            suppressContentEditableWarning
            onInput={handleVisualInput}
            onBlur={handleVisualBlur}
            data-placeholder={placeholder}
            className={cn(
              "w-full cursor-text p-2.5 text-foreground text-xs leading-relaxed outline-none",
              "[&_a]:text-primary [&_a]:underline [&_blockquote]:my-1.5 [&_blockquote]:border-border [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:text-muted-foreground",
              "[&_h1]:mt-2 [&_h1]:mb-1 [&_h1]:font-bold [&_h1]:text-lg [&_h2]:mt-2 [&_h2]:mb-1 [&_h2]:font-semibold [&_h2]:text-base [&_h3]:mt-1.5 [&_h3]:mb-0.5 [&_h3]:font-semibold [&_h3]:text-sm",
              "[&_hr]:my-2 [&_hr]:border-border [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_s]:line-through [&_u]:underline [&_ul]:list-disc [&_ul]:pl-5",
              "empty:before:pointer-events-none empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]",
              minHeight,
            )}
          />
        )}
      </div>

      {/* Footer Info Bar */}
      <div className="flex flex-wrap items-center justify-between gap-1 border-border/40 border-t bg-muted/20 px-2.5 py-1 text-[10px] text-muted-foreground">
        <span>Rich HTML (supports headings, bold, italic, underline, strike, quote, links, lists)</span>
        <span className="font-mono">{isCodeMode ? "HTML Mode" : "Visual Mode"}</span>
      </div>
    </div>
  );
}
