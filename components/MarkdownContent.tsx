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
    return <p className="text-sm text-zinc-500 dark:text-zinc-400">No description yet.</p>;
  }

  return (
    <div
      className={[
        "markdown-content min-w-0 max-w-full overflow-x-hidden break-words text-sm leading-relaxed text-zinc-800 dark:text-zinc-200",
        className,
      ].join(" ")}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        components={{
          h1: ({ children }) => (
            <h1 className="mb-2 mt-4 break-words text-lg font-semibold first:mt-0">{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="mb-2 mt-3 break-words text-base font-semibold first:mt-0">{children}</h2>
          ),
          h3: ({ children }) => (
            <h3 className="mb-1 mt-2 break-words text-sm font-semibold first:mt-0">{children}</h3>
          ),
          p: ({ children }) => <p className="mb-2 break-words last:mb-0">{children}</p>,
          ul: ({ children }) => (
            <ul className="mb-2 list-disc space-y-1 break-words pl-5 last:mb-0">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="mb-2 list-decimal space-y-1 break-words pl-5 last:mb-0">{children}</ol>
          ),
          li: ({ children }) => <li className="break-words">{children}</li>,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="break-words text-blue-600 underline hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
            >
              {children}
            </a>
          ),
          code: ({ className: codeClass, children }) => {
            const isBlock = codeClass?.includes("language-");
            if (isBlock) {
              return (
                <code className="block max-w-full whitespace-pre-wrap break-words rounded-md bg-zinc-100 p-3 font-mono text-xs dark:bg-zinc-800">
                  {children}
                </code>
              );
            }
            return (
              <code className="break-words rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs dark:bg-zinc-800">
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre className="mb-2 max-w-full whitespace-pre-wrap break-words last:mb-0">{children}</pre>
          ),
          blockquote: ({ children }) => (
            <blockquote className="mb-2 break-words border-l-2 border-zinc-300 pl-3 text-zinc-600 last:mb-0 dark:border-zinc-600 dark:text-zinc-400">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-3 border-zinc-200 dark:border-zinc-700" />,
          table: ({ children }) => (
            <table className="mb-2 w-full table-fixed border-collapse break-words text-left text-xs last:mb-0">
              {children}
            </table>
          ),
          th: ({ children }) => (
            <th className="break-words border border-zinc-200 bg-zinc-50 px-2 py-1 font-medium dark:border-zinc-700 dark:bg-zinc-800">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="break-words border border-zinc-200 px-2 py-1 dark:border-zinc-700">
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
