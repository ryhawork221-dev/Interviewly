"use client";

import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";

export function MarkdownContent({
  markdown,
  className = "",
}: {
  markdown: string;
  className?: string;
}) {
  if (!markdown.trim()) {
    return <p className="text-sm text-muted-foreground">No description yet.</p>;
  }

  return (
    <div
      className={[
        "markdown-content min-w-0 max-w-full overflow-x-hidden wrap-break-word text-sm leading-relaxed text-foreground",
        className,
      ].join(" ")}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        components={{
          h1: ({ children }) => (
            <h1 className="mb-2 mt-4 wrap-break-word text-lg font-semibold first:mt-0">{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="mb-2 mt-3 wrap-break-word text-base font-semibold first:mt-0">{children}</h2>
          ),
          h3: ({ children }) => (
            <h3 className="mb-1 mt-2 wrap-break-word text-sm font-semibold first:mt-0">{children}</h3>
          ),
          p: ({ children }) => <p className="mb-2 wrap-break-word last:mb-0">{children}</p>,
          ul: ({ children }) => (
            <ul className="mb-2 list-disc space-y-1 wrap-break-word pl-5 last:mb-0">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="mb-2 list-decimal space-y-1 wrap-break-word pl-5 last:mb-0">{children}</ol>
          ),
          li: ({ children }) => <li className="wrap-break-word">{children}</li>,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="wrap-break-word text-primary underline underline-offset-2 hover:text-primary/80"
            >
              {children}
            </a>
          ),
          code: ({ className: codeClass, children }) => {
            const isBlock = codeClass?.includes("language-");
            if (isBlock) {
              return (
                <code className="block max-w-full whitespace-pre-wrap wrap-break-word rounded-md bg-muted p-3 font-mono text-xs">
                  {children}
                </code>
              );
            }
            return (
              <code className="wrap-break-word rounded bg-muted px-1 py-0.5 font-mono text-xs">
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre className="mb-2 max-w-full whitespace-pre-wrap wrap-break-word last:mb-0">{children}</pre>
          ),
          blockquote: ({ children }) => (
            <blockquote className="mb-2 wrap-break-word border-l-2 border-border pl-3 text-muted-foreground last:mb-0">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-3 border-border" />,
          table: ({ children }) => (
            <table className="mb-2 w-full table-fixed border-collapse wrap-break-word text-left text-xs last:mb-0">
              {children}
            </table>
          ),
          th: ({ children }) => (
            <th className="wrap-break-word border border-border bg-muted px-2 py-1 font-medium">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="wrap-break-word border border-border px-2 py-1">
              {children}
            </td>
          ),
        }}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
